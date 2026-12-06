import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Database,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { getTranslations } from '../i18n';
import {
  LIMITS,
  type AppLanguage,
  type AutomationRun,
  type AutomationWorkflow,
  type ReplyRule,
  type TikTokAuthStatus,
  type TikTokPost,
  type UserProfile,
} from '../types';

interface CoreSystemViewProps {
  language: AppLanguage;
  user: User;
  profile: UserProfile;
  tiktokAuth: TikTokAuthStatus | null;
  automations: AutomationWorkflow[];
  posts: TikTokPost[];
  replyRules: ReplyRule[];
  runs: AutomationRun[];
  seeding: boolean;
  onConnectTikTok: () => Promise<void>;
  onDisconnectTikTok: () => Promise<void>;
  onSaveConfig: (updates: {
    displayName: string;
    handle: string;
    defaultTimezone: string;
    preferredLanguage: AppLanguage;
    defaultDurationSec: number;
    defaultHookStyle: string;
    defaultWebhookUrl: string;
  }) => Promise<void>;
  onSwitchGoogleAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSeedStarterPack: () => Promise<void>;
}

export function CoreSystemView({
  language,
  user,
  profile,
  tiktokAuth,
  automations,
  posts,
  replyRules,
  runs,
  seeding,
  onConnectTikTok,
  onDisconnectTikTok,
  onSaveConfig,
  onSwitchGoogleAccount,
  onSignOut,
  onSeedStarterPack,
}: CoreSystemViewProps) {
  const t = getTranslations(language);
  const [displayName, setDisplayName] = useState(profile.displayName || user.displayName || 'Creator');
  const [handle, setHandle] = useState(profile.handle || '@creator');
  const [timezone, setTimezone] = useState(profile.defaultTimezone || 'Asia/Jakarta');
  const [prefLang, setPrefLang] = useState<AppLanguage>(profile.preferredLanguage || language);
  const [defaultDurationSec, setDefaultDurationSec] = useState(profile.defaultDurationSec ?? 35);
  const [defaultHookStyle, setDefaultHookStyle] = useState(
    profile.defaultHookStyle || 'Visual Proof First',
  );
  const [defaultWebhookUrl, setDefaultWebhookUrl] = useState(profile.defaultWebhookUrl || '');

  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [ttBusy, setTtBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (defaultWebhookUrl.trim() && !defaultWebhookUrl.trim().startsWith('https://')) {
      setError(t.automationModal.errWebhook);
      return;
    }

    setSaving(true);
    try {
      const cleanHandle = handle.trim() || '@creator';
      const normalizedHandle = cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`;
      await onSaveConfig({
        displayName: displayName.trim() || 'Creator',
        handle: normalizedHandle,
        defaultTimezone: timezone.trim() || 'UTC',
        preferredLanguage: prefLang,
        defaultDurationSec: Number(defaultDurationSec) || 35,
        defaultHookStyle,
        defaultWebhookUrl: defaultWebhookUrl.trim(),
      });
      setHandle(normalizedHandle);
      setNotice(t.coreSystem.configSavedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save system configuration.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'w-full px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  const collections = [
    { label: t.coreSystem.colProfile, count: 1 },
    { label: t.coreSystem.colAutomations, count: automations.length },
    { label: t.coreSystem.colPosts, count: posts.length },
    { label: t.coreSystem.colReplies, count: replyRules.length },
    { label: t.coreSystem.colRuns, count: runs.length },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 space-y-6">
        <div className="futuristic-panel rounded-xl p-6 space-y-5">
          <h2 className="text-base font-semibold neon-text-gradient">{t.coreSystem.identityTitle}</h2>

          <div className="neon-frame p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover border border-cyan-400/50 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-slate-800 border border-cyan-400/40 flex items-center justify-center text-sm font-semibold neon-text-gradient shrink-0">
                  {(displayName || 'C')[0]}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-100 truncate">{displayName}</p>
                <p className="text-xs font-mono neon-text-gradient truncate">{handle}</p>
                <p className="inline-flex items-center gap-1 text-xs text-emerald-400 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{user.emailVerified ? t.account.verified : t.account.unverified}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={switching}
                onClick={async () => {
                  setSwitching(true);
                  try {
                    await onSwitchGoogleAccount();
                  } finally {
                    setSwitching(false);
                  }
                }}
                className="neon-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-cyan-300 ${switching ? 'animate-spin' : ''}`} />
                <span className="neon-text-gradient">
                  {switching ? t.account.switching : t.account.switchGoogleBtn}
                </span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="neon-btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 text-red-300" />
                <span className="neon-text-gradient">{t.account.signOutBtn}</span>
              </button>
            </div>
          </div>

          <div className="neon-frame p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
                className="neon-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-cyan-300" />
                <span className="neon-text-gradient">
                  {ttBusy ? t.tiktok.loggingIn : t.tiktok.loginBtn}
                </span>
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 pt-2 border-t border-cyan-500/20">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-cyan-300" />
              <h3 className="text-sm font-semibold neon-text-gradient">{t.coreSystem.configTitle}</h3>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.coreSystem.defaultDurationLabel}
                </label>
                <input
                  type="number"
                  min={LIMITS.DURATION_MIN}
                  max={LIMITS.DURATION_MAX}
                  value={defaultDurationSec}
                  onChange={(e) => setDefaultDurationSec(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.coreSystem.defaultHookLabel}
                </label>
                <select
                  value={defaultHookStyle}
                  onChange={(e) => setDefaultHookStyle(e.target.value)}
                  className={inputCls}
                >
                  {t.automationModal.hookStyles.map((style) => (
                    <option key={style} value={style}>
                      {style}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.coreSystem.defaultWebhookLabel}
              </label>
              <input
                type="url"
                maxLength={LIMITS.WEBHOOK_MAX}
                value={defaultWebhookUrl}
                onChange={(e) => setDefaultWebhookUrl(e.target.value)}
                placeholder="https://..."
                className={`${inputCls} font-mono`}
              />
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="neon-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />}
                <span className="neon-text-gradient">
                  {saving ? t.coreSystem.savingConfig : t.coreSystem.saveConfigBtn}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Workspace Summary (No database IDs, project IDs, UIDs, or raw JSON) */}
      <div className="lg:col-span-5 space-y-6">
        <div className="futuristic-panel rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold neon-text-gradient">{t.coreSystem.dbTitle}</h2>
            <Database className="w-5 h-5 text-cyan-300 shrink-0" />
          </div>

          <div className="neon-frame overflow-hidden rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900/80 border-b border-cyan-500/20 text-xs text-slate-300">
                  <th className="py-2.5 px-3.5">{t.coreSystem.collectionCol}</th>
                  <th className="py-2.5 px-3.5 text-right">{t.coreSystem.recordsCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs">
                {collections.map((col) => (
                  <tr key={col.label} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-3.5 font-medium text-slate-200">{col.label}</td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums neon-text-gradient font-semibold">
                      {col.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-2">
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedStarterPack}
              className="neon-btn w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-cyan-300" />
              <span className="neon-text-gradient">
                {seeding ? t.coreDashboard.loadingStarterPack : t.coreSystem.seedBtn}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
