import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { getTranslations } from '../i18n';
import type { AppLanguage } from '../types';

interface OfflineIndicatorProps {
  language: AppLanguage;
}

export function OfflineIndicator({ language }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();
  const t = getTranslations(language);

  if (isOnline) {
    return null;
  }

  return (
    <div className="fixed bottom-20 lg:bottom-4 left-3 lg:left-4 z-50 inline-flex items-center gap-2 rounded-lg bg-amber-950/95 border border-amber-400/50 px-3 py-2 text-xs font-medium text-amber-200 shadow-lg backdrop-blur-md">
      <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
      <span>{t.pwa.offlineNotice}</span>
    </div>
  );
}
