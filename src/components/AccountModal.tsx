import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { motion } from 'motion/react';
import { CheckCircle2, Lock, LogIn, LogOut, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { getTranslations } from '../i18n';
import { LIMITS, type AppLanguage, type TikTokAuthStatus, type UserProfile } from '../types';

interface AccountModalProps {
  language: AppLanguage;
  user: User;
  profile: UserProfile;
  tiktokAuth: TikTokAuthStatus | null;
  onConnectTikTok: () => Promise<void>;
  onDisconnectTikTok: () => Promise<void>;
  onClose: () => void;
  onSaveProfile: (updates: {
    displayName: string;
    handle: string;
    defaultTimezone: string;
    preferredLanguage: AppLanguage;
  }) => Promise<void>;
  onSwitchGoogleAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function AccountModal({
  language,
  user,
  profile,
  tiktokAuth,
  onConnectTikTok,
  onDisconnectTikTok,
  onClose,
  onSaveProfile,
  onSwitchGoogleAccount,
  onSignOut,
}: AccountModalProps) {
  const t = getTranslations(language);
  const [displayName, setDisplayName] = useState(profile.displayName || user.displayName || 'Creator');
  const [handle, setHandle] = useState(profile.handle || '@creator');
  const [timezone, setTimezone] = useState(profile.defaultTimezone || 'Asia/Jakarta');
  const [prefLang, setPrefLang] = useState<AppLanguage>(profile.preferredLanguage || language);
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [ttBusy, setTtBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const cleanHandle = handle.trim() || '@creator';
      const normalizedHandle = cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`;
      await onSaveProfile({
        displayName: displayName.trim() || 'Creator',
        handle: normalizedHandle,
        defaultTimezone: timezone.trim() || 'UTC',
        preferredLanguage: prefLang,
      });
      setHandle(normalizedHandle);
      setNotice(t.account.savedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSwitch = async () => {
    setError(null);
    setSwitching(true);
    try {
      await onSwitchGoogleAccount();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch Google account.');
    } finally {
      setSwitching(false);
    }
  };

  const inputCls = 'w-full px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  return (
    <div className="fixed inset-0 z-50 bg-[#02040a]/75 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="futuristic-panel-neon rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-cyan-500/20">
          <h2 className="text-lg font-semibold neon-text-gradient">{t.account.modalTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="neon-btn p-2 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4 text-cyan-300" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="neon-frame p-4 rounded-xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Google avatar'}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover border border-cyan-400/50 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-slate-800 border border-cyan-400/40 flex items-center justify-center text-sm font-semibold neon-text-gradient shrink-0">
                  {(user.displayName || 'C')[0]}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-400">{t.account.connectedGoogle}</p>
                <p className="text-sm font-semibold text-slate-100 truncate">
                  {displayName}
                </p>
                <p className="text-xs font-mono neon-text-gradient truncate">{handle}</p>
                <p className="inline-flex items-center gap-1 text-xs text-emerald-400 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{user.emailVerified ? t.account.verified : t.account.unverified}</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSwitch}
              disabled={switching}
              className="neon-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-300 ${switching ? 'animate-spin' : ''}`} />
              <span className="neon-text-gradient">
                {switching ? t.account.switching : t.account.switchGoogleBtn}
              </span>
            </button>
          </div>

          <div className="neon-frame p-4 rounded-xl flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-400">{t.tiktok.oauthTitle}</p>
              {tiktokAuth?.connected && tiktokAuth.profile ? (
                <div className="mt-1">
                  <p className="text-sm font-semibold text-slate-100 truncate">
                    {tiktokAuth.profile.displayName}{' '}
                    {tiktokAuth.profile.username && (
                      <span className="text-xs font-mono neon-text-gradient">
                        {tiktokAuth.profile.username}
                      </span>
                    )}
                  </p>
                  <p className="inline-flex items-center gap-1 text-xs text-emerald-400 mt-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.tiktok.connectedLabel}</span>
                  </p>
                </div>
              ) : (
                <p className="inline-flex items-center gap-1.5 text-xs text-slate-300 mt-1">
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{t.tiktok.disconnectedLabel}</span>
                </p>
              )}
            </div>

            {tiktokAuth?.connected ? (
              <button
                type="button"
                disabled={ttBusy}
                onClick={async () => {
                  setError(null);
                  setTtBusy(true);
                  try {
                    await onDisconnectTikTok();
                    setNotice(t.tiktok.disconnectedNotice);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Unable to disconnect TikTok.');
                  } finally {
                    setTtBusy(false);
                  }
                }}
                className="neon-btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 text-red-300" />
                <span className="neon-text-gradient">
                  {ttBusy ? t.tiktok.disconnecting : t.tiktok.disconnectBtn}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={ttBusy}
                onClick={async () => {
                  setError(null);
                  setTtBusy(true);
                  try {
                    await onConnectTikTok();
                    setNotice(t.tiktok.loginSuccessNotice);
                  } catch (err) {
                    const code = (err as { code?: string })?.code;
                    if (code === 'POPUP_BLOCKED') {
                      setError(t.tiktok.popupBlockedNotice);
                    } else if (code === 'TIKTOK_OAUTH_NOT_CONFIGURED') {
                      setError(t.tiktok.notConfiguredNotice);
                    } else {
                      setError(err instanceof Error ? err.message : 'TikTok login failed.');
                    }
                  } finally {
                    setTtBusy(false);
                  }
                }}
                className="neon-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-cyan-300" />
                <span className="neon-text-gradient">
                  {ttBusy ? t.tiktok.loggingIn : t.tiktok.loginBtn}
                </span>
              </button>
            )}
          </div>

          {error && (
            <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-sm text-red-200">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-sm text-emerald-200">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.account.displayNameLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.NAME_MAX}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.account.handleLabel}
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.HANDLE_MAX}
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.account.timezoneLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.TIMEZONE_MAX}
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.languageLabel}
                </label>
                <select
                  value={prefLang}
                  onChange={(e) => setPrefLang(e.target.value as AppLanguage)}
                  className={inputCls}
                >
                  <option value="en">{t.english}</option>
                  <option value="id">{t.indonesian}</option>
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-cyan-500/20 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={async () => {
                  await onSignOut();
                  onClose();
                }}
                className="neon-btn-danger inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-red-300" />
                <span className="neon-text-gradient">{t.account.signOutBtn}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="neon-btn px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <span className="neon-text-gradient">{t.common.cancel}</span>
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="neon-btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <span className="neon-text-gradient">
                    {saving ? t.account.saving : t.account.saveBtn}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
