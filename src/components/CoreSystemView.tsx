import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Cpu,
  Database,
  Download,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getTranslations } from '../i18n';
import { authorizedFetch } from '../services/apiClient';
import {
  LIMITS,
  type AiModelRouteId,
  type AiProviderStatus,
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
    preferredAiModel?: AiModelRouteId;
  }) => Promise<void>;
  onSwitchGoogleAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSeedStarterPack: () => Promise<void>;
  onClearSubcollection?: (
    sub: 'runs' | 'posts' | 'automations' | 'replyRules' | 'videoJobs' | 'scheduledJobs' | 'socialChannels',
  ) => Promise<number>;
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
  onClearSubcollection,
}: CoreSystemViewProps) {
  const t = getTranslations(language);
  const isId = language === 'id';
  const [displayName, setDisplayName] = useState(profile.displayName || user.displayName || 'Creator');
  const [handle, setHandle] = useState(profile.handle || '@creator');
  const [timezone, setTimezone] = useState(profile.defaultTimezone || 'Asia/Jakarta');
  const [prefLang, setPrefLang] = useState<AppLanguage>(profile.preferredLanguage || language);
  const [defaultDurationSec, setDefaultDurationSec] = useState(profile.defaultDurationSec ?? 35);
  const [defaultHookStyle, setDefaultHookStyle] = useState(
    profile.defaultHookStyle || 'Visual Proof First',
  );
  const [defaultWebhookUrl, setDefaultWebhookUrl] = useState(profile.defaultWebhookUrl || '');
  const [preferredAiModel, setPreferredAiModel] = useState<AiModelRouteId>(profile.preferredAiModel || 'auto');

  const [providers, setProviders] = useState<AiProviderStatus[]>([]);
  const [confirmCleanupTarget, setConfirmCleanupTarget] = useState<'runs' | 'posts' | null>(null);
  const [cleaning, setCleaning] = useState(false);

  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [ttBusy, setTtBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    authorizedFetch('/api/ai-engine/providers')
      .then((res) => res.json())
      .then((data) => {
        if (mounted && Array.isArray(data.providers)) {
          setProviders(data.providers as AiProviderStatus[]);
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      mounted = false;
    };
  }, []);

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
        preferredAiModel,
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
        <div className="futuristic-panel rounded-xl p-4 sm:p-6 space-y-5">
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

            <div className="flex flex-wrap items-center gap-2 shrink-0">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {isId ? 'Route Model AI Default' : 'Default AI Model Route'}
                </label>
                <select
                  value={preferredAiModel}
                  onChange={(e) => setPreferredAiModel(e.target.value as AiModelRouteId)}
                  className={`${inputCls} font-mono`}
                >
                  <option value="auto">Auto Router (Fallback)</option>
                  <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                  <option value="gemini-helium">gemini-helium</option>
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                </select>
              </div>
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
        <div className="futuristic-panel rounded-xl p-4 sm:p-6 space-y-5">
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

          <div className="pt-2 space-y-2">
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
            <button
              type="button"
              onClick={() => {
                const payload = {
                  exportedAt: new Date().toISOString(),
                  profile: { displayName, handle, timezone, preferredAiModel },
                  automations: automations.map(({ id, name, niche, status, cadenceLabel, runCount }) => ({
                    id, name, niche, status, cadenceLabel, runCount,
                  })),
                  posts: posts.map(({ id, title, hook, status, scheduledFor, viralScore }) => ({
                    id, title, hook, status, scheduledFor, viralScore,
                  })),
                  replyRules: replyRules.map(({ id, keyword, matchMode, publicReply, isActive }) => ({
                    id, keyword, matchMode, publicReply, isActive,
                  })),
                };
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `estehtian-backup-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="neon-btn w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Download className="w-4 h-4 text-cyan-300" />
              <span>{isId ? 'Ekspor Backup JSON' : 'Export Workspace JSON'}</span>
            </button>
          </div>
        </div>

        {/* AI Multi-Provider Engine Status (Server-side secrets only) */}
        <div className="futuristic-panel rounded-xl p-4 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold neon-text-gradient flex items-center gap-2">
              <Cpu className="w-4 h-4 text-cyan-300" />
              {isId ? 'Status AI Multi-Provider Engine' : 'AI Multi-Provider Engine'}
            </h3>
          </div>
          <p className="text-[11px] text-slate-400">
            {isId
              ? 'Semua kredensial dikelola aman melalui environment server. Tidak ada API key yang dimasukkan atau disimpan di browser.'
              : 'Provider credentials are read strictly from server environment variables — zero keys stored in browser.'}
          </p>
          <div className="space-y-2">
            {providers.map((p) => (
              <div key={p.id} className="neon-frame rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-slate-100 truncate">{p.label}</p>
                  <p className="text-[10px] font-mono text-slate-400 truncate">{p.models.join(', ')}</p>
                </div>
                <span className={`font-mono text-[10px] uppercase shrink-0 ${p.configured ? 'text-emerald-300' : 'text-slate-400'}`}>
                  {p.configured ? (isId ? 'Siap' : 'Active') : isId ? 'Opsional' : 'Standby'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Security Audit Checklist & Safe Reset */}
        <div className="futuristic-panel rounded-xl p-4 sm:p-6 space-y-3">
          <h3 className="text-sm font-semibold neon-text-gradient flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-300" />
            {isId ? 'Checklist Keamanan Akun' : 'Security Posture Checklist'}
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-200">
            <li className="flex items-center gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />Verified Google Email Gate</li>
            <li className="flex items-center gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />TikTok OAuth 2.0 PKCE S256 & Server Vault</li>
            <li className="flex items-center gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />SSRF DNS Guard & Rate Limiting</li>
            <li className="flex items-center gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />Owner-Scoped Firestore Rules</li>
            <li className="flex items-center gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />Zero API Keys in Client Storage</li>
          </ul>

          {onClearSubcollection && (
            <div className="pt-3 border-t border-cyan-500/15 space-y-2">
              <p className="text-[11px] font-medium text-rose-300">{isId ? 'Pembersihan Data Aman' : 'Safe Workspace Cleanup'}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmCleanupTarget('runs')}
                  className="neon-btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{isId ? 'Bersihkan Riwayat Run' : 'Clear Run Logs'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCleanupTarget('posts')}
                  className="neon-btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{isId ? 'Bersihkan Draft & Post' : 'Clear Posts'}</span>
                </button>
              </div>
              {confirmCleanupTarget && (
                <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg space-y-2 text-xs text-red-100">
                  <p>
                    {isId
                      ? `Yakin hapus hingga 100 catatan di koleksi "${confirmCleanupTarget}"? Tindakan ini tidak bisa dibatalkan.`
                      : `Delete up to 100 records in "${confirmCleanupTarget}"? This action cannot be undone.`}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={cleaning}
                      onClick={async () => {
                        setCleaning(true);
                        try {
                          const removed = await onClearSubcollection(confirmCleanupTarget);
                          setNotice(isId ? `${removed} catatan berhasil dibersihkan.` : `Cleared ${removed} records.`);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Cleanup failed.');
                        } finally {
                          setCleaning(false);
                          setConfirmCleanupTarget(null);
                        }
                      }}
                      className="px-3 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {cleaning ? '...' : isId ? 'Ya, Hapus' : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCleanupTarget(null)}
                      className="px-3 py-1 rounded bg-slate-800 text-slate-200 cursor-pointer"
                    >
                      {isId ? 'Batal' : 'Cancel'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
