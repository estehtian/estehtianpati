import React from 'react';
import { getTranslations } from '../i18n';
import type { AppLanguage } from '../types';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      const storedLang: AppLanguage =
        typeof window !== 'undefined' &&
        (window.localStorage.getItem('autotiktok_lang') === 'id' ||
          window.localStorage.getItem('autoktik_lang') === 'id' ||
          window.localStorage.getItem('cadence_lang') === 'id')
          ? 'id'
          : 'en';
      const t = getTranslations(storedLang);
      return (
        <div className="min-h-screen bg-[#05070e] text-slate-100 flex items-center justify-center p-6 futuristic-grid">
          <div className="max-w-lg w-full futuristic-panel-neon rounded-xl p-8">
            <h1 className="text-xl font-semibold neon-text-gradient mb-6">
              {t.errorBoundary.title}
            </h1>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="neon-btn-primary px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
            >
              <span className="neon-text-gradient">{t.errorBoundary.reload}</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
