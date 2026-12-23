import 'dotenv/config';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

interface FirebaseAppletConfig {
  projectId?: string;
}

function loadFirebaseProjectId(): string {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as FirebaseAppletConfig;
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId is missing or unconfigured in firebase-applet-config.json.');
  }
  return parsed.projectId;
}

const firebaseProjectId = loadFirebaseProjectId();
const adminApp = getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId });
const adminAuth = getAuth(adminApp);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const MODEL_NAME = 'gemini-4-hydrogen';

interface AuthenticatedRequest extends Request {
  authUid?: string;
  authEmail?: string;
}

// --- Sliding-Window Rate Limiter ---
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  if (rateBuckets.size > 10000) {
    for (const [k, timestamps] of rateBuckets.entries()) {
      const active = timestamps.filter((t) => t > cutoff);
      if (active.length === 0) {
        rateBuckets.delete(k);
      } else {
        rateBuckets.set(k, active);
      }
    }
  }

  const prev = rateBuckets.get(bucketKey) || [];
  const active = prev.filter((t) => t > cutoff);
  if (active.length >= maxRequests) {
    const oldest = active[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBuckets.set(bucketKey, active);
    return { allowed: false, retryAfterSec };
  }
  active.push(now);
  rateBuckets.set(bucketKey, active);
  return { allowed: true, retryAfterSec: 0 };
}

function rateLimitByUser(scope: string, maxRequests: number, windowMs = 60_000) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const identity = req.authUid || req.ip || 'anonymous';
    const result = checkRateLimit(`${scope}:${identity}`, maxRequests, windowMs);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        error: `Too many requests. Please wait ${result.retryAfterSec}s before trying again.`,
      });
      return;
    }
    next();
  };
}

// --- Firebase ID Token Verification Middleware (Zero-IAM verifyIdToken) ---
async function requireVerifiedFirebaseUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Sign in with Google to use this endpoint.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token || token.length > 4096) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid || decoded.email_verified !== true) {
      res.status(403).json({ error: 'Verified Google email address is required.' });
      return;
    }
    req.authUid = decoded.uid;
    req.authEmail = decoded.email;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

// --- Deep SSRF Guard (IPv4 + IPv6 + DNS Resolution + Redirect Blocking) ---
function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true; // IETF / TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().split('%')[0];
  const version = net.isIP(ip);
  if (version === 4) {
    return isBlockedIpv4(ip);
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice(7);
      if (net.isIPv4(mapped)) {
        return isBlockedIpv4(mapped);
      }
      // Hex IPv4-mapped IPv6 like ::ffff:7f00:0001
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isBlockedIpv4(ipv4);
        }
      }
      return true;
    }
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 unique local
    if (/^fe[89ab]/.test(ip)) return true; // fe80::/10 link-local
    if (/^fe[c-f]/.test(ip)) return true; // fec0::/10 site-local
    if (ip.startsWith('ff')) return true; // ff00::/8 multicast
    return false;
  }
  return true;
}

async function validateAndResolveExternalHttpsUrl(rawUrl: string): Promise<URL | null> {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 512) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return null;
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return null;
  }

  if (net.isIP(host) !== 0) {
    return isBlockedIpAddress(host) ? null : parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      return null;
    }
    for (const record of records) {
      if (isBlockedIpAddress(record.address)) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API key is missing or unauthorized. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: 'Failed to generate content with Gemini. Please try again.',
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

// --- Official TikTok OAuth 2.0 + PKCE + Server-Only Token Vault ---
const TIKTOK_AUTH_BASE = 'https://www.tiktok.com/v2/auth/authorize/';
const TIKTOK_TOKEN_URL = 'https://open.tiktokapis.com/v2/oauth/token/';
const TIKTOK_REVOKE_URL = 'https://open.tiktokapis.com/v2/oauth/revoke/';
const TIKTOK_USER_INFO_URL = 'https://open.tiktokapis.com/v2/user/info/';
const TIKTOK_CREATOR_INFO_URL = 'https://open.tiktokapis.com/v2/post/publish/creator_info/query/';
const TIKTOK_DIRECT_POST_INIT_URL = 'https://open.tiktokapis.com/v2/post/publish/video/init/';
const TIKTOK_INBOX_POST_INIT_URL = 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/';
const TIKTOK_PUBLISH_STATUS_URL = 'https://open.tiktokapis.com/v2/post/publish/status/fetch/';
const TIKTOK_SCOPES = ['user.info.basic', 'video.publish', 'video.upload'];

interface PendingTikTokOAuthState {
  uid: string;
  codeVerifier: string;
  redirectUri: string;
  openerOrigin: string;
  createdAt: number;
}

interface TikTokServerSession {
  uid: string;
  openId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  refreshExpiresAt: number;
  scopes: string[];
  displayName: string;
  username: string;
  avatarUrl: string;
  connectedAt: number;
}

const pendingTikTokStates = new Map<string, PendingTikTokOAuthState>();
const tiktokSessionsByUid = new Map<string, TikTokServerSession>();

function getTikTokClientCredentials(): { clientKey: string; clientSecret: string } | null {
  const clientKey = (process.env.TIKTOK_CLIENT_KEY || '').trim();
  const clientSecret = (process.env.TIKTOK_CLIENT_SECRET || '').trim();
  if (!clientKey || !clientSecret) return null;
  return { clientKey, clientSecret };
}

function getTikTokRedirectUri(): string {
  const rawAppUrl = (process.env.APP_URL || '').trim();
  const baseUrl =
    rawAppUrl && rawAppUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(rawAppUrl)
      ? rawAppUrl.replace(/\/+$/, '')
      : `http://localhost:${PORT}`;
  return `${baseUrl}/api/tiktok/oauth/callback`;
}

function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

function pruneExpiredTikTokStates(): void {
  const cutoff = Date.now() - 10 * 60_000;
  for (const [key, entry] of pendingTikTokStates.entries()) {
    if (entry.createdAt < cutoff) {
      pendingTikTokStates.delete(key);
    }
  }
  if (pendingTikTokStates.size > 2000) {
    const excess = pendingTikTokStates.size - 2000;
    const keys = pendingTikTokStates.keys();
    for (let i = 0; i < excess; i++) {
      const next = keys.next();
      if (next.done) break;
      pendingTikTokStates.delete(next.value);
    }
  }
}

function isTrustedOriginString(origin: string): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    return (
      (parsed.protocol === 'https:' && host.endsWith('.run.app')) ||
      ((parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        (host === 'localhost' || host === '127.0.0.1'))
    );
  } catch {
    return false;
  }
}

function getDefaultAppOrigin(): string {
  const rawAppUrl = (process.env.APP_URL || '').trim();
  if (rawAppUrl && rawAppUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(rawAppUrl)) {
    try {
      return new URL(rawAppUrl).origin;
    } catch {
      // Fallback below
    }
  }
  return `http://localhost:${PORT}`;
}

function toScriptSafeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function renderOAuthPopupResultHtml(ok: boolean, message: string, targetOrigin?: string): string {
  const payloadJson = toScriptSafeJson(
    ok ? { type: 'TIKTOK_OAUTH_SUCCESS' } : { type: 'TIKTOK_OAUTH_ERROR', error: message },
  );
  const safeTargetOriginJson =
    targetOrigin && isTrustedOriginString(targetOrigin)
      ? toScriptSafeJson(targetOrigin)
      : 'window.location.origin';
  const safeText = message
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>AUTOTIKTOK · TikTok Auth</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #04060d; color: #e2e8f0; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
      .card { max-width: 420px; width: 100%; background: #0a1022; border: 1px solid rgba(34, 211, 238, 0.35); border-radius: 16px; padding: 24px; text-align: center; }
      h1 { font-size: 16px; margin: 0 0 8px; color: #67e8f9; }
      p { font-size: 13px; color: #94a3b8; margin: 0; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>AUTOTIKTOK</h1>
      <p>${safeText}</p>
    </div>
    <script>
      (function () {
        try {
          if (window.opener) {
            window.opener.postMessage(${payloadJson}, ${safeTargetOriginJson});
            window.close();
          }
        } catch (e) {}
      })();
    </script>
  </body>
</html>`;
}

async function ensureFreshTikTokSession(uid: string): Promise<TikTokServerSession | null> {
  const session = tiktokSessionsByUid.get(uid);
  if (!session) return null;

  if (session.expiresAt > Date.now() + 60_000) {
    return session;
  }

  const creds = getTikTokClientCredentials();
  if (!creds || !session.refreshToken || session.refreshExpiresAt <= Date.now()) {
    tiktokSessionsByUid.delete(uid);
    return null;
  }

  try {
    const body = new URLSearchParams({
      client_key: creds.clientKey,
      client_secret: creds.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
    });
    const res = await fetch(TIKTOK_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data || typeof data.access_token !== 'string') {
      tiktokSessionsByUid.delete(uid);
      return null;
    }

    const updated: TikTokServerSession = {
      ...session,
      accessToken: data.access_token,
      refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : session.refreshToken,
      expiresAt: Date.now() + Math.max(Number(data.expires_in) || 86400, 60) * 1000,
      refreshExpiresAt:
        typeof data.refresh_expires_in === 'number'
          ? Date.now() + data.refresh_expires_in * 1000
          : session.refreshExpiresAt,
      scopes:
        typeof data.scope === 'string'
          ? data.scope.split(',').map((s) => s.trim()).filter(Boolean)
          : session.scopes,
    };
    tiktokSessionsByUid.set(uid, updated);
    return updated;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security Response Headers & Protected File Guard
  const protectedRootFiles = new Set([
    '/server.ts',
    '/server.js',
    '/package.json',
    '/package-lock.json',
    '/bun.lock',
    '/bun.lockb',
    '/tsconfig.json',
    '/vite.config.ts',
    '/eslint.config.mjs',
    '/firestore.rules',
    '/draft_firestore.rules',
    '/firestore.rules.test.ts',
    '/firebase-blueprint.json',
    '/security_spec.md',
    '/walkthrough.md',
    '/metadata.json',
    '/dockerfile',
    '/render.yaml',
  ]);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const normalizedPath = req.path.toLowerCase();
    const isAllowedWellKnown =
      normalizedPath === '/.well-known/web-app-origin-association' ||
      normalizedPath === '/.well-known/assetlinks.json';
    const isViteOptimizedDep =
      process.env.NODE_ENV !== 'production' && normalizedPath.startsWith('/node_modules/.vite/');
    const hasHiddenSegment = normalizedPath
      .split('/')
      .filter(Boolean)
      .some((segment) => segment.startsWith('.'));

    if (
      (!isAllowedWellKnown && !isViteOptimizedDep && hasHiddenSegment) ||
      protectedRootFiles.has(normalizedPath) ||
      normalizedPath.endsWith('.rules') ||
      normalizedPath.endsWith('.env') ||
      normalizedPath.includes('.env.') ||
      (process.env.NODE_ENV === 'production' && normalizedPath.endsWith('.map'))
    ) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Download-Options', 'noopen');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Origin-Agent-Cluster', '?1');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    } else if (req.path.endsWith('.webmanifest')) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    }
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/.well-known/web-app-origin-association', (_req: Request, res: Response) => {
    const rawAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const sharedIdentity =
      'https://ais-pre-gnhyntxycvg26zdkrdpvyq-389375801859.asia-northeast1.run.app/';
    const webApps = [{ web_app_identity: sharedIdentity }];
    if (rawAppUrl && /^https:\/\//i.test(rawAppUrl) && `${rawAppUrl}/` !== sharedIdentity) {
      webApps.push({ web_app_identity: `${rawAppUrl}/` });
    }
    res.type('application/json').json({ web_apps: webApps });
  });

  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    const assetLinksPath =
      process.env.NODE_ENV === 'production'
        ? path.resolve(__dirname, 'dist', '.well-known', 'assetlinks.json')
        : path.resolve(__dirname, 'public', '.well-known', 'assetlinks.json');
    if (!fs.existsSync(assetLinksPath)) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    res.type('application/json').sendFile(assetLinksPath);
  });

  app.post('/share-target', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(303, '/?section=ai-studio');
  });

  // Require verified Firebase Auth ID token on all AI, Webhook, and authenticated TikTok API routes
  app.use('/api/automations', requireVerifiedFirebaseUser, rateLimitByUser('ai', 30));
  app.use('/api/gemini', requireVerifiedFirebaseUser, rateLimitByUser('ai', 30));
  app.use('/api/ai-studio', requireVerifiedFirebaseUser, rateLimitByUser('ai', 30));
  app.use('/api/webhooks', requireVerifiedFirebaseUser, rateLimitByUser('webhook', 15));

  // Public TikTok OAuth 2.0 redirect callback (verifies single-use 256-bit state + PKCE verifier)
  app.get(['/api/tiktok/oauth/callback', '/api/tiktok/oauth/callback/'], async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';

    if (oauthError) {
      if (state && pendingTikTokStates.has(state)) {
        pendingTikTokStates.delete(state);
      }
      res
        .status(400)
        .type('html')
        .send(renderOAuthPopupResultHtml(false, 'TikTok authorization was cancelled or denied.'));
      return;
    }

    if (!state || state.length > 128 || !code || code.length > 2048) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthPopupResultHtml(false, 'Invalid TikTok OAuth callback parameters.'));
      return;
    }

    pruneExpiredTikTokStates();
    const pending = pendingTikTokStates.get(state);
    // Single-use state consumption
    pendingTikTokStates.delete(state);

    if (!pending) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthPopupResultHtml(false, 'OAuth session expired or invalid state token. Please try again.'));
      return;
    }

    const creds = getTikTokClientCredentials();
    if (!creds) {
      res
        .status(503)
        .type('html')
        .send(renderOAuthPopupResultHtml(false, 'TikTok OAuth credentials are not configured on the server.'));
      return;
    }

    try {
      const tokenParams = new URLSearchParams({
        client_key: creds.clientKey,
        client_secret: creds.clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: pending.redirectUri,
        code_verifier: pending.codeVerifier,
      });

      const tokenRes = await fetch(TIKTOK_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenParams.toString(),
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });

      const tokenData = (await tokenRes.json().catch(() => null)) as Record<string, unknown> | null;
      if (!tokenRes.ok || !tokenData || typeof tokenData.access_token !== 'string') {
        res
          .status(400)
          .type('html')
          .send(renderOAuthPopupResultHtml(false, 'Unable to complete TikTok login verification.'));
        return;
      }

      const accessToken = tokenData.access_token;
      const refreshToken = typeof tokenData.refresh_token === 'string' ? tokenData.refresh_token : '';
      const openId = typeof tokenData.open_id === 'string' ? tokenData.open_id : '';
      const expiresIn = Math.max(Number(tokenData.expires_in) || 86400, 60);
      const refreshExpiresIn = Math.max(Number(tokenData.refresh_expires_in) || 31536000, 60);
      const scopes =
        typeof tokenData.scope === 'string'
          ? tokenData.scope.split(',').map((s) => s.trim()).filter(Boolean)
          : TIKTOK_SCOPES;

      let displayName = 'TikTok Creator';
      let username = '';
      let avatarUrl = '';

      try {
        const userInfoRes = await fetch(
          `${TIKTOK_USER_INFO_URL}?fields=open_id,display_name,avatar_url,username`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${accessToken}` },
            redirect: 'error',
            signal: AbortSignal.timeout(8_000),
          },
        );
        const userInfoJson = (await userInfoRes.json().catch(() => null)) as {
          data?: { user?: { display_name?: unknown; username?: unknown; avatar_url?: unknown } };
        } | null;
        const ttUser = userInfoJson?.data?.user;
        if (ttUser) {
          if (typeof ttUser.display_name === 'string' && ttUser.display_name.trim()) {
            displayName = ttUser.display_name.trim().slice(0, 80);
          }
          if (typeof ttUser.username === 'string' && ttUser.username.trim()) {
            const cleanUsername = ttUser.username.trim().replace(/^@+/, '').slice(0, 64);
            username = cleanUsername ? `@${cleanUsername}` : '';
          }
          if (typeof ttUser.avatar_url === 'string' && ttUser.avatar_url.startsWith('https://')) {
            avatarUrl = ttUser.avatar_url.slice(0, 512);
          }
        }
      } catch {
        // Non-blocking profile fetch fallback
      }

      tiktokSessionsByUid.set(pending.uid, {
        uid: pending.uid,
        openId,
        accessToken,
        refreshToken,
        expiresAt: Date.now() + expiresIn * 1000,
        refreshExpiresAt: Date.now() + refreshExpiresIn * 1000,
        scopes,
        displayName,
        username,
        avatarUrl,
        connectedAt: Date.now(),
      });

      res
        .status(200)
        .type('html')
        .send(
          renderOAuthPopupResultHtml(
            true,
            'TikTok login verified. This window will close automatically.',
            pending.openerOrigin,
          ),
        );
    } catch {
      res
        .status(502)
        .type('html')
        .send(
          renderOAuthPopupResultHtml(
            false,
            'Network error while verifying TikTok authorization.',
            pending.openerOrigin,
          ),
        );
    }
  });

  // Protected TikTok OAuth & Official Content Posting API v2 routes
  app.use('/api/tiktok', requireVerifiedFirebaseUser, rateLimitByUser('tiktok', 20));

  app.get('/api/tiktok/status', async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const creds = getTikTokClientCredentials();
    const uid = req.authUid!;
    const session = creds ? await ensureFreshTikTokSession(uid) : null;
    res.json({
      configured: Boolean(creds),
      connected: Boolean(session),
      profile: session
        ? {
            displayName: session.displayName,
            username: session.username,
            avatarUrl: session.avatarUrl,
            scopeCount: session.scopes.length,
            expiresAt: session.expiresAt,
          }
        : null,
    });
  });

  app.get('/api/tiktok/oauth/url', (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const creds = getTikTokClientCredentials();
    if (!creds) {
      res.status(503).json({
        errorCode: 'TIKTOK_OAUTH_NOT_CONFIGURED',
        error: 'TikTok OAuth credentials are not configured on the server.',
      });
      return;
    }

    pruneExpiredTikTokStates();
    const state = crypto.randomBytes(32).toString('base64url');
    const { codeVerifier, codeChallenge } = createPkcePair();
    const redirectUri = getTikTokRedirectUri();
    const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const openerOrigin = isTrustedOriginString(reqOrigin) ? reqOrigin : getDefaultAppOrigin();

    pendingTikTokStates.set(state, {
      uid: req.authUid!,
      codeVerifier,
      redirectUri,
      openerOrigin,
      createdAt: Date.now(),
    });

    const params = new URLSearchParams({
      client_key: creds.clientKey,
      scope: TIKTOK_SCOPES.join(','),
      response_type: 'code',
      redirect_uri: redirectUri,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    res.json({ url: `${TIKTOK_AUTH_BASE}?${params.toString()}` });
  });

  app.post('/api/tiktok/disconnect', async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const session = tiktokSessionsByUid.get(uid);
    tiktokSessionsByUid.delete(uid);

    const creds = getTikTokClientCredentials();
    if (creds && session?.accessToken) {
      try {
        const revokeBody = new URLSearchParams({
          client_key: creds.clientKey,
          client_secret: creds.clientSecret,
          token: session.accessToken,
        });
        await fetch(TIKTOK_REVOKE_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: revokeBody.toString(),
          redirect: 'error',
          signal: AbortSignal.timeout(6_000),
        });
      } catch {
        // Local session already cleared
      }
    }

    res.json({ ok: true });
  });

  app.post('/api/tiktok/creator-info', async (req: AuthenticatedRequest, res: Response) => {
    const session = await ensureFreshTikTokSession(req.authUid!);
    if (!session) {
      res.status(401).json({ error: 'Please sign in with your TikTok account first.' });
      return;
    }

    try {
      const upstream = await fetch(TIKTOK_CREATOR_INFO_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
      });
      const json = (await upstream.json().catch(() => null)) as {
        data?: {
          privacy_level_options?: unknown;
          max_video_post_duration_sec?: unknown;
          duet_disabled?: unknown;
          stitch_disabled?: unknown;
          comment_disabled?: unknown;
        };
        error?: { message?: unknown };
      } | null;

      if (!upstream.ok || !json?.data) {
        res.status(400).json({
          error:
            typeof json?.error?.message === 'string'
              ? json.error.message.slice(0, 200)
              : 'Unable to query TikTok creator capabilities.',
        });
        return;
      }

      res.json({
        privacyLevelOptions: Array.isArray(json.data.privacy_level_options)
          ? json.data.privacy_level_options
          : [],
        maxVideoPostDurationSec: Number(json.data.max_video_post_duration_sec) || 600,
        duetDisabled: Boolean(json.data.duet_disabled),
        stitchDisabled: Boolean(json.data.stitch_disabled),
        commentDisabled: Boolean(json.data.comment_disabled),
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach TikTok Content Posting API.' });
    }
  });

  app.post('/api/tiktok/publish', async (req: AuthenticatedRequest, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }

    const session = await ensureFreshTikTokSession(req.authUid!);
    if (!session) {
      res.status(401).json({ error: 'Please sign in with your TikTok account first.' });
      return;
    }

    const { title, mode, privacyLevel, allowDuet, allowStitch, allowComments, videoUrl } = req.body;
    const publishMode = mode === 'inbox_draft' ? 'inbox_draft' : 'direct_post';

    if (typeof videoUrl !== 'string') {
      res.status(400).json({ error: 'Provide a valid public HTTPS video URL to publish to TikTok.' });
      return;
    }
    const safeVideoUrl = await validateAndResolveExternalHttpsUrl(videoUrl.trim());
    if (!safeVideoUrl) {
      res.status(400).json({
        error: 'Video URL must resolve to a valid public HTTPS host (private, loopback, and metadata addresses are blocked).',
      });
      return;
    }

    const allowedPrivacy = new Set(['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY']);
    const safePrivacy =
      typeof privacyLevel === 'string' && allowedPrivacy.has(privacyLevel)
        ? privacyLevel
        : 'PUBLIC_TO_EVERYONE';
    const safeTitle =
      typeof title === 'string' && title.trim() ? title.trim().slice(0, 2200) : 'AUTOTIKTOK Video';

    const endpoint =
      publishMode === 'inbox_draft' ? TIKTOK_INBOX_POST_INIT_URL : TIKTOK_DIRECT_POST_INIT_URL;
    const payload =
      publishMode === 'inbox_draft'
        ? {
            source_info: {
              source: 'PULL_FROM_URL',
              video_url: safeVideoUrl.toString(),
            },
          }
        : {
            post_info: {
              title: safeTitle,
              privacy_level: safePrivacy,
              disable_duet: allowDuet === false,
              disable_stitch: allowStitch === false,
              disable_comment: allowComments === false,
            },
            source_info: {
              source: 'PULL_FROM_URL',
              video_url: safeVideoUrl.toString(),
            },
          };

    try {
      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
      });

      const json = (await upstream.json().catch(() => null)) as {
        data?: { publish_id?: unknown };
        error?: { code?: unknown; message?: unknown };
      } | null;

      if (!upstream.ok || (json?.error?.code && json.error.code !== 'ok')) {
        res.status(400).json({
          error:
            typeof json?.error?.message === 'string'
              ? json.error.message.slice(0, 220)
              : 'TikTok rejected the publish request.',
        });
        return;
      }

      res.json({
        ok: true,
        mode: publishMode,
        publishId: typeof json?.data?.publish_id === 'string' ? json.data.publish_id : '',
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach TikTok Content Posting API.' });
    }
  });

  app.post('/api/tiktok/publish-status', async (req: AuthenticatedRequest, res: Response) => {
    if (!isPlainObject(req.body) || typeof req.body.publishId !== 'string') {
      res.status(400).json({ error: 'Valid publishId is required.' });
      return;
    }
    const publishId = req.body.publishId.trim();
    if (!publishId || publishId.length > 128 || !/^[a-zA-Z0-9._\-]+$/.test(publishId)) {
      res.status(400).json({ error: 'Invalid publishId format.' });
      return;
    }

    const session = await ensureFreshTikTokSession(req.authUid!);
    if (!session) {
      res.status(401).json({ error: 'Please sign in with your TikTok account first.' });
      return;
    }

    try {
      const upstream = await fetch(TIKTOK_PUBLISH_STATUS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({ publish_id: publishId }),
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
      });

      const json = (await upstream.json().catch(() => null)) as {
        data?: { status?: unknown; fail_reason?: unknown };
        error?: { message?: unknown };
      } | null;

      if (!upstream.ok || !json?.data) {
        res.status(400).json({
          error:
            typeof json?.error?.message === 'string'
              ? json.error.message.slice(0, 200)
              : 'Unable to fetch TikTok publish status.',
        });
        return;
      }

      res.json({
        status: typeof json.data.status === 'string' ? json.data.status : 'PROCESSING_UPLOAD',
        failReason: typeof json.data.fail_reason === 'string' ? json.data.fail_reason : '',
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach TikTok Content Posting API.' });
    }
  });

  app.post('/api/automations/generate', async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const { topic, niche, hookStyle, targetDurationSec, ctaTemplate, creatorHandle, language } = req.body;

    if (!topic || typeof topic !== 'string' || topic.trim().length < 2) {
      res.status(400).json({ error: 'Please provide a video topic or brief (at least 2 characters).' });
      return;
    }

    const duration = Math.min(Math.max(Number(targetDurationSec) || 35, 10), 180);
    const safeNiche = typeof niche === 'string' && niche.trim() ? niche.trim().slice(0, 80) : 'Creator Education';
    const safeHookStyle = typeof hookStyle === 'string' && hookStyle.trim() ? hookStyle.trim().slice(0, 80) : 'Visual Proof First';
    const safeCta = typeof ctaTemplate === 'string' && ctaTemplate.trim() ? ctaTemplate.trim().slice(0, 240) : 'Comment GUIDE for the checklist.';
    const safeHandle = typeof creatorHandle === 'string' && creatorHandle.trim() ? creatorHandle.trim().slice(0, 64) : '@creator';
    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: [
          `Create a production-ready TikTok short-form video script package for creator ${safeHandle}.`,
          `Output Language: Write all fields (title, hook, hookVariants, scriptBody, visualCues, caption, hashtags, audioDirection) in natural, conversational ${outputLang}.`,
          `Topic / Brief: ${topic.trim().slice(0, 500)}`,
          `Content Niche: ${safeNiche}`,
          `Opening Hook Style: ${safeHookStyle}`,
          `Target Duration: ${duration} seconds`,
          `Call-to-Action Template: ${safeCta}`,
          `Keep hooks punchy, natural, and conversational without clichés. Format scriptBody with timecode beats like [0:00-0:03], [0:03-0:15], etc.`,
        ].join('\n'),
        config: {
          systemInstruction:
            'You are a senior short-form TikTok creative director. Produce crisp, authentic, high-retention vertical video packages with zero filler or corporate buzzwords.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: 'Concise working title under 90 characters.',
              },
              hook: {
                type: Type.STRING,
                description: 'Primary 0-3 second spoken and visual opening hook under 200 characters.',
              },
              hookVariants: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Exactly 3 distinct opening hook variations.',
              },
              scriptBody: {
                type: Type.STRING,
                description: 'Full spoken teleprompter script organized by timecode beats.',
              },
              visualCues: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '4 to 6 concrete camera framing, B-roll, or on-screen text cues.',
              },
              caption: {
                type: Type.STRING,
                description: 'Ready-to-publish TikTok post caption under 220 characters.',
              },
              hashtags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '5 to 7 relevant TikTok hashtags starting with #.',
              },
              audioDirection: {
                type: Type.STRING,
                description: 'Brief pacing and background audio mood recommendation.',
              },
              durationSec: {
                type: Type.INTEGER,
                description: 'Estimated spoken runtime in seconds.',
              },
            },
            required: [
              'title',
              'hook',
              'hookVariants',
              'scriptBody',
              'visualCues',
              'caption',
              'hashtags',
              'audioDirection',
              'durationSec',
            ],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);

      const normalized = {
        title: String(parsed.title ?? topic).slice(0, 140),
        hook: String(parsed.hook ?? '').slice(0, 280),
        hookVariants: Array.isArray(parsed.hookVariants)
          ? parsed.hookVariants.slice(0, 5).map((h: unknown) => String(h).slice(0, 280))
          : [],
        scriptBody: String(parsed.scriptBody ?? '').slice(0, 4000),
        visualCues: Array.isArray(parsed.visualCues)
          ? parsed.visualCues.slice(0, 12).map((c: unknown) => String(c).slice(0, 280))
          : [],
        caption: String(parsed.caption ?? '').slice(0, 1000),
        hashtags: Array.isArray(parsed.hashtags)
          ? parsed.hashtags.slice(0, 15).map((t: unknown) => {
              const s = String(t).trim().replace(/\s+/g, '');
              return (s.startsWith('#') ? s : `#${s}`).slice(0, 60);
            })
          : [],
        audioDirection: String(parsed.audioDirection ?? 'Clean room tone with subtle rhythmic pulse').slice(0, 200),
        durationSec: Math.min(Math.max(Math.round(Number(parsed.durationSec) || duration), 5), 600),
      };

      res.json(normalized);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/gemini/analyze-hook', async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const { hook, niche, targetDurationSec, language } = req.body;
    if (!hook || typeof hook !== 'string' || hook.trim().length < 3) {
      res.status(400).json({ error: 'Please provide a hook to analyze.' });
      return;
    }
    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: [
          `Evaluate this TikTok opening hook (first 3 seconds): "${hook.trim().slice(0, 280)}"`,
          `Niche: ${typeof niche === 'string' ? niche.slice(0, 80) : 'General'}`,
          `Video Duration: ${Number(targetDurationSec) || 30}s`,
          `Output Language: Respond in natural ${outputLang} for retentionCritique, angle, hook, and whyItWorks.`,
          `Give a direct 2-sentence critique of why viewers might scroll or stay, then provide 3 sharper alternative hooks.`,
        ].join('\n'),
        config: {
          systemInstruction:
            'You are a TikTok retention editor. Diagnose weak openings concisely and craft specific, curiosity-driven 3-second hooks.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              retentionCritique: {
                type: Type.STRING,
                description: 'Concise 2-sentence editorial critique of the hook.',
              },
              rewrites: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    angle: { type: Type.STRING, description: 'Short label like Contrarian, Visual Gap, or Specific Outcome.' },
                    hook: { type: Type.STRING, description: 'Rewritten opening line under 180 characters.' },
                    whyItWorks: { type: Type.STRING, description: 'One-sentence explanation.' },
                  },
                  required: ['angle', 'hook', 'whyItWorks'],
                },
              },
            },
            required: ['retentionCritique', 'rewrites'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        retentionCritique: String(parsed.retentionCritique ?? '').slice(0, 800),
        rewrites: Array.isArray(parsed.rewrites)
          ? parsed.rewrites.slice(0, 3).map((rw: Record<string, unknown>) => ({
              angle: String(rw?.angle ?? '').slice(0, 80),
              hook: String(rw?.hook ?? '').slice(0, 280),
              whyItWorks: String(rw?.whyItWorks ?? '').slice(0, 300),
            }))
          : [],
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/gemini/reply', async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const { viewerComment, keyword, brandTone, dmOffer, language } = req.body;
    if (!viewerComment || typeof viewerComment !== 'string' || viewerComment.trim().length < 1) {
      res.status(400).json({ error: 'Please provide a viewer comment to draft a reply.' });
      return;
    }
    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: [
          `Viewer comment on TikTok: "${viewerComment.trim().slice(0, 400)}"`,
          typeof keyword === 'string' && keyword.trim() ? `Matched automation keyword: ${keyword.trim().slice(0, 64)}` : '',
          typeof brandTone === 'string' && brandTone.trim() ? `Creator tone: ${brandTone.trim().slice(0, 100)}` : 'Creator tone: Warm, helpful, concise',
          typeof dmOffer === 'string' && dmOffer.trim() ? `Resource / DM offer context: ${dmOffer.trim().slice(0, 400)}` : '',
          `Output Language: Write both publicReply and dmFollowUp in natural ${outputLang}.`,
        ]
          .filter(Boolean)
          .join('\n'),
        config: {
          systemInstruction:
            'Draft a natural human TikTok public comment reply (under 200 characters) and a concise direct-message follow-up (under 500 characters). Avoid robotic phrasing.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              publicReply: { type: Type.STRING },
              dmFollowUp: { type: Type.STRING },
            },
            required: ['publicReply', 'dmFollowUp'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        publicReply: String(parsed.publicReply ?? '').slice(0, 300),
        dmFollowUp: String(parsed.dmFollowUp ?? '').slice(0, 1000),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai-studio/ideas', async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const { niche, audience, goal, language } = req.body;
    if (!niche || typeof niche !== 'string' || niche.trim().length < 2) {
      res.status(400).json({ error: 'Please provide a content niche or topic (at least 2 characters).' });
      return;
    }

    const safeNiche = niche.trim().slice(0, 120);
    const safeAudience = typeof audience === 'string' && audience.trim() ? audience.trim().slice(0, 140) : 'TikTok creators & young professionals';
    const safeGoal = typeof goal === 'string' && goal.trim() ? goal.trim().slice(0, 140) : 'High watch time, saves, and comment engagement';
    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: [
          `Generate 5 distinct, high-retention TikTok video concepts for AUTOTIKTOK AI Studio.`,
          `Output Language: Write all fields in natural ${outputLang}.`,
          `Niche / Topic: ${safeNiche}`,
          `Target Audience: ${safeAudience}`,
          `Campaign Goal: ${safeGoal}`,
          `Each concept should feel fresh, concrete, and ready for vertical 9:16 filming without clichés.`,
        ].join('\n'),
        config: {
          systemInstruction:
            'You are the lead creative strategist inside AUTOTIKTOK AI Studio. Deliver actionable TikTok video concepts with concrete visual setups, punchy 3-second hooks, captions, and hashtags.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              ideas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING, description: 'Concise video concept title.' },
                    formatAngle: { type: Type.STRING, description: 'Short format tag like Visual Proof, POV, 3-Step Guide, or Myth vs Reality.' },
                    hook: { type: Type.STRING, description: 'Spoken and visual 0-3s opening hook.' },
                    visualConcept: { type: Type.STRING, description: 'Concrete filming setup, framing, and scene transition concept.' },
                    caption: { type: Type.STRING, description: 'Ready-to-post TikTok caption.' },
                    hashtags: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: '4 to 6 hashtags starting with #.',
                    },
                    durationSec: { type: Type.INTEGER, description: 'Recommended duration in seconds (15 to 60).' },
                  },
                  required: ['title', 'formatAngle', 'hook', 'visualConcept', 'caption', 'hashtags', 'durationSec'],
                },
              },
            },
            required: ['ideas'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const ideas = Array.isArray(parsed.ideas)
        ? parsed.ideas.slice(0, 5).map((item: Record<string, unknown>) => ({
            title: String(item.title ?? '').slice(0, 140),
            formatAngle: String(item.formatAngle ?? 'Visual Proof').slice(0, 80),
            hook: String(item.hook ?? '').slice(0, 280),
            visualConcept: String(item.visualConcept ?? '').slice(0, 600),
            caption: String(item.caption ?? '').slice(0, 500),
            hashtags: Array.isArray(item.hashtags)
              ? item.hashtags.slice(0, 8).map((tag: unknown) => {
                  const s = String(tag).trim().replace(/\s+/g, '');
                  return (s.startsWith('#') ? s : `#${s}`).slice(0, 50);
                })
              : [],
            durationSec: Math.min(Math.max(Math.round(Number(item.durationSec) || 35), 10), 180),
          }))
        : [];

      res.json({ ideas });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai-studio/assistant', async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const { message, history, niche, creatorHandle, language } = req.body;
    if (!message || typeof message !== 'string' || message.trim().length < 2) {
      res.status(400).json({ error: 'Please enter a prompt or question for the AI Studio assistant.' });
      return;
    }

    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';
    const historyLines = Array.isArray(history)
      ? history
          .slice(-6)
          .filter((turn): turn is { role?: unknown; text?: unknown } => isPlainObject(turn))
          .map((turn) => `${turn.role === 'assistant' ? 'Assistant' : 'Creator'}: ${typeof turn.text === 'string' ? turn.text.slice(0, 400) : ''}`)
          .join('\n')
      : '';

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: [
          `Creator Handle: ${typeof creatorHandle === 'string' && creatorHandle.trim() ? creatorHandle.trim().slice(0, 64) : '@creator'}`,
          `Focus Niche: ${typeof niche === 'string' && niche.trim() ? niche.trim().slice(0, 100) : 'Short-form TikTok growth'}`,
          `Output Language: Respond naturally in ${outputLang}.`,
          historyLines ? `Recent conversation:\n${historyLines}` : '',
          `Creator request: ${message.trim().slice(0, 1200)}`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        config: {
          systemInstruction:
            'You are the Gemini Assistant inside AUTOTIKTOK AI Studio. Give practical, specific TikTok strategy, hook rewrites, filming direction, captions, and hashtags with zero fluff.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING, description: 'Clear, direct tactical response to the creator.' },
              suggestedHook: { type: Type.STRING, description: 'Optional 0-3s TikTok hook tailored to the prompt.' },
              suggestedCta: { type: Type.STRING, description: 'Optional closing call-to-action.' },
              hashtags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 5 relevant hashtags starting with #.',
              },
            },
            required: ['reply'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        reply: String(parsed.reply ?? '').slice(0, 4000),
        suggestedHook: parsed.suggestedHook ? String(parsed.suggestedHook).slice(0, 280) : '',
        suggestedCta: parsed.suggestedCta ? String(parsed.suggestedCta).slice(0, 240) : '',
        hashtags: Array.isArray(parsed.hashtags)
          ? parsed.hashtags.slice(0, 6).map((tag: unknown) => {
              const s = String(tag).trim().replace(/\s+/g, '');
              return (s.startsWith('#') ? s : `#${s}`).slice(0, 50);
            })
          : [],
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/webhooks/dispatch', async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const { webhookUrl, payload } = req.body;
    if (typeof webhookUrl !== 'string') {
      res.status(400).json({
        error: 'Webhook URL must be a valid public HTTPS endpoint (e.g. https://hook.us1.make.com/...).',
      });
      return;
    }

    const safeTarget = await validateAndResolveExternalHttpsUrl(webhookUrl.trim());
    if (!safeTarget) {
      res.status(400).json({
        error: 'Webhook URL must resolve to a valid public HTTPS host (private, loopback, and metadata addresses are blocked).',
      });
      return;
    }

    if (payload !== undefined && !isPlainObject(payload)) {
      res.status(400).json({ error: 'Webhook payload must be a JSON object.' });
      return;
    }

    const serializedBody = JSON.stringify(payload ?? {});
    if (serializedBody.length > 262_144) {
      res.status(413).json({ error: 'Webhook payload exceeds the 256 KB limit.' });
      return;
    }

    try {
      const upstream = await fetch(safeTarget.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'AUTOTIKTOK-Webhook/1.0',
        },
        body: serializedBody,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });

      const text = await upstream.text().catch(() => '');
      res.json({
        ok: upstream.ok,
        statusCode: upstream.status,
        responsePreview: text.slice(0, 240),
      });
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Unable to reach external webhook endpoint (timeout, network error, or disallowed redirect).',
      });
    }
  });

  // Catch malformed JSON payloads without leaking stack traces
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    next(err);
  });

  app.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Internal server error.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      plugins: [
        {
          name: 'disable-vite-client-hmr-websocket',
          enforce: 'post',
          transform(code, id) {
            const cleanId = id.split('?')[0].replace(/\\/g, '/');
            if (
              cleanId.endsWith('/vite/dist/client/client.mjs') &&
              code.includes('transport.connect(createHMRHandler(handleMessage));')
            ) {
              return {
                code: code.replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled in Express middleware mode */',
                ),
                map: null,
              };
            }
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        dotfiles: 'deny',
        index: 'index.html',
      }),
    );
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AUTOTIKTOK server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
