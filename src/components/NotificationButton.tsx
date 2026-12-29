import { useState } from 'react';
import { Bell, BellOff, BellRing } from 'lucide-react';
import { getTranslations } from '../i18n';
import {
  getNotificationPermissionState,
  isAppNotificationsEnabled,
  isNotificationSupported,
  requestAppNotificationPermission,
  setAppNotificationsEnabled,
} from '../services/notificationService';
import type { AppLanguage } from '../types';

interface NotificationButtonProps {
  language: AppLanguage;
  onStatusNotice?: (msg: string) => void;
}

export function NotificationButton({ language, onStatusNotice }: NotificationButtonProps) {
  const t = getTranslations(language);
  const [supported] = useState(() => isNotificationSupported());
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState(),
  );
  const [enabled, setEnabled] = useState(() => isAppNotificationsEnabled());
  const [busy, setBusy] = useState(false);

  if (!supported) {
    return null;
  }

  const handleToggle = async () => {
    if (busy) return;

    if (permission === 'denied') {
      onStatusNotice?.(t.pwa.notifDeniedHelp);
      return;
    }

    if (permission === 'granted' && enabled) {
      setAppNotificationsEnabled(false);
      setEnabled(false);
      return;
    }

    setBusy(true);
    try {
      const nextPerm = await requestAppNotificationPermission(
        t.pwa.notifWelcomeTitle,
        t.pwa.notifWelcomeBody,
      );
      setPermission(nextPerm);
      setEnabled(nextPerm === 'granted');
      if (nextPerm === 'denied') {
        onStatusNotice?.(t.pwa.notifDeniedHelp);
      }
    } finally {
      setBusy(false);
    }
  };

  const isDenied = permission === 'denied';
  const isActive = permission === 'granted' && enabled;

  return (
    <button
      type="button"
      onClick={() => void handleToggle()}
      disabled={busy}
      aria-pressed={isActive}
      className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
        isActive ? 'neon-btn-primary' : isDenied ? 'neon-btn-danger' : 'neon-btn'
      }`}
    >
      {isActive ? (
        <BellRing className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
      ) : isDenied ? (
        <BellOff className="w-3.5 h-3.5 text-red-300 shrink-0" />
      ) : (
        <Bell className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
      )}
      <span className="hidden sm:inline neon-text-gradient">
        {isActive ? t.pwa.notifActive : isDenied ? t.pwa.notifBlocked : t.pwa.notifEnable}
      </span>
    </button>
  );
}
