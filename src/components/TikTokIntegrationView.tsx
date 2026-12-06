import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { getTranslations } from '../i18n';
import { fetchTikTokPublishStatus } from '../services/tiktokService';
import type {
  AppLanguage,
  TikTokAuthStatus,
  TikTokPost,
  TikTokPrivacyLevel,
  TikTokPublishMode,
  UserProfile,
} from '../types';

interface TikTokIntegrationViewProps {
  language: AppLanguage;
  profile: UserProfile;
  posts: TikTokPost[];
  tiktokAuth: TikTokAuthStatus | null;
  onConnectTikTok: () => Promise<void>;
  onDisconnectTikTok: () => Promise<void>;
  onSaveTikTokSettings: (updates: {
    tiktokPublishMode: TikTokPublishMode;
    tiktokPrivacyLevel: TikTokPrivacyLevel;
    tiktokAllowDuet: boolean;
    tiktokAllowStitch: boolean;
    tiktokAllowComments: boolean;
  }) => Promise<void>;
  onPublishOfficial: (input: {
    post: TikTokPost;
    mode: 'direct_post' | 'inbox_draft';
    privacyLevel: TikTokPrivacyLevel;
    allowDuet: boolean;
    allowStitch: boolean;
    allowComments: boolean;
    videoUrl: string;
  }) => Promise<{ publishId: string }>;
  onDispatchTikTokPayload: (
    webhookUrl: string,
    post: TikTokPost,
    payload: Record<string, unknown>,
  ) => Promise<void>;
}

export function TikTokIntegrationView({
  language,
  profile,
  posts,
  tiktokAuth,
  onConnectTikTok,
  onDisconnectTikTok,
  onSaveTikTokSettings,
  onPublishOfficial,
  onDispatchTikTokPayload,
}: TikTokIntegrationViewProps) {
  const t = getTranslations(language);
  const [publishMode, setPublishMode] = useState<TikTokPublishMode>(
    profile.tiktokPublishMode || 'direct_post',
  );
  const [privacyLevel, setPrivacyLevel] = useState<TikTokPrivacyLevel>(
    profile.tiktokPrivacyLevel || 'PUBLIC_TO_EVERYONE',
  );
  const [allowDuet, setAllowDuet] = useState(profile.tiktokAllowDuet ?? true);
  const [allowStitch, setAllowStitch] = useState(profile.tiktokAllowStitch ?? true);
  const [allowComments, setAllowComments] = useState(profile.tiktokAllowComments ?? true);

  const [selectedPostId, setSelectedPostId] = useState<string>(() => posts[0]?.id || '');
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [relayEndpoint, setRelayEndpoint] = useState<string>(profile.defaultWebhookUrl || '');

  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);

  const [activePublishId, setActivePublishId] = useState<string>('');
  const [publishStatus, setPublishStatus] = useState<string>('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedPost = useMemo(
    () => posts.find((p) => p.id === selectedPostId) || posts[0] || null,
    [posts, selectedPostId],
  );

  const apiPayload = useMemo(() => {
    const captionWithTags = selectedPost
      ? `${selectedPost.caption} ${selectedPost.hashtags.join(' ')}`.trim().slice(0, 2200)
      : '';
    return {
      delivery_mode: publishMode,
      post_info: {
        title: captionWithTags || (selectedPost?.title ?? 'TikTok Post'),
        privacy_level: privacyLevel,
        disable_duet: !allowDuet,
        disable_stitch: !allowStitch,
        disable_comment: !allowComments,
      },
      source_info: {
        source: 'PULL_FROM_URL',
        video_cover_timestamp_ms: 1000,
      },
      autotiktok_metadata: selectedPost
        ? {
            postId: selectedPost.id,
            title: selectedPost.title,
            hook: selectedPost.hook,
            durationSec: selectedPost.durationSec,
            scheduledFor: selectedPost.scheduledFor ?? null,
            creatorHandle: tiktokAuth?.profile?.username || profile.handle || '@creator',
          }
        : null,
    };
  }, [
    selectedPost,
    publishMode,
    privacyLevel,
    allowDuet,
    allowStitch,
    allowComments,
    tiktokAuth?.profile?.username,
    profile.handle,
  ]);

  const handleTikTokLogin = async () => {
    setError(null);
    setNotice(null);
    setConnecting(true);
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
      setConnecting(false);
    }
  };

  const handleTikTokDisconnect = async () => {
    setError(null);
    setNotice(null);
    setDisconnecting(true);
    try {
      await onDisconnectTikTok();
      setActivePublishId('');
      setPublishStatus('');
      setNotice(t.tiktok.disconnectedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disconnect TikTok.');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await onSaveTikTokSettings({
        tiktokPublishMode: publishMode,
        tiktokPrivacyLevel: privacyLevel,
        tiktokAllowDuet: allowDuet,
        tiktokAllowStitch: allowStitch,
        tiktokAllowComments: allowComments,
      });
      setNotice(t.tiktok.savedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save TikTok settings.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublishOrDispatch = async () => {
    setError(null);
    setNotice(null);
    if (!selectedPost) {
      setError(t.tiktok.errNoPost);
      return;
    }

    if (publishMode === 'webhook_relay') {
      if (!relayEndpoint.trim().startsWith('https://')) {
        setError(t.tiktok.errNoWebhook);
        return;
      }
      setDispatching(true);
      try {
        await onDispatchTikTokPayload(relayEndpoint.trim(), selectedPost, apiPayload);
        setNotice(t.tiktok.dispatchedNotice);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Dispatch failed.');
      } finally {
        setDispatching(false);
      }
      return;
    }

    if (!tiktokAuth?.connected) {
      setError(t.tiktok.errNeedTikTokLogin);
      return;
    }

    if (!videoUrl.trim().startsWith('https://')) {
      setError(t.tiktok.errNoVideoUrl);
      return;
    }

    setDispatching(true);
    try {
      const result = await onPublishOfficial({
        post: selectedPost,
        mode: publishMode,
        privacyLevel,
        allowDuet,
        allowStitch,
        allowComments,
        videoUrl: videoUrl.trim(),
      });
      setActivePublishId(result.publishId);
      setPublishStatus(result.publishId ? 'PROCESSING_UPLOAD' : 'SUBMITTED');
      setNotice(t.tiktok.publishedOfficialNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'TikTok publishing failed.');
    } finally {
      setDispatching(false);
    }
  };

  const handleRefreshPublishStatus = async () => {
    if (!activePublishId) return;
    setError(null);
    setCheckingStatus(true);
    try {
      const res = await fetchTikTokPublishStatus(activePublishId);
      setPublishStatus(res.failReason ? `${res.status} — ${res.failReason}` : res.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refresh status.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const inputCls = 'w-full px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  const isOfficialMode = publishMode === 'direct_post' || publishMode === 'inbox_draft';
  const isConnected = Boolean(tiktokAuth?.connected && tiktokAuth.profile);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 space-y-6">
        {/* Official TikTok OAuth Login & Security Guard Card */}
        <div className="futuristic-panel-neon rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold neon-text-gradient">{t.tiktok.oauthTitle}</h2>
            <ShieldCheck className="w-5 h-5 text-cyan-300 shrink-0" />
          </div>

          <div className="neon-frame p-4 rounded-xl flex items-center justify-between gap-3">
            {isConnected && tiktokAuth?.profile ? (
              <div className="flex items-center gap-3 min-w-0">
                {tiktokAuth.profile.avatarUrl ? (
                  <img
                    src={tiktokAuth.profile.avatarUrl}
                    alt={tiktokAuth.profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-cyan-400/50 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-slate-800 border border-cyan-400/40 flex items-center justify-center text-xs font-semibold neon-text-gradient shrink-0">
                    {tiktokAuth.profile.displayName.slice(0, 1)}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-100 truncate">
                    {tiktokAuth.profile.displayName}
                  </p>
                  {tiktokAuth.profile.username && (
                    <p className="text-xs font-mono neon-text-gradient truncate">
                      {tiktokAuth.profile.username}
                    </p>
                  )}
                  <p className="inline-flex items-center gap-1 text-[11px] text-emerald-400 mt-0.5">
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    <span>{t.tiktok.connectedLabel}</span>
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="text-xs font-medium text-slate-300 truncate">
                  {t.tiktok.disconnectedLabel}
                </span>
              </div>
            )}

            {isConnected ? (
              <button
                type="button"
                disabled={disconnecting}
                onClick={handleTikTokDisconnect}
                className="neon-btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                {disconnecting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-red-300" />
                ) : (
                  <LogOut className="w-3.5 h-3.5 text-red-300" />
                )}
                <span className="neon-text-gradient">
                  {disconnecting ? t.tiktok.disconnecting : t.tiktok.disconnectBtn}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={connecting}
                onClick={handleTikTokLogin}
                className="neon-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                {connecting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                ) : (
                  <LogIn className="w-3.5 h-3.5 text-cyan-300" />
                )}
                <span className="neon-text-gradient">
                  {connecting ? t.tiktok.loggingIn : t.tiktok.loginBtn}
                </span>
              </button>
            )}
          </div>

          {tiktokAuth && !tiktokAuth.configured && (
            <div className="p-3 bg-amber-950/50 border border-amber-500/35 rounded-lg text-xs text-amber-200">
              {t.tiktok.notConfiguredNotice}
            </div>
          )}

          {/* Security Indicators */}
          <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
            <div className="neon-frame p-2 rounded-lg text-center truncate">
              <span className="neon-text-gradient">{t.tiktok.secPkce}</span>
            </div>
            <div className="neon-frame p-2 rounded-lg text-center truncate">
              <span className="neon-text-gradient">{t.tiktok.secState}</span>
            </div>
            <div className="neon-frame p-2 rounded-lg text-center truncate">
              <span className="neon-text-gradient">{t.tiktok.secVault}</span>
            </div>
          </div>
        </div>

        {/* TikTok Publishing Defaults */}
        <div className="futuristic-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold neon-text-gradient">{t.tiktok.configTitle}</h2>
            <Share2 className="w-5 h-5 text-cyan-300 shrink-0" />
          </div>

          {error && (
            <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-xs text-red-200">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-xs text-emerald-200">
              {notice}
            </div>
          )}

          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.tiktok.publishModeLabel}
              </label>
              <select
                value={publishMode}
                onChange={(e) => setPublishMode(e.target.value as TikTokPublishMode)}
                className={inputCls}
              >
                <option value="direct_post">{t.common.tiktokModes.direct_post}</option>
                <option value="inbox_draft">{t.common.tiktokModes.inbox_draft}</option>
                <option value="webhook_relay">{t.common.tiktokModes.webhook_relay}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.tiktok.privacyLabel}
              </label>
              <select
                value={privacyLevel}
                onChange={(e) => setPrivacyLevel(e.target.value as TikTokPrivacyLevel)}
                className={inputCls}
              >
                <option value="PUBLIC_TO_EVERYONE">{t.common.tiktokPrivacy.PUBLIC_TO_EVERYONE}</option>
                <option value="MUTUAL_FOLLOW_FRIENDS">{t.common.tiktokPrivacy.MUTUAL_FOLLOW_FRIENDS}</option>
                <option value="SELF_ONLY">{t.common.tiktokPrivacy.SELF_ONLY}</option>
              </select>
            </div>

            <div className="space-y-2.5 pt-1">
              {[
                { label: t.tiktok.allowDuet, checked: allowDuet, set: setAllowDuet },
                { label: t.tiktok.allowStitch, checked: allowStitch, set: setAllowStitch },
                { label: t.tiktok.allowComments, checked: allowComments, set: setAllowComments },
              ].map((toggle) => (
                <label
                  key={toggle.label}
                  className="neon-frame flex items-center justify-between gap-3 p-2.5 rounded-lg cursor-pointer"
                >
                  <span className="text-xs font-medium text-slate-200">{toggle.label}</span>
                  <input
                    type="checkbox"
                    checked={toggle.checked}
                    onChange={(e) => toggle.set(e.target.checked)}
                    className="w-4 h-4 accent-cyan-400 cursor-pointer"
                  />
                </label>
              ))}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="neon-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />}
              <span className="neon-text-gradient">{t.tiktok.saveSettingsBtn}</span>
            </button>
          </form>
        </div>
      </div>

      {/* Right Panel: Publish Content to Official TikTok or HTTPS Relay */}
      <div className="lg:col-span-7 futuristic-panel rounded-xl p-6 space-y-5 h-fit">
        <h2 className="text-base font-semibold neon-text-gradient">{t.tiktok.payloadTitle}</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.tiktok.selectPostLabel}
            </label>
            <select
              value={selectedPost?.id || ''}
              onChange={(e) => setSelectedPostId(e.target.value)}
              disabled={posts.length === 0}
              className={inputCls}
            >
              {posts.length === 0 ? (
                <option value="">{t.tiktok.noPostsOption}</option>
              ) : (
                posts.map((post) => (
                  <option key={post.id} value={post.id}>
                    {post.title} ({post.durationSec}s)
                  </option>
                ))
              )}
            </select>
          </div>

          {isOfficialMode ? (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.tiktok.videoUrlLabel}
              </label>
              <input
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder={t.tiktok.videoUrlPlaceholder}
                className={`${inputCls} font-mono`}
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.tiktok.webhookEndpointLabel}
              </label>
              <input
                type="url"
                value={relayEndpoint}
                onChange={(e) => setRelayEndpoint(e.target.value)}
                placeholder="https://..."
                className={`${inputCls} font-mono`}
              />
            </div>
          )}
        </div>

        {/* Clean structured summary */}
        <div className="neon-frame p-4 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <p className="text-slate-400">{t.tiktok.selectPostLabel}</p>
            <p className="text-slate-100 font-medium mt-0.5 truncate">
              {selectedPost ? selectedPost.title : '—'}
            </p>
          </div>
          <div>
            <p className="text-slate-400">{t.tiktok.publishModeLabel}</p>
            <p className="neon-text-gradient font-medium mt-0.5 truncate">
              {t.common.tiktokModes[publishMode]}
            </p>
          </div>
          <div>
            <p className="text-slate-400">{t.tiktok.privacyLabel}</p>
            <p className="text-slate-100 font-medium mt-0.5 truncate">
              {t.common.tiktokPrivacy[privacyLevel]}
            </p>
          </div>
          <div>
            <p className="text-slate-400">{t.queue.colSchedule}</p>
            <p className="text-slate-100 font-mono tabular-nums mt-0.5">
              {selectedPost?.scheduledFor ? selectedPost.scheduledFor.replace('T', ' ') : '—'}
            </p>
          </div>
        </div>

        {publishStatus && (
          <div className="neon-frame p-3.5 rounded-xl flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-400">{t.tiktok.publishStatusLabel}</p>
              <p className="text-xs font-mono neon-text-gradient truncate">{publishStatus}</p>
            </div>
            {activePublishId && (
              <button
                type="button"
                disabled={checkingStatus}
                onClick={handleRefreshPublishStatus}
                className="neon-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-cyan-300 ${checkingStatus ? 'animate-spin' : ''}`} />
                <span className="neon-text-gradient">
                  {checkingStatus ? t.tiktok.checkingStatus : t.tiktok.checkStatusBtn}
                </span>
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          {isOfficialMode && !isConnected && (
            <button
              type="button"
              disabled={connecting}
              onClick={handleTikTokLogin}
              className="neon-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
            >
              {connecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
              ) : (
                <LogIn className="w-3.5 h-3.5 text-cyan-300" />
              )}
              <span className="neon-text-gradient">
                {connecting ? t.tiktok.loggingIn : t.tiktok.loginBtn}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={dispatching || !selectedPost}
            onClick={handlePublishOrDispatch}
            className="neon-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
          >
            {dispatching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
            ) : (
              <Send className="w-3.5 h-3.5 text-cyan-300" />
            )}
            <span className="neon-text-gradient">
              {dispatching
                ? isOfficialMode
                  ? t.tiktok.publishingOfficial
                  : t.tiktok.dispatching
                : isOfficialMode
                ? t.tiktok.publishOfficialBtn
                : t.tiktok.dispatchBtn}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
