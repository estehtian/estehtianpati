import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getTranslations } from '../i18n';
import type { AppLanguage } from '../types';

interface PWAInstallButtonProps {
  language: AppLanguage;
}

export function PWAInstallButton({ language }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const t = getTranslations(language);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="neon-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
        <span className="neon-text-gradient">{t.pwa.installBtn}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="neon-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
          <span className="neon-text-gradient">{t.pwa.installIosBtn}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm futuristic-panel-neon rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-semibold neon-text-gradient">{t.pwa.iosTitle}</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="neon-btn p-1.5 rounded-md cursor-pointer"
                  aria-label={t.common.dismiss}
                >
                  <X className="w-4 h-4 text-cyan-300" />
                </button>
              </div>
              <div className="space-y-2 text-sm text-slate-300">
                <p>{t.pwa.iosStep1}</p>
                <p>{t.pwa.iosStep2}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="neon-btn w-full py-2 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <span className="neon-text-gradient">{t.common.dismiss}</span>
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
