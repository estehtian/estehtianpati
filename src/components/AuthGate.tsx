import { useState } from 'react';
import { motion } from 'motion/react';
import { Calendar, Film, Globe, MessageSquareText, Workflow } from 'lucide-react';
import { getTranslations } from '../i18n';
import { COVER_ASSETS, type AppLanguage } from '../types';
import { NeonMarquee } from './NeonMarquee';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';
import { useWindowControlsOverlay } from '../hooks/usePWAInstall';

interface AuthGateProps {
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  onSignIn: () => Promise<void>;
  errorMessage: string | null;
}

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#4285F4"
        d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.1 2.5-2.3 3.2l3.6 2.8c2.1-1.9 3.3-4.8 3.3-8.3z"
      />
      <path
        fill="#FBBC05"
        d="M6.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3L2.6 6.9C1.9 8.4 1.5 10.2 1.5 12s.4 3.6 1.1 5.1l3.6-2.8z"
      />
      <path
        fill="#34A853"
        d="M12 21.5c2.6 0 4.8-.9 6.4-2.4l-3.6-2.8c-.9.6-2 .9-2.8.9-2.3 0-4.3-1.5-5-3.6l-3.6 2.8c1.6 3.1 4.8 5.1 8.6 5.1z"
      />
    </svg>
  );
}

export function AuthGate({ language, onLanguageChange, onSignIn, errorMessage }: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const wcoVisible = useWindowControlsOverlay();
  const t = getTranslations(language);

  const handleClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  const [activeSlide, setActiveSlide] = useState(0);
  const slides = (['studio', 'product', 'workflow'] as const).map((key, idx) => ({
    key,
    asset: COVER_ASSETS[key],
    card: t.auth.cards[idx],
  }));
  const currentSlide = slides[activeSlide] ?? slides[0];

  return (
    <div className="relative app-shell-dvh w-full max-w-full bg-[#04060d] text-slate-100 flex flex-col overflow-x-clip">
      <div className="pointer-events-none fixed inset-0 futuristic-grid opacity-80" />
      <div className="pointer-events-none fixed -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[420px] rounded-full bg-cyan-500/10 blur-[120px]" />
      <div className="pointer-events-none fixed bottom-0 right-0 w-[520px] h-[340px] rounded-full bg-sky-500/10 blur-[130px]" />

      {/* MOBILE TIKTOK-STYLE FULL-SCREEN REEL LOGIN (< lg) */}
      <div className="lg:hidden relative flex-1 min-h-[100dvh] w-full flex flex-col justify-between overflow-hidden bg-black">
        {/* Background vertical reel frame */}
        <img
          src={currentSlide.asset.src}
          alt={currentSlide.asset.alt}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300"
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/85 via-black/40 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-black via-black/80 to-transparent" />

        {/* Minimal TikTok-style top overlay bar */}
        <header className="relative z-20 px-4 pt-[max(0.85rem,env(safe-area-inset-top,0px))] flex items-center justify-between gap-2">
          <span className="text-base font-bold tracking-tight neon-text-gradient drop-shadow">
            {t.brand}
          </span>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label={t.languageLabel}
              className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-black/55 backdrop-blur-md border border-white/20"
            >
              <button
                type="button"
                onClick={() => onLanguageChange('en')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-full cursor-pointer ${
                  language === 'en' ? 'bg-white text-black' : 'text-white/80'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onLanguageChange('id')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-full cursor-pointer ${
                  language === 'id' ? 'bg-white text-black' : 'text-white/80'
                }`}
              >
                ID
              </button>
            </div>
            <PWAInstallButton language={language} />
          </div>
        </header>

        {/* Right-side TikTok reel switcher rail */}
        <div className="absolute right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-3">
          {slides.map((s, idx) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setActiveSlide(idx)}
              aria-label={s.card.title}
              className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-mono font-bold transition-transform cursor-pointer backdrop-blur-md ${
                idx === activeSlide
                  ? 'bg-[#FE2C55] text-white border-2 border-[#25F4EE] scale-110'
                  : 'bg-black/50 text-white/80 border border-white/25'
              }`}
            >
              0{idx + 1}
            </button>
          ))}
        </div>

        {/* Bottom thumb-zone headline + Google sign-in */}
        <div className="relative z-20 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] space-y-4">
          <div className="pr-12 space-y-2">
            <p className="text-xs font-mono font-bold tracking-wider text-[#25F4EE] drop-shadow">
              @{t.brand.toLowerCase().replace(/\s+/g, '')} · {currentSlide.card.title}
            </p>
            <h1 className="text-[26px] font-bold tracking-tight leading-tight text-white [text-wrap:balance] drop-shadow">
              {t.auth.headline}
            </h1>
            <p className="text-xs text-slate-200/90 leading-relaxed">
              {t.auth.p1Title} · {t.auth.p2Title} · {t.auth.p3Title} · {t.auth.p4Title}
            </p>
          </div>

          {errorMessage && (
            <div className="p-3 bg-red-950/80 border border-red-500/50 rounded-xl text-xs text-red-100 backdrop-blur-md">
              {errorMessage}
            </div>
          )}

          <button
            type="button"
            onClick={handleClick}
            disabled={signingIn}
            className="w-full h-12 rounded-xl bg-white text-[#04060d] font-bold text-sm inline-flex items-center justify-center gap-2.5 shadow-[0_0_24px_rgba(37,244,238,0.35),0_0_24px_rgba(254,44,85,0.28)] active:scale-[0.98] transition-transform disabled:opacity-60 cursor-pointer"
          >
            <GoogleMark />
            <span>{signingIn ? t.auth.signingIn : t.auth.continueGoogle}</span>
          </button>

          {/* Reel indicator strip */}
          <div className="flex items-center justify-center gap-1.5 pt-1">
            {slides.map((s, idx) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setActiveSlide(idx)}
                aria-label={`Slide ${idx + 1}`}
                className={`h-1 rounded-full transition-all cursor-pointer ${
                  idx === activeSlide
                    ? 'w-7 bg-gradient-to-r from-[#25F4EE] to-[#FE2C55]'
                    : 'w-2.5 bg-white/35'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* DESKTOP FULL 100% WIDTH LAYOUT (lg+) */}
      <div className="hidden lg:flex lg:flex-col lg:flex-1 android-safe-bottom">
        <header className="sticky top-0 z-20 w-full border-b border-cyan-500/30 bg-[#070b17]/90 backdrop-blur-md">
          <div
            className={`w-full h-16 flex items-center justify-between gap-6 ${
              wcoVisible ? 'wco-titlebar' : 'px-8 xl:px-10'
            }`}
          >
            <a
              href="#top"
              className="text-lg font-bold tracking-tight neon-text-gradient whitespace-nowrap shrink-0 wco-no-drag"
            >
              {t.brand}
            </a>

            <nav className="flex items-center gap-6 text-sm font-medium wco-no-drag">
              <a href="#pipelines" className="neon-text-gradient hover:opacity-90 transition-opacity whitespace-nowrap shrink-0">
                {t.auth.navPipelines}
              </a>
              <a href="#scripting" className="neon-text-gradient hover:opacity-90 transition-opacity whitespace-nowrap shrink-0">
                {t.auth.navScripting}
              </a>
              <a href="#replies" className="neon-text-gradient hover:opacity-90 transition-opacity whitespace-nowrap shrink-0">
                {t.auth.navReplies}
              </a>
              <a href="#calendar" className="neon-text-gradient hover:opacity-90 transition-opacity whitespace-nowrap shrink-0">
                {t.auth.navCalendar}
              </a>
            </nav>

            <div className="shrink-0 flex items-center gap-2 wco-no-drag">
              <PWAInstallButton language={language} />
              <button
                type="button"
                onClick={handleClick}
                disabled={signingIn}
                className="neon-btn inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <GoogleMark />
                <span className="neon-text-gradient">{signingIn ? t.auth.connecting : t.auth.signInBtn}</span>
              </button>
            </div>
          </div>
        </header>

        <div className="relative z-20">
          <NeonMarquee items={t.auth.marqueeItems} />
        </div>

        <main id="top" className="relative z-10 flex-1 w-full px-8 xl:px-10 py-12">
          <div className="grid grid-cols-12 gap-8 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="col-span-6 flex flex-col justify-between futuristic-panel-neon rounded-2xl p-10"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                  <p className="text-sm font-mono font-extrabold tracking-wider animated-rainbow-text">
                    {t.auth.kicker}
                  </p>

                  <div
                    role="group"
                    aria-label={t.languageLabel}
                    className="neon-frame inline-flex items-center gap-1 p-1 rounded-lg"
                  >
                    <Globe className="w-3.5 h-3.5 text-cyan-300 ml-1.5 mr-0.5 shrink-0" />
                    <button
                      type="button"
                      onClick={() => onLanguageChange('en')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                        language === 'en' ? 'neon-btn' : 'neon-btn-muted'
                      }`}
                    >
                      <span className="neon-text-gradient">EN</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onLanguageChange('id')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                        language === 'id' ? 'neon-btn' : 'neon-btn-muted'
                      }`}
                    >
                      <span className="neon-text-gradient">ID</span>
                    </button>
                  </div>
                </div>

                <h1 className="text-5xl font-bold tracking-tight leading-tight mb-8 [text-wrap:balance] neon-text-gradient">
                  {t.auth.headline}
                </h1>

                {errorMessage && (
                  <div className="mb-6 p-3.5 bg-red-950/60 border border-red-500/40 rounded-lg text-sm text-red-200">
                    {errorMessage}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={handleClick}
                    disabled={signingIn}
                    className="neon-btn-primary inline-flex items-center gap-2.5 px-5 py-3 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span className="bg-white rounded-full p-1 inline-flex items-center justify-center">
                      <GoogleMark />
                    </span>
                    <span className="neon-text-gradient">
                      {signingIn ? t.auth.signingIn : t.auth.continueGoogle}
                    </span>
                  </button>
                </div>
              </div>

              <div className="mt-10 pt-8 border-t border-cyan-500/20 grid grid-cols-2 gap-5">
                <div id="pipelines" className="neon-frame rounded-xl p-3 flex items-center gap-2.5 text-sm font-extrabold">
                  <Workflow className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span className="font-extrabold animated-rainbow-text">{t.auth.p1Title}</span>
                </div>
                <div id="scripting" className="neon-frame rounded-xl p-3 flex items-center gap-2.5 text-sm font-extrabold">
                  <Film className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span className="font-extrabold animated-rainbow-text">{t.auth.p2Title}</span>
                </div>
                <div id="replies" className="neon-frame rounded-xl p-3 flex items-center gap-2.5 text-sm font-extrabold">
                  <MessageSquareText className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span className="font-extrabold animated-rainbow-text">{t.auth.p3Title}</span>
                </div>
                <div id="calendar" className="neon-frame rounded-xl p-3 flex items-center gap-2.5 text-sm font-extrabold">
                  <Calendar className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span className="font-extrabold animated-rainbow-text">{t.auth.p4Title}</span>
                </div>
              </div>
            </motion.div>

            <div className="col-span-6 grid grid-cols-3 gap-4 items-stretch">
              {slides.map(({ key, asset, card }, idx) => (
                <motion.div
                  key={key}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.3,
                    delay: idx * 0.06,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  whileHover={{ y: -4 }}
                  className="neon-frame relative rounded-2xl overflow-hidden min-h-[420px] h-full"
                >
                  <img
                    src={asset.src}
                    alt={asset.alt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#05070e]/95 via-[#05070e]/30 to-transparent" />
                  <div className="absolute bottom-0 inset-x-0 p-4">
                    <p className="text-xs font-mono neon-text-gradient mb-1">0{idx + 1}</p>
                    <p className="text-sm font-semibold leading-snug neon-text-gradient">{card.title}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </main>
      </div>
      <OfflineIndicator language={language} />
    </div>
  );
}
