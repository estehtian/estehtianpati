const NOTIF_PREF_KEY = 'autotiktok_notifications_enabled';

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export function isAppNotificationsEnabled(): boolean {
  if (typeof window === 'undefined' || !isNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  return window.localStorage.getItem(NOTIF_PREF_KEY) !== 'false';
}

export function setAppNotificationsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(NOTIF_PREF_KEY, enabled ? 'true' : 'false');
}

export async function sendAppNotification(
  title: string,
  body: string,
  targetUrl = '/?section=core-dashboard',
): Promise<boolean> {
  if (!isAppNotificationsEnabled()) return false;

  const safeTitle = title.trim().slice(0, 100) || 'Estehtian Studio';
  const safeBody = body.trim().slice(0, 240);
  const safeUrl = targetUrl.startsWith('/') ? targetUrl : '/';

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1200)),
      ]);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(safeTitle, {
          body: safeBody,
          icon: '/pwa-192x192.png',
          badge: '/pwa-monochrome-192x192.png',
          tag: `autotiktok-${Date.now()}`,
          data: { url: safeUrl },
        });
        return true;
      }
    }

    new Notification(safeTitle, {
      body: safeBody,
      icon: '/pwa-192x192.png',
    });
    return true;
  } catch {
    return false;
  }
}

export async function requestAppNotificationPermission(
  welcomeTitle: string,
  welcomeBody: string,
): Promise<NotificationPermission | 'unsupported'> {
  if (!isNotificationSupported()) return 'unsupported';

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission === 'granted') {
    setAppNotificationsEnabled(true);
    await sendAppNotification(welcomeTitle, welcomeBody, '/?section=core-dashboard');
  } else {
    setAppNotificationsEnabled(false);
  }

  return permission;
}
