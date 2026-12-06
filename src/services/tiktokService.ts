import { authorizedFetch } from './apiClient';
import type { TikTokAuthStatus, TikTokPrivacyLevel } from '../types';

export async function getTikTokAuthStatus(): Promise<TikTokAuthStatus> {
  const res = await authorizedFetch('/api/tiktok/status', { method: 'GET' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    throw new Error(data?.error || 'Unable to check TikTok login status.');
  }
  return data as TikTokAuthStatus;
}

export async function startTikTokOAuthLogin(): Promise<void> {
  const res = await authorizedFetch('/api/tiktok/oauth/url', { method: 'GET' });
  const data = (await res.json().catch(() => null)) as { url?: string; error?: string; errorCode?: string } | null;
  if (!res.ok || !data?.url) {
    const err = new Error(data?.error || 'Unable to initiate TikTok login.');
    if (data?.errorCode) {
      (err as Error & { code?: string }).code = data.errorCode;
    }
    throw err;
  }

  const popup = window.open(data.url, 'autotiktok_tiktok_oauth', 'width=600,height=720');
  if (!popup) {
    const err = new Error('Popup blocked');
    (err as Error & { code?: string }).code = 'POPUP_BLOCKED';
    throw err;
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
    };

    const onMessage = (event: MessageEvent) => {
      const origin = event.origin || '';
      let isTrustedOrigin = origin === window.location.origin;
      if (!isTrustedOrigin && origin) {
        try {
          const parsedOrigin = new URL(origin);
          const host = parsedOrigin.hostname.toLowerCase();
          isTrustedOrigin =
            (parsedOrigin.protocol === 'https:' && host.endsWith('.run.app')) ||
            host === 'localhost' ||
            host === '127.0.0.1';
        } catch {
          isTrustedOrigin = false;
        }
      }
      if (!isTrustedOrigin) return;

      if (event.data?.type === 'TIKTOK_OAUTH_SUCCESS') {
        settled = true;
        cleanup();
        resolve();
      } else if (event.data?.type === 'TIKTOK_OAUTH_ERROR') {
        settled = true;
        cleanup();
        reject(new Error(typeof event.data.error === 'string' ? event.data.error : 'TikTok login failed.'));
      }
    };

    const pollTimer = window.setInterval(() => {
      if (popup.closed && !settled) {
        settled = true;
        cleanup();
        resolve();
      }
    }, 500);

    const timeoutTimer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('TikTok authorization timed out.'));
      }
    }, 180_000);

    window.addEventListener('message', onMessage);
  });
}

export async function disconnectTikTokAccount(): Promise<void> {
  const res = await authorizedFetch('/api/tiktok/disconnect', { method: 'POST' });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || 'Unable to disconnect TikTok account.');
  }
}

export async function publishToTikTokOfficial(input: {
  title: string;
  mode: 'direct_post' | 'inbox_draft';
  privacyLevel: TikTokPrivacyLevel;
  allowDuet: boolean;
  allowStitch: boolean;
  allowComments: boolean;
  videoUrl: string;
}): Promise<{ ok: boolean; mode: 'direct_post' | 'inbox_draft'; publishId: string }> {
  const res = await authorizedFetch('/api/tiktok/publish', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to publish content to TikTok.');
  }
  return data as { ok: boolean; mode: 'direct_post' | 'inbox_draft'; publishId: string };
}

export async function fetchTikTokPublishStatus(publishId: string): Promise<{
  status: string;
  failReason: string;
}> {
  const res = await authorizedFetch('/api/tiktok/publish-status', {
    method: 'POST',
    body: JSON.stringify({ publishId }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    throw new Error(data?.error || 'Unable to fetch TikTok publish status.');
  }
  return data as { status: string; failReason: string };
}
