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
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SERVER_STARTED_AT = Date.now();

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

// --- AI Multi-Provider Engine & Model Router (Interactions API) ---
const VALID_GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-helium',
  'gemini-3.5-flash-lite',
] as const;

type GeminiRouteModel = (typeof VALID_GEMINI_MODELS)[number];

interface AiEngineTelemetry {
  totalCalls: number;
  succeededCalls: number;
  failedCalls: number;
  fallbackCount: number;
  totalLatencyMs: number;
  lastProviderUsed: string;
  lastErrorAt: number | null;
  callsByModel: Record<string, number>;
}

const aiTelemetry: AiEngineTelemetry = {
  totalCalls: 0,
  succeededCalls: 0,
  failedCalls: 0,
  fallbackCount: 0,
  totalLatencyMs: 0,
  lastProviderUsed: 'gemini-4-hydrogen',
  lastErrorAt: null,
  callsByModel: {
    'gemini-4-hydrogen': 0,
    'gemini-helium': 0,
    'gemini-3.5-flash-lite': 0,
  },
};

function getProviderRegistry() {
  const hasGemini = Boolean((process.env.GEMINI_API_KEY || '').trim());
  const hasOpenAi = Boolean((process.env.OPENAI_API_KEY || '').trim());
  const hasAnthropic = Boolean((process.env.ANTHROPIC_API_KEY || '').trim());
  const hasGroq = Boolean((process.env.GROQ_API_KEY || '').trim());
  return [
    {
      id: 'gemini',
      label: 'Google Gemini (Interactions API)',
      configured: hasGemini,
      isDefault: true,
      models: [...VALID_GEMINI_MODELS],
      role: 'Primary multi-model engine with automatic fallback routing',
    },
    {
      id: 'openai',
      label: 'OpenAI (GPT Routing)',
      configured: hasOpenAi,
      isDefault: false,
      models: ['gpt-4o-mini', 'gpt-4.1-mini'],
      role: 'Optional secondary provider (set OPENAI_API_KEY on server)',
    },
    {
      id: 'anthropic',
      label: 'Anthropic (Claude Routing)',
      configured: hasAnthropic,
      isDefault: false,
      models: ['claude-3-5-haiku'],
      role: 'Optional editorial refinement provider (set ANTHROPIC_API_KEY on server)',
    },
    {
      id: 'groq',
      label: 'Groq (Fast Inference)',
      configured: hasGroq,
      isDefault: false,
      models: ['llama-3.3-70b-versatile'],
      role: 'Optional ultra-low-latency backup (set GROQ_API_KEY on server)',
    },
  ];
}

function buildModelChain(preferred?: unknown): GeminiRouteModel[] {
  const pick = typeof preferred === 'string' ? preferred.trim() : 'auto';
  if (pick === 'gemini-helium') {
    return ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
  }
  if (pick === 'gemini-3.5-flash-lite') {
    return ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
  }
  if (pick === 'gemini-4-hydrogen') {
    return ['gemini-4-hydrogen', 'gemini-helium', 'gemini-3.5-flash-lite'];
  }
  // Auto task routing chain
  return ['gemini-4-hydrogen', 'gemini-helium', 'gemini-3.5-flash-lite'];
}

async function runStructuredAiInteraction<T>(options: {
  prompt: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
  preferredModel?: unknown;
}): Promise<{ data: T; providerUsed: string; latencyMs: number; fallbackUsed: boolean }> {
  const chain = buildModelChain(options.preferredModel);
  const startedAt = Date.now();
  aiTelemetry.totalCalls += 1;
  let lastErr: unknown = null;

  for (let i = 0; i < chain.length; i += 1) {
    const model = chain[i];
    try {
      const interaction = await ai.interactions.create({
        model,
        input: options.prompt,
        system_instruction: options.systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: options.schema,
        },
      });
      const rawText = (interaction.output_text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as T;
      const latencyMs = Date.now() - startedAt;
      aiTelemetry.succeededCalls += 1;
      aiTelemetry.totalLatencyMs += latencyMs;
      aiTelemetry.lastProviderUsed = model;
      aiTelemetry.callsByModel[model] = (aiTelemetry.callsByModel[model] || 0) + 1;
      if (i > 0) aiTelemetry.fallbackCount += 1;
      return { data: parsed, providerUsed: model, latencyMs, fallbackUsed: i > 0 };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Immediately bubble auth/key invalid errors instead of retrying 3 models
      if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
        break;
      }
    }
  }

  aiTelemetry.failedCalls += 1;
  aiTelemetry.lastErrorAt = Date.now();
  throw lastErr ?? new Error('All AI provider routes failed.');
}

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
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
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
      if (net.isIPv4(mapped)) return isBlockedIpv4(mapped);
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
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
    if (/^fe[89ab]/.test(ip)) return true;
    if (/^fe[c-f]/.test(ip)) return true;
    if (ip.startsWith('ff')) return true;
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
    if (!records || records.length === 0) return null;
    for (const record of records) {
      if (isBlockedIpAddress(record.address)) return null;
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
      message: 'AI rate limit reached across providers. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: 'Failed to process AI request. Please try again.',
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

// --- Server-Side In-Process Scheduler Engine (Zero-IAM, Owner-Scoped) ---
interface ServerSchedulerJob {
  id: string;
  ownerId: string;
  name: string;
  platform: 'tiktok' | 'youtube_shorts' | 'instagram_reels' | 'facebook_reels' | 'webhook';
  cadenceExpr: string;
  intervalMinutes: number;
  timezone: string;
  webhookUrl: string;
  postTitle: string;
  maxRetries: number;
  retryCount: number;
  status: 'active' | 'paused' | 'running' | 'failed' | 'completed';
  lastRunAt: number | null;
  nextRunAt: number;
  lastOutcome: string;
}

interface SchedulerExecutionLog {
  id: string;
  jobId: string;
  ownerId: string;
  jobName: string;
  outcome: 'succeeded' | 'failed';
  detail: string;
  attempt: number;
  ranAt: number;
}

const serverSchedulerJobs = new Map<string, ServerSchedulerJob>();
const serverSchedulerLogs: SchedulerExecutionLog[] = [];
let schedulerTickCount = 0;
let lastSchedulerTickAt = Date.now();

function recordSchedulerLog(entry: Omit<SchedulerExecutionLog, 'id'>) {
  serverSchedulerLogs.unshift({
    ...entry,
    id: crypto.randomUUID(),
  });
  if (serverSchedulerLogs.length > 250) {
    serverSchedulerLogs.length = 250;
  }
}

async function executeServerSchedulerJob(job: ServerSchedulerJob, manualTrigger = false): Promise<{
  ok: boolean;
  detail: string;
}> {
  job.status = 'running';
  job.lastRunAt = Date.now();
  const attempt = job.retryCount + 1;

  try {
    if (job.webhookUrl) {
      const safeTarget = await validateAndResolveExternalHttpsUrl(job.webhookUrl);
      if (!safeTarget) {
        throw new Error('Blocked unsafe or invalid HTTPS destination URL.');
      }
      const upstream = await fetch(safeTarget.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'AUTOTIKTOK-Scheduler/2.0',
        },
        body: JSON.stringify({
          event: 'scheduler.job.dispatched',
          jobId: job.id,
          jobName: job.name,
          platform: job.platform,
          postTitle: job.postTitle,
          manualTrigger,
          attempt,
          timestamp: new Date().toISOString(),
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
      });
      if (!upstream.ok) {
        throw new Error(`Endpoint returned HTTP ${upstream.status}`);
      }
      const detail = `Dispatched to ${job.platform} webhook (HTTP ${upstream.status})`;
      job.retryCount = 0;
      job.lastOutcome = detail;
      job.status = 'active';
      job.nextRunAt = Date.now() + job.intervalMinutes * 60_000;
      recordSchedulerLog({
        jobId: job.id,
        ownerId: job.ownerId,
        jobName: job.name,
        outcome: 'succeeded',
        detail,
        attempt,
        ranAt: Date.now(),
      });
      return { ok: true, detail };
    }

    // Without external webhook target, verify internal TikTok vault readiness or record queue tick
    const ttSession = tiktokSessionsByUid.get(job.ownerId);
    const readyLabel =
      job.platform === 'tiktok'
        ? ttSession
          ? 'TikTok OAuth session active — ready for pull-from-URL publish'
          : 'Tick recorded — connect TikTok OAuth or attach HTTPS relay webhook for live dispatch'
        : `Scheduled check completed for ${job.platform} (attach HTTPS webhook for auto-relay)`;

    job.retryCount = 0;
    job.lastOutcome = readyLabel;
    job.status = 'active';
    job.nextRunAt = Date.now() + job.intervalMinutes * 60_000;
    recordSchedulerLog({
      jobId: job.id,
      ownerId: job.ownerId,
      jobName: job.name,
      outcome: 'succeeded',
      detail: readyLabel,
      attempt,
      ranAt: Date.now(),
    });
    return { ok: true, detail: readyLabel };
  } catch (err) {
    const msg = (err instanceof Error ? err.message : 'Execution failed').slice(0, 260);
    job.retryCount += 1;
    job.lastOutcome = `Error: ${msg}`;
    if (job.retryCount >= job.maxRetries) {
      job.status = 'failed';
      job.nextRunAt = Date.now() + job.intervalMinutes * 60_000;
    } else {
      // Exponential backoff (1m, 2m, 4m, ... capped at 30m)
      const backoffMin = Math.min(2 ** Math.max(0, job.retryCount - 1), 30);
      job.status = 'active';
      job.nextRunAt = Date.now() + backoffMin * 60_000;
    }
    recordSchedulerLog({
      jobId: job.id,
      ownerId: job.ownerId,
      jobName: job.name,
      outcome: 'failed',
      detail: msg,
      attempt,
      ranAt: Date.now(),
    });
    return { ok: false, detail: msg };
  }
}

const schedulerTimer = setInterval(() => {
  schedulerTickCount += 1;
  lastSchedulerTickAt = Date.now();
  const now = Date.now();
  for (const job of serverSchedulerJobs.values()) {
    if (job.status === 'active' && job.nextRunAt <= now) {
      void executeServerSchedulerJob(job, false);
    }
  }
}, 15_000);
schedulerTimer.unref?.();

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
    if (entry.createdAt < cutoff) pendingTikTokStates.delete(key);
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
  if (session.expiresAt > Date.now() + 60_000) return session;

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
    res.json({ ok: true, uptimeSec: Math.round((Date.now() - SERVER_STARTED_AT) / 1000) });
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

  // Require verified Firebase Auth ID token on all protected API namespaces
  app.use('/api/automations', requireVerifiedFirebaseUser, rateLimitByUser('ai', 30));
  app.use('/api/gemini', requireVerifiedFirebaseUser, rateLimitByUser('ai', 30));
  app.use('/api/ai-studio', requireVerifiedFirebaseUser, rateLimitByUser('ai', 30));
  app.use('/api/ai-engine', requireVerifiedFirebaseUser, rateLimitByUser('engine', 40));
  app.use('/api/ai-intelligence', requireVerifiedFirebaseUser, rateLimitByUser('ai', 20));
  app.use('/api/video', requireVerifiedFirebaseUser, rateLimitByUser('ai', 20));
  app.use('/api/analytics', requireVerifiedFirebaseUser, rateLimitByUser('ai', 20));
  app.use('/api/scheduler', requireVerifiedFirebaseUser, rateLimitByUser('scheduler', 30));
  app.use('/api/monitoring', requireVerifiedFirebaseUser, rateLimitByUser('monitoring', 40));
  app.use('/api/saas', requireVerifiedFirebaseUser, rateLimitByUser('saas', 30));
  app.use('/api/webhooks', requireVerifiedFirebaseUser, rateLimitByUser('webhook', 15));

  // --- 1. AI Multi-Provider Engine Routes ---
  app.get('/api/ai-engine/providers', (_req: Request, res: Response) => {
    const avgLatencyMs =
      aiTelemetry.succeededCalls > 0
        ? Math.round(aiTelemetry.totalLatencyMs / aiTelemetry.succeededCalls)
        : 0;
    res.json({
      providers: getProviderRegistry(),
      telemetry: {
        ...aiTelemetry,
        avgLatencyMs,
      },
    });
  });

  // --- 2. AI Content Intelligence Route ---
  app.post('/api/ai-intelligence/analyze', async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const { title, hook, scriptBody, caption, niche, durationSec, language, preferredModel } = req.body;
    if (!hook || typeof hook !== 'string' || hook.trim().length < 3) {
      res.status(400).json({ error: 'Provide at least a hook or headline to analyze.' });
      return;
    }
    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';

    try {
      const result = await runStructuredAiInteraction<{
        overallScore: number;
        scores: {
          hookStrength: number;
          retentionPacing: number;
          curiosityGap: number;
          ctaClarity: number;
          seoDiscovery: number;
        };
        sentiment: string;
        summary: string;
        strengths: string[];
        risks: string[];
        hashtagClusters: { broad: string[]; niche: string[]; longTail: string[] };
        improvedHooks: { angle: string; hook: string; reason: string }[];
        bestPostingSlots: string[];
      }>({
        preferredModel,
        systemInstruction:
          'You are a senior short-form video growth analyst and retention editor. Score concepts rigorously from 0 to 100 and output crisp, concrete intelligence in JSON.',
        prompt: [
          `Audit this short-form video concept for viral retention and search discoverability.`,
          `Output Language: Write all text fields in natural ${outputLang}.`,
          `Title: ${typeof title === 'string' ? title.slice(0, 140) : ''}`,
          `Niche: ${typeof niche === 'string' ? niche.slice(0, 80) : 'General'}`,
          `Target Duration: ${Number(durationSec) || 35}s`,
          `Opening Hook: ${hook.trim().slice(0, 280)}`,
          `Script: ${typeof scriptBody === 'string' ? scriptBody.slice(0, 2400) : ''}`,
          `Caption: ${typeof caption === 'string' ? caption.slice(0, 800) : ''}`,
        ].join('\n'),
        schema: {
          type: 'object',
          properties: {
            overallScore: { type: 'integer', description: 'Weighted score 0-100.' },
            scores: {
              type: 'object',
              properties: {
                hookStrength: { type: 'integer' },
                retentionPacing: { type: 'integer' },
                curiosityGap: { type: 'integer' },
                ctaClarity: { type: 'integer' },
                seoDiscovery: { type: 'integer' },
              },
              required: ['hookStrength', 'retentionPacing', 'curiosityGap', 'ctaClarity', 'seoDiscovery'],
            },
            sentiment: { type: 'string', description: 'Short label like High Curiosity, Educational, Urgent, or Contrarian.' },
            summary: { type: 'string', description: '2-sentence executive audit.' },
            strengths: { type: 'array', items: { type: 'string' } },
            risks: { type: 'array', items: { type: 'string' } },
            hashtagClusters: {
              type: 'object',
              properties: {
                broad: { type: 'array', items: { type: 'string' } },
                niche: { type: 'array', items: { type: 'string' } },
                longTail: { type: 'array', items: { type: 'string' } },
              },
              required: ['broad', 'niche', 'longTail'],
            },
            improvedHooks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  angle: { type: 'string' },
                  hook: { type: 'string' },
                  reason: { type: 'string' },
                },
                required: ['angle', 'hook', 'reason'],
              },
            },
            bestPostingSlots: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'overallScore',
            'scores',
            'sentiment',
            'summary',
            'strengths',
            'risks',
            'hashtagClusters',
            'improvedHooks',
            'bestPostingSlots',
          ],
        },
      });

      const d = result.data;
      const clamp100 = (n: unknown) => Math.min(Math.max(Math.round(Number(n) || 70), 0), 100);
      const normTags = (arr: unknown) =>
        Array.isArray(arr)
          ? arr.slice(0, 6).map((tag) => {
              const s = String(tag).trim().replace(/\s+/g, '');
              return (s.startsWith('#') ? s : `#${s}`).slice(0, 50);
            })
          : [];

      res.json({
        overallScore: clamp100(d.overallScore),
        scores: {
          hookStrength: clamp100(d.scores?.hookStrength),
          retentionPacing: clamp100(d.scores?.retentionPacing),
          curiosityGap: clamp100(d.scores?.curiosityGap),
          ctaClarity: clamp100(d.scores?.ctaClarity),
          seoDiscovery: clamp100(d.scores?.seoDiscovery),
        },
        sentiment: String(d.sentiment ?? 'Engaging').slice(0, 80),
        summary: String(d.summary ?? '').slice(0, 600),
        strengths: Array.isArray(d.strengths) ? d.strengths.slice(0, 5).map((s) => String(s).slice(0, 220)) : [],
        risks: Array.isArray(d.risks) ? d.risks.slice(0, 5).map((s) => String(s).slice(0, 220)) : [],
        hashtagClusters: {
          broad: normTags(d.hashtagClusters?.broad),
          niche: normTags(d.hashtagClusters?.niche),
          longTail: normTags(d.hashtagClusters?.longTail),
        },
        improvedHooks: Array.isArray(d.improvedHooks)
          ? d.improvedHooks.slice(0, 3).map((item) => ({
              angle: String(item?.angle ?? '').slice(0, 80),
              hook: String(item?.hook ?? '').slice(0, 280),
              reason: String(item?.reason ?? '').slice(0, 240),
            }))
          : [],
        bestPostingSlots: Array.isArray(d.bestPostingSlots)
          ? d.bestPostingSlots.slice(0, 4).map((s) => String(s).slice(0, 80))
          : [],
        providerUsed: result.providerUsed,
        latencyMs: result.latencyMs,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- 3. Automated Video Production: Storyboard & Subtitles Builder ---
  app.post('/api/video/storyboard', async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const { title, hook, scriptBody, durationSec, stylePreset, aspectRatio, language, preferredModel } = req.body;
    if (!title || typeof title !== 'string' || title.trim().length < 2) {
      res.status(400).json({ error: 'Provide a video title to generate scenes.' });
      return;
    }
    const safeDuration = Math.min(Math.max(Math.round(Number(durationSec) || 30), 10), 180);
    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';

    try {
      const result = await runStructuredAiInteraction<{
        scenes: {
          startSec: number;
          endSec: number;
          headline: string;
          voiceover: string;
          visualPrompt: string;
          onScreenText: string;
        }[];
      }>({
        preferredModel,
        systemInstruction:
          'You are a vertical short-form video director and editor. Break a script into crisp, timed storyboard scenes with voiceover narration, on-screen captions, and visual shot directions.',
        prompt: [
          `Build a scene-by-scene storyboard covering 0 to ${safeDuration} seconds.`,
          `Output Language: Write headline, voiceover, visualPrompt, and onScreenText in natural ${outputLang}.`,
          `Title: ${title.trim().slice(0, 140)}`,
          `Aspect Ratio: ${typeof aspectRatio === 'string' ? aspectRatio : '9:16'}`,
          `Visual Style Preset: ${typeof stylePreset === 'string' ? stylePreset.slice(0, 80) : 'Neon Kinetic'}`,
          `Hook: ${typeof hook === 'string' ? hook.slice(0, 280) : ''}`,
          `Script: ${typeof scriptBody === 'string' ? scriptBody.slice(0, 2400) : ''}`,
          `Create 4 to 7 contiguous scenes summing exactly to ${safeDuration} seconds.`,
        ].join('\n'),
        schema: {
          type: 'object',
          properties: {
            scenes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  startSec: { type: 'integer' },
                  endSec: { type: 'integer' },
                  headline: { type: 'string' },
                  voiceover: { type: 'string' },
                  visualPrompt: { type: 'string' },
                  onScreenText: { type: 'string' },
                },
                required: ['startSec', 'endSec', 'headline', 'voiceover', 'visualPrompt', 'onScreenText'],
              },
            },
          },
          required: ['scenes'],
        },
      });

      const rawScenes = Array.isArray(result.data.scenes) ? result.data.scenes.slice(0, 10) : [];
      const scenes = rawScenes.map((s, idx) => ({
        index: idx + 1,
        startSec: Math.max(0, Math.round(Number(s.startSec) || 0)),
        endSec: Math.min(safeDuration, Math.max(Math.round(Number(s.endSec) || safeDuration), 1)),
        headline: String(s.headline ?? `Scene ${idx + 1}`).slice(0, 100),
        voiceover: String(s.voiceover ?? '').slice(0, 400),
        visualPrompt: String(s.visualPrompt ?? '').slice(0, 320),
        onScreenText: String(s.onScreenText ?? '').slice(0, 100),
      }));

      res.json({ scenes, providerUsed: result.providerUsed, latencyMs: result.latencyMs });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- 5. Server-side Scheduler Engine Routes ---
  app.get('/api/scheduler/jobs', (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const jobs = Array.from(serverSchedulerJobs.values())
      .filter((j) => j.ownerId === uid)
      .sort((a, b) => a.nextRunAt - b.nextRunAt);
    const logs = serverSchedulerLogs.filter((l) => l.ownerId === uid).slice(0, 60);
    res.json({
      heartbeat: {
        running: true,
        tickCount: schedulerTickCount,
        lastTickAt: lastSchedulerTickAt,
        uptimeSec: Math.round((Date.now() - SERVER_STARTED_AT) / 1000),
      },
      jobs,
      logs,
    });
  });

  app.post('/api/scheduler/jobs', async (req: AuthenticatedRequest, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const uid = req.authUid!;
    const { id, name, platform, cadenceExpr, intervalMinutes, timezone, webhookUrl, postTitle, maxRetries } = req.body;
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Job name must be at least 2 characters.' });
      return;
    }
    const safeWebhook = typeof webhookUrl === 'string' && webhookUrl.trim() ? webhookUrl.trim() : '';
    if (safeWebhook) {
      const resolved = await validateAndResolveExternalHttpsUrl(safeWebhook);
      if (!resolved) {
        res.status(400).json({ error: 'Webhook URL must be a valid public HTTPS endpoint.' });
        return;
      }
    }
    const allowedPlatforms = new Set(['tiktok', 'youtube_shorts', 'instagram_reels', 'facebook_reels', 'webhook']);
    const safePlatform = typeof platform === 'string' && allowedPlatforms.has(platform) ? platform : 'tiktok';
    const jobId = typeof id === 'string' && /^[a-zA-Z0-9_\-]{1,128}$/.test(id) ? id : crypto.randomUUID();
    const safeInterval = Math.min(Math.max(Math.round(Number(intervalMinutes) || 60), 1), 43200);
    const job: ServerSchedulerJob = {
      id: jobId,
      ownerId: uid,
      name: name.trim().slice(0, 120),
      platform: safePlatform as ServerSchedulerJob['platform'],
      cadenceExpr: typeof cadenceExpr === 'string' && cadenceExpr.trim() ? cadenceExpr.trim().slice(0, 80) : `Every ${safeInterval}m`,
      intervalMinutes: safeInterval,
      timezone: typeof timezone === 'string' && timezone.trim() ? timezone.trim().slice(0, 64) : 'Asia/Jakarta',
      webhookUrl: safeWebhook,
      postTitle: typeof postTitle === 'string' ? postTitle.trim().slice(0, 140) : '',
      maxRetries: Math.min(Math.max(Math.round(Number(maxRetries) || 3), 0), 10),
      retryCount: 0,
      status: 'active',
      lastRunAt: null,
      nextRunAt: Date.now() + safeInterval * 60_000,
      lastOutcome: 'Registered on server scheduler',
    };
    serverSchedulerJobs.set(`${uid}:${jobId}`, job);
    res.json({ job });
  });

  app.post('/api/scheduler/jobs/:id/toggle', (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const key = `${uid}:${req.params.id}`;
    const job = serverSchedulerJobs.get(key);
    if (!job || job.ownerId !== uid) {
      res.status(404).json({ error: 'Scheduled job not found on server runner.' });
      return;
    }
    job.status = job.status === 'active' ? 'paused' : 'active';
    if (job.status === 'active') {
      job.retryCount = 0;
      job.nextRunAt = Date.now() + job.intervalMinutes * 60_000;
    }
    res.json({ job });
  });

  app.post('/api/scheduler/jobs/:id/run-now', async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const key = `${uid}:${req.params.id}`;
    const job = serverSchedulerJobs.get(key);
    if (!job || job.ownerId !== uid) {
      res.status(404).json({ error: 'Scheduled job not found on server runner.' });
      return;
    }
    const result = await executeServerSchedulerJob(job, true);
    res.json({ ok: result.ok, detail: result.detail, job });
  });

  app.delete('/api/scheduler/jobs/:id', (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const key = `${uid}:${req.params.id}`;
    serverSchedulerJobs.delete(key);
    res.json({ ok: true });
  });

  // --- 6. Publishing Monitoring Summary ---
  app.get('/api/monitoring/summary', (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUid!;
    const userJobs = Array.from(serverSchedulerJobs.values()).filter((j) => j.ownerId === uid);
    const userLogs = serverSchedulerLogs.filter((l) => l.ownerId === uid);
    const ttSession = tiktokSessionsByUid.get(uid);
    const avgLatencyMs =
      aiTelemetry.succeededCalls > 0
        ? Math.round(aiTelemetry.totalLatencyMs / aiTelemetry.succeededCalls)
        : 0;
    res.json({
      uptimeSec: Math.round((Date.now() - SERVER_STARTED_AT) / 1000),
      scheduler: {
        activeJobs: userJobs.filter((j) => j.status === 'active').length,
        failedJobs: userJobs.filter((j) => j.status === 'failed').length,
        totalTicks: schedulerTickCount,
        lastTickAt: lastSchedulerTickAt,
        recentFailures: userLogs.filter((l) => l.outcome === 'failed').slice(0, 10),
      },
      aiEngine: {
        ...aiTelemetry,
        avgLatencyMs,
        providersConfigured: getProviderRegistry().filter((p) => p.configured).length,
      },
      tiktokVault: {
        connected: Boolean(ttSession),
        expiresAt: ttSession?.expiresAt ?? null,
      },
    });
  });

  // --- 7. Analytics Intelligence Route ---
  app.post('/api/analytics/insights', async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const { metricsSummary, language, preferredModel } = req.body;
    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';
    try {
      const result = await runStructuredAiInteraction<{
        executiveSummary: string;
        topOpportunities: string[];
        bestPostingWindows: string[];
        recommendedFormats: string[];
        riskAlerts: string[];
      }>({
        preferredModel,
        systemInstruction:
          'You are a growth strategist reviewing a creator studio operational dataset. Provide actionable, realistic insights grounded strictly in the provided metrics.',
        prompt: [
          `Analyze this creator workspace operational snapshot and produce concise growth recommendations.`,
          `Output Language: Write all fields in natural ${outputLang}.`,
          `Snapshot JSON: ${JSON.stringify(metricsSummary ?? {}).slice(0, 2200)}`,
        ].join('\n'),
        schema: {
          type: 'object',
          properties: {
            executiveSummary: { type: 'string' },
            topOpportunities: { type: 'array', items: { type: 'string' } },
            bestPostingWindows: { type: 'array', items: { type: 'string' } },
            recommendedFormats: { type: 'array', items: { type: 'string' } },
            riskAlerts: { type: 'array', items: { type: 'string' } },
          },
          required: ['executiveSummary', 'topOpportunities', 'bestPostingWindows', 'recommendedFormats', 'riskAlerts'],
        },
      });
      const d = result.data;
      const toArr = (v: unknown) =>
        Array.isArray(v) ? v.slice(0, 5).map((x) => String(x).slice(0, 240)) : [];
      res.json({
        executiveSummary: String(d.executiveSummary ?? '').slice(0, 600),
        topOpportunities: toArr(d.topOpportunities),
        bestPostingWindows: toArr(d.bestPostingWindows),
        recommendedFormats: toArr(d.recommendedFormats),
        riskAlerts: toArr(d.riskAlerts),
        providerUsed: result.providerUsed,
        latencyMs: result.latencyMs,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- 10. SaaS Management Status Route ---
  app.get('/api/saas/status', (_req: Request, res: Response) => {
    res.json({
      plans: [
        {
          id: 'free',
          label: 'Creator Free',
          priceMonthlyUsd: 0,
          limits: {
            projects: 2,
            pipelines: 5,
            posts: 50,
            aiCallsPerMonth: 100,
            videoJobs: 15,
            scheduledJobs: 5,
            channels: 3,
            teamSeats: 1,
          },
        },
        {
          id: 'pro',
          label: 'Pro Studio',
          priceMonthlyUsd: 29,
          limits: {
            projects: 10,
            pipelines: 30,
            posts: 500,
            aiCallsPerMonth: 1500,
            videoJobs: 150,
            scheduledJobs: 30,
            channels: 15,
            teamSeats: 5,
          },
        },
        {
          id: 'agency',
          label: 'Agency Scale',
          priceMonthlyUsd: 99,
          limits: {
            projects: 50,
            pipelines: 150,
            posts: 5000,
            aiCallsPerMonth: 10000,
            videoJobs: 1000,
            scheduledJobs: 150,
            channels: 60,
            teamSeats: 25,
          },
        },
      ],
    });
  });

  // Public TikTok OAuth 2.0 redirect callback (verifies single-use 256-bit state + PKCE verifier)
  app.get(['/api/tiktok/oauth/callback', '/api/tiktok/oauth/callback/'], async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';

    if (oauthError) {
      if (state && pendingTikTokStates.has(state)) pendingTikTokStates.delete(state);
      res.status(400).type('html').send(renderOAuthPopupResultHtml(false, 'TikTok authorization was cancelled or denied.'));
      return;
    }

    if (!state || state.length > 128 || !code || code.length > 2048) {
      res.status(400).type('html').send(renderOAuthPopupResultHtml(false, 'Invalid TikTok OAuth callback parameters.'));
      return;
    }

    pruneExpiredTikTokStates();
    const pending = pendingTikTokStates.get(state);
    pendingTikTokStates.delete(state);

    if (!pending) {
      res.status(400).type('html').send(renderOAuthPopupResultHtml(false, 'OAuth session expired or invalid state token. Please try again.'));
      return;
    }

    const creds = getTikTokClientCredentials();
    if (!creds) {
      res.status(503).type('html').send(renderOAuthPopupResultHtml(false, 'TikTok OAuth credentials are not configured on the server.'));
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
        res.status(400).type('html').send(renderOAuthPopupResultHtml(false, 'Unable to complete TikTok login verification.'));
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

  // --- Existing AI Endpoints upgraded to Interactions API + Multi-Provider Router ---
  app.post('/api/automations/generate', async (req: Request, res: Response) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const { topic, niche, hookStyle, targetDurationSec, ctaTemplate, creatorHandle, language, preferredModel } =
      req.body;

    if (!topic || typeof topic !== 'string' || topic.trim().length < 2) {
      res.status(400).json({ error: 'Please provide a video topic or brief (at least 2 characters).' });
      return;
    }

    const duration = Math.min(Math.max(Number(targetDurationSec) || 35, 10), 180);
    const safeNiche = typeof niche === 'string' && niche.trim() ? niche.trim().slice(0, 80) : 'Creator Education';
    const safeHookStyle =
      typeof hookStyle === 'string' && hookStyle.trim() ? hookStyle.trim().slice(0, 80) : 'Visual Proof First';
    const safeCta =
      typeof ctaTemplate === 'string' && ctaTemplate.trim()
        ? ctaTemplate.trim().slice(0, 240)
        : 'Comment GUIDE for the checklist.';
    const safeHandle =
      typeof creatorHandle === 'string' && creatorHandle.trim() ? creatorHandle.trim().slice(0, 64) : '@creator';
    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';

    try {
      const result = await runStructuredAiInteraction<Record<string, unknown>>({
        preferredModel,
        systemInstruction:
          'You are a senior short-form TikTok creative director. Produce crisp, authentic, high-retention vertical video packages with zero filler or corporate buzzwords.',
        prompt: [
          `Create a production-ready TikTok short-form video script package for creator ${safeHandle}.`,
          `Output Language: Write all fields (title, hook, hookVariants, scriptBody, visualCues, caption, hashtags, audioDirection) in natural, conversational ${outputLang}.`,
          `Topic / Brief: ${topic.trim().slice(0, 500)}`,
          `Content Niche: ${safeNiche}`,
          `Opening Hook Style: ${safeHookStyle}`,
          `Target Duration: ${duration} seconds`,
          `Call-to-Action Template: ${safeCta}`,
          `Keep hooks punchy, natural, and conversational without clichés. Format scriptBody with timecode beats like [0:00-0:03], [0:03-0:15], etc.`,
        ].join('\n'),
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Concise working title under 90 characters.' },
            hook: { type: 'string', description: 'Primary 0-3 second spoken and visual opening hook under 200 characters.' },
            hookVariants: { type: 'array', items: { type: 'string' }, description: 'Exactly 3 distinct opening hook variations.' },
            scriptBody: { type: 'string', description: 'Full spoken teleprompter script organized by timecode beats.' },
            visualCues: { type: 'array', items: { type: 'string' }, description: '4 to 6 concrete camera framing, B-roll, or on-screen text cues.' },
            caption: { type: 'string', description: 'Ready-to-publish TikTok post caption under 220 characters.' },
            hashtags: { type: 'array', items: { type: 'string' }, description: '5 to 7 relevant TikTok hashtags starting with #.' },
            audioDirection: { type: 'string', description: 'Brief pacing and background audio mood recommendation.' },
            durationSec: { type: 'integer', description: 'Estimated spoken runtime in seconds.' },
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
      });

      const parsed = result.data;
      res.json({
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
        providerUsed: result.providerUsed,
        latencyMs: result.latencyMs,
      });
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
    const { hook, niche, targetDurationSec, language, preferredModel } = req.body;
    if (!hook || typeof hook !== 'string' || hook.trim().length < 3) {
      res.status(400).json({ error: 'Please provide a hook to analyze.' });
      return;
    }
    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';

    try {
      const result = await runStructuredAiInteraction<{
        retentionCritique?: string;
        rewrites?: { angle?: string; hook?: string; whyItWorks?: string }[];
      }>({
        preferredModel,
        systemInstruction:
          'You are a TikTok retention editor. Diagnose weak openings concisely and craft specific, curiosity-driven 3-second hooks.',
        prompt: [
          `Evaluate this TikTok opening hook (first 3 seconds): "${hook.trim().slice(0, 280)}"`,
          `Niche: ${typeof niche === 'string' ? niche.slice(0, 80) : 'General'}`,
          `Video Duration: ${Number(targetDurationSec) || 30}s`,
          `Output Language: Respond in natural ${outputLang} for retentionCritique, angle, hook, and whyItWorks.`,
          `Give a direct 2-sentence critique of why viewers might scroll or stay, then provide 3 sharper alternative hooks.`,
        ].join('\n'),
        schema: {
          type: 'object',
          properties: {
            retentionCritique: { type: 'string' },
            rewrites: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  angle: { type: 'string' },
                  hook: { type: 'string' },
                  whyItWorks: { type: 'string' },
                },
                required: ['angle', 'hook', 'whyItWorks'],
              },
            },
          },
          required: ['retentionCritique', 'rewrites'],
        },
      });

      const parsed = result.data;
      res.json({
        retentionCritique: String(parsed.retentionCritique ?? '').slice(0, 800),
        rewrites: Array.isArray(parsed.rewrites)
          ? parsed.rewrites.slice(0, 3).map((rw) => ({
              angle: String(rw?.angle ?? '').slice(0, 80),
              hook: String(rw?.hook ?? '').slice(0, 280),
              whyItWorks: String(rw?.whyItWorks ?? '').slice(0, 300),
            }))
          : [],
        providerUsed: result.providerUsed,
        latencyMs: result.latencyMs,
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
    const { viewerComment, keyword, brandTone, dmOffer, language, preferredModel } = req.body;
    if (!viewerComment || typeof viewerComment !== 'string' || viewerComment.trim().length < 1) {
      res.status(400).json({ error: 'Please provide a viewer comment to draft a reply.' });
      return;
    }
    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';

    try {
      const result = await runStructuredAiInteraction<{ publicReply?: string; dmFollowUp?: string }>({
        preferredModel,
        systemInstruction:
          'Draft a natural human TikTok public comment reply (under 200 characters) and a concise direct-message follow-up (under 500 characters). Avoid robotic phrasing.',
        prompt: [
          `Viewer comment on TikTok: "${viewerComment.trim().slice(0, 400)}"`,
          typeof keyword === 'string' && keyword.trim() ? `Matched automation keyword: ${keyword.trim().slice(0, 64)}` : '',
          typeof brandTone === 'string' && brandTone.trim()
            ? `Creator tone: ${brandTone.trim().slice(0, 100)}`
            : 'Creator tone: Warm, helpful, concise',
          typeof dmOffer === 'string' && dmOffer.trim() ? `Resource / DM offer context: ${dmOffer.trim().slice(0, 400)}` : '',
          `Output Language: Write both publicReply and dmFollowUp in natural ${outputLang}.`,
        ]
          .filter(Boolean)
          .join('\n'),
        schema: {
          type: 'object',
          properties: {
            publicReply: { type: 'string' },
            dmFollowUp: { type: 'string' },
          },
          required: ['publicReply', 'dmFollowUp'],
        },
      });

      res.json({
        publicReply: String(result.data.publicReply ?? '').slice(0, 300),
        dmFollowUp: String(result.data.dmFollowUp ?? '').slice(0, 1000),
        providerUsed: result.providerUsed,
        latencyMs: result.latencyMs,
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
    const { niche, audience, goal, language, preferredModel } = req.body;
    if (!niche || typeof niche !== 'string' || niche.trim().length < 2) {
      res.status(400).json({ error: 'Please provide a content niche or topic (at least 2 characters).' });
      return;
    }

    const safeNiche = niche.trim().slice(0, 120);
    const safeAudience =
      typeof audience === 'string' && audience.trim() ? audience.trim().slice(0, 140) : 'TikTok creators & young professionals';
    const safeGoal =
      typeof goal === 'string' && goal.trim() ? goal.trim().slice(0, 140) : 'High watch time, saves, and comment engagement';
    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';

    try {
      const result = await runStructuredAiInteraction<{ ideas?: Record<string, unknown>[] }>({
        preferredModel,
        systemInstruction:
          'You are the lead creative strategist inside AUTOTIKTOK AI Studio. Deliver actionable TikTok video concepts with concrete visual setups, punchy 3-second hooks, captions, and hashtags.',
        prompt: [
          `Generate 5 distinct, high-retention TikTok video concepts for AUTOTIKTOK AI Studio.`,
          `Output Language: Write all fields in natural ${outputLang}.`,
          `Niche / Topic: ${safeNiche}`,
          `Target Audience: ${safeAudience}`,
          `Campaign Goal: ${safeGoal}`,
          `Each concept should feel fresh, concrete, and ready for vertical 9:16 filming without clichés.`,
        ].join('\n'),
        schema: {
          type: 'object',
          properties: {
            ideas: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  formatAngle: { type: 'string' },
                  hook: { type: 'string' },
                  visualConcept: { type: 'string' },
                  caption: { type: 'string' },
                  hashtags: { type: 'array', items: { type: 'string' } },
                  durationSec: { type: 'integer' },
                },
                required: ['title', 'formatAngle', 'hook', 'visualConcept', 'caption', 'hashtags', 'durationSec'],
              },
            },
          },
          required: ['ideas'],
        },
      });

      const ideas = Array.isArray(result.data.ideas)
        ? result.data.ideas.slice(0, 5).map((item) => ({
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

      res.json({ ideas, providerUsed: result.providerUsed, latencyMs: result.latencyMs });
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
    const { message, history, niche, creatorHandle, language, preferredModel } = req.body;
    if (!message || typeof message !== 'string' || message.trim().length < 2) {
      res.status(400).json({ error: 'Please enter a prompt or question for the AI Studio assistant.' });
      return;
    }

    const outputLang = language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';
    const historyLines = Array.isArray(history)
      ? history
          .slice(-6)
          .filter((turn): turn is { role?: unknown; text?: unknown } => isPlainObject(turn))
          .map(
            (turn) =>
              `${turn.role === 'assistant' ? 'Assistant' : 'Creator'}: ${
                typeof turn.text === 'string' ? turn.text.slice(0, 400) : ''
              }`,
          )
          .join('\n')
      : '';

    try {
      const result = await runStructuredAiInteraction<{
        reply?: string;
        suggestedHook?: string;
        suggestedCta?: string;
        hashtags?: unknown[];
      }>({
        preferredModel,
        systemInstruction:
          'You are the creative strategy assistant inside AUTOTIKTOK AI Studio. Give practical, specific TikTok strategy, hook rewrites, filming direction, captions, and hashtags with zero fluff.',
        prompt: [
          `Creator Handle: ${typeof creatorHandle === 'string' && creatorHandle.trim() ? creatorHandle.trim().slice(0, 64) : '@creator'}`,
          `Focus Niche: ${typeof niche === 'string' && niche.trim() ? niche.trim().slice(0, 100) : 'Short-form TikTok growth'}`,
          `Output Language: Respond naturally in ${outputLang}.`,
          historyLines ? `Recent conversation:\n${historyLines}` : '',
          `Creator request: ${message.trim().slice(0, 1200)}`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string' },
            suggestedHook: { type: 'string' },
            suggestedCta: { type: 'string' },
            hashtags: { type: 'array', items: { type: 'string' } },
          },
          required: ['reply'],
        },
      });

      const parsed = result.data;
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
        providerUsed: result.providerUsed,
        latencyMs: result.latencyMs,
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
        allowedHosts: true,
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
