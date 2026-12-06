import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Copy,
  Loader2,
  Send,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { getTranslations } from '../i18n';
import { authorizedFetch } from '../services/apiClient';
import {
  COVER_ASSETS,
  LIMITS,
  type AppLanguage,
  type AutomationWorkflow,
  type CoverKey,
  type PostStatus,
  type TikTokPost,
} from '../types';

interface PostInspectorDrawerProps {
  language: AppLanguage;
  post: TikTokPost;
  automations: AutomationWorkflow[];
  creatorHandle?: string;
  onClose: () => void;
  onSave: (
    postId: string,
    updates: {
      title: string;
      niche: string;
      hook: string;
      hookVariants: string[];
      scriptBody: string;
      visualCues: string[];
      caption: string;
      hashtags: string[];
      audioDirection: string;
      durationSec: number;
      scheduledFor?: string;
      coverKey: CoverKey;
      status: PostStatus;
    },
  ) => Promise<void>;
  onDelete: (postId: string) => Promise<void>;
  onDispatchWebhook: (webhookUrl: string, post: TikTokPost) => Promise<void>;
}

interface HookAnalysis {
  retentionCritique: string;
  rewrites: { angle: string; hook: string; whyItWorks: string }[];
}

export function PostInspectorDrawer({
  language,
  post,
  automations,
  creatorHandle,
  onClose,
  onSave,
  onDelete,
  onDispatchWebhook,
}: PostInspectorDrawerProps) {
  const t = getTranslations(language);
  const isArchived = post.status === 'archived';
  const [title, setTitle] = useState(post.title);
  const [niche, setNiche] = useState(post.niche);
  const [hook, setHook] = useState(post.hook);
  const [hookVariants, setHookVariants] = useState<string[]>(post.hookVariants ?? []);
  const [scriptBody, setScriptBody] = useState(post.scriptBody);
  const [caption, setCaption] = useState(post.caption);
  const [hashtagsText, setHashtagsText] = useState((post.hashtags ?? []).join(' '));
  const [audioDirection, setAudioDirection] = useState(post.audioDirection);
  const [durationSec, setDurationSec] = useState(post.durationSec);
  const [scheduledFor, setScheduledFor] = useState(post.scheduledFor ?? '');
  const [coverKey, setCoverKey] = useState<CoverKey>(post.coverKey);
  const [status, setStatus] = useState<PostStatus>(post.status);

  const [saving, setSaving] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<HookAnalysis | null>(null);
  const [copied, setCopied] = useState(false);
  const [webhookTarget, setWebhookTarget] = useState(() => {
    const linked = automations.find((a) => a.id === post.automationId);
    return linked?.webhookUrl || '';
  });
  const [dispatching, setDispatching] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parsedHashtags = hashtagsText
    .split(/[\s,]+/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .map((tag) => (tag.startsWith('#') ? tag : `#${tag}`))
    .slice(0, LIMITS.HASHTAGS_MAX);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (isArchived) return;
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      await onSave(post.id, {
        title: title.trim() || post.title,
        niche: niche.trim() || post.niche,
        hook: hook.trim() || post.hook,
        hookVariants: hookVariants.slice(0, LIMITS.HOOK_VARIANTS_MAX),
        scriptBody: scriptBody.trim() || post.scriptBody,
        visualCues: post.visualCues ?? [],
        caption: caption.trim(),
        hashtags: parsedHashtags,
        audioDirection: audioDirection.trim(),
        durationSec: Number(durationSec) || post.durationSec,
        scheduledFor: scheduledFor || undefined,
        coverKey,
        status,
      });
      setFeedback(t.inspector.savedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save post.');
    } finally {
      setSaving(false);
    }
  };

  const handleAnalyzeHook = async () => {
    setError(null);
    setAnalyzing(true);
    try {
      const response = await authorizedFetch('/api/gemini/analyze-hook', {
        method: 'POST',
        body: JSON.stringify({
          hook,
          niche,
          targetDurationSec: durationSec,
          language,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Hook analysis failed.');
      }
      setAnalysis(data as HookAnalysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze hook.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCopyPackage = async () => {
    const text = [
      `TITLE: ${title}`,
      `HOOK: ${hook}`,
      '',
      'SCRIPT:',
      scriptBody,
      '',
      'VISUAL CUES:',
      ...(post.visualCues || []).map((c, i) => `${i + 1}. ${c}`),
      '',
      `CAPTION: ${caption}`,
      `HASHTAGS: ${parsedHashtags.join(' ')}`,
    ].join('\n');
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDispatch = async () => {
    if (!webhookTarget.trim().startsWith('https://')) {
      setError(t.inspector.errWebhookUrl);
      return;
    }
    setError(null);
    setFeedback(null);
    setDispatching(true);
    try {
      await onDispatchWebhook(webhookTarget.trim(), {
        ...post,
        title,
        niche,
        hook,
        scriptBody,
        caption,
        hashtags: parsedHashtags,
        durationSec,
        scheduledFor,
        status,
      });
      setFeedback(t.inspector.webhookSentNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Webhook dispatch failed.');
    } finally {
      setDispatching(false);
    }
  };

  const coverAsset = COVER_ASSETS[coverKey];
  const inputCls =
    'w-full px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input disabled:opacity-50';

  return (
    <div className="fixed inset-0 z-50 bg-[#02040a]/75 backdrop-blur-sm flex justify-end">
      <motion.div
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="bg-[#090e1c] text-slate-100 w-full max-w-4xl h-full overflow-y-auto border-l border-cyan-500/35 flex flex-col"
      >
        <div className="sticky top-0 z-10 bg-[#090e1c]/95 backdrop-blur-md border-b border-cyan-500/25 px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold neon-text-gradient truncate">{title}</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {niche} · <span className="font-mono tabular-nums text-cyan-300">{durationSec}s</span> ·{' '}
              {t.common.postStatuses[status]}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyPackage}
              className="neon-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-cyan-300" />}
              <span className="neon-text-gradient">{copied ? t.inspector.copied : t.inspector.copyScript}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspector"
              className="neon-btn p-2 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4 text-cyan-300" />
            </button>
          </div>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
          <form onSubmit={handleSave} className="lg:col-span-8 space-y-5">
            {isArchived && (
              <div className="neon-frame p-3 rounded-lg text-xs text-slate-300">
                {t.inspector.archivedNotice}
              </div>
            )}
            {error && (
              <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-sm text-red-200">
                {error}
              </div>
            )}
            {feedback && (
              <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-sm text-emerald-200">
                {feedback}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.inspector.titleLabel}
                </label>
                <input
                  type="text"
                  disabled={isArchived}
                  maxLength={LIMITS.TITLE_MAX}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t.inspector.statusLabel}
                  </label>
                  <select
                    disabled={isArchived}
                    value={status}
                    onChange={(e) => setStatus(e.target.value as PostStatus)}
                    className={inputCls}
                  >
                    <option value="draft">{t.common.postStatuses.draft}</option>
                    <option value="scheduled">{t.common.postStatuses.scheduled}</option>
                    <option value="published">{t.common.postStatuses.published}</option>
                    <option value="archived">{t.common.postStatuses.archived}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t.inspector.durationLabel}
                  </label>
                  <input
                    type="number"
                    disabled={isArchived}
                    min={LIMITS.DURATION_MIN}
                    max={LIMITS.DURATION_MAX}
                    value={durationSec}
                    onChange={(e) => setDurationSec(Number(e.target.value))}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-300">
                  {t.inspector.hookLabel}
                </label>
                {!isArchived && (
                  <button
                    type="button"
                    onClick={handleAnalyzeHook}
                    disabled={analyzing}
                    className="neon-btn inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    {analyzing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5 text-cyan-300" />
                    )}
                    <span className="neon-text-gradient">
                      {analyzing ? t.inspector.analyzingHook : t.inspector.optimizeHook}
                    </span>
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                disabled={isArchived}
                maxLength={LIMITS.HOOK_MAX}
                value={hook}
                onChange={(e) => setHook(e.target.value)}
                className={inputCls}
              />

              {hookVariants.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  <p className="text-xs text-slate-400">{t.inspector.hookVariantsHint}</p>
                  <div className="space-y-1.5">
                    {hookVariants.map((variant, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={isArchived}
                        onClick={() => setHook(variant)}
                        className={`w-full text-left px-3 py-2 text-xs rounded-lg cursor-pointer ${
                          hook === variant ? 'neon-btn-primary' : 'neon-btn-muted'
                        }`}
                      >
                        <span className="neon-text-gradient">{variant}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {analysis && (
                <div className="neon-frame mt-3 p-4 rounded-xl space-y-3">
                  <div>
                    <p className="text-xs font-semibold neon-text-gradient mb-1">
                      {t.inspector.critiqueTitle}
                    </p>
                    <p className="text-xs text-slate-300 leading-relaxed">{analysis.retentionCritique}</p>
                  </div>
                  <div className="space-y-2">
                    {analysis.rewrites.map((rw, idx) => (
                      <div key={idx} className="neon-frame p-2.5 rounded-lg flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold neon-text-gradient">{rw.angle}</p>
                          <p className="text-xs text-cyan-200 mt-0.5">{rw.hook}</p>
                          <p className="text-xs text-slate-400 mt-0.5">{rw.whyItWorks}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setHook(rw.hook.slice(0, LIMITS.HOOK_MAX));
                            if (!hookVariants.includes(rw.hook)) {
                              setHookVariants([rw.hook, ...hookVariants].slice(0, LIMITS.HOOK_VARIANTS_MAX));
                            }
                          }}
                          className="neon-btn px-2.5 py-1 text-xs font-semibold rounded whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span className="neon-text-gradient">{t.inspector.useHook}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.inspector.scriptLabel}
              </label>
              <textarea
                rows={7}
                disabled={isArchived}
                maxLength={LIMITS.SCRIPT_MAX}
                value={scriptBody}
                onChange={(e) => setScriptBody(e.target.value)}
                className={`${inputCls} font-mono leading-relaxed py-2.5`}
              />
            </div>

            {post.visualCues && post.visualCues.length > 0 && (
              <div>
                <p className="text-xs font-medium text-slate-300 mb-1.5">{t.inspector.cuesLabel}</p>
                <ol className="neon-frame space-y-1.5 text-xs text-slate-300 rounded-lg p-3.5 list-decimal list-inside">
                  {post.visualCues.map((cue, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {cue}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.inspector.captionLabel}
                </label>
                <textarea
                  rows={3}
                  disabled={isArchived}
                  maxLength={LIMITS.CAPTION_MAX}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.inspector.hashtagsLabel}
                </label>
                <textarea
                  rows={3}
                  disabled={isArchived}
                  value={hashtagsText}
                  onChange={(e) => setHashtagsText(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.inspector.scheduleLabel}
                </label>
                <input
                  type="datetime-local"
                  disabled={isArchived}
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.inspector.audioLabel}
                </label>
                <input
                  type="text"
                  disabled={isArchived}
                  maxLength={LIMITS.AUDIO_MAX}
                  value={audioDirection}
                  onChange={(e) => setAudioDirection(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.inspector.frameLabel}
                </label>
                <select
                  disabled={isArchived}
                  value={coverKey}
                  onChange={(e) => setCoverKey(e.target.value as CoverKey)}
                  className={inputCls}
                >
                  <option value="studio">{t.common.coverLabels.studio}</option>
                  <option value="product">{t.common.coverLabels.product}</option>
                  <option value="workflow">{t.common.coverLabels.workflow}</option>
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-cyan-500/20 flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => onDelete(post.id)}
                className="neon-btn-danger inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-red-300" />
                <span className="neon-text-gradient">{t.inspector.deletePost}</span>
              </button>

              {!isArchived && (
                <button
                  type="submit"
                  disabled={saving}
                  className="neon-btn-primary px-5 py-2 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <span className="neon-text-gradient">
                    {saving ? t.inspector.saving : t.inspector.saveChanges}
                  </span>
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-4 space-y-5">
            <div>
              <p className="text-xs font-medium text-slate-300 mb-2">{t.inspector.previewLabel}</p>
              <div className="neon-frame relative aspect-[9/16] w-full max-w-[260px] mx-auto rounded-2xl overflow-hidden bg-slate-950">
                <img
                  src={coverAsset.src}
                  alt={coverAsset.alt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/25" />

                <div className="absolute top-10 inset-x-4 flex justify-center">
                  <div className="neon-frame text-xs font-semibold px-3 py-2 rounded-lg text-center max-w-[90%] leading-snug">
                    <span className="neon-text-gradient">{hook}</span>
                  </div>
                </div>

                <div className="absolute bottom-4 inset-x-4 text-white space-y-1.5">
                  <p className="text-xs font-semibold neon-text-gradient">{creatorHandle || '@creator'}</p>
                  <p className="text-xs text-white/90 line-clamp-3 leading-snug">{caption}</p>
                  <p className="text-[11px] font-mono text-white/75 truncate">
                    {parsedHashtags.join(' ')}
                  </p>
                </div>
              </div>
            </div>

            <div className="neon-frame p-4 rounded-xl space-y-3">
              <p className="text-xs font-semibold neon-text-gradient">{t.inspector.webhookTitle}</p>
              <input
                type="url"
                value={webhookTarget}
                onChange={(e) => setWebhookTarget(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 rounded-lg neon-input"
              />
              <button
                type="button"
                onClick={handleDispatch}
                disabled={dispatching}
                className="neon-btn w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                {dispatching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                ) : (
                  <Send className="w-3.5 h-3.5 text-cyan-300" />
                )}
                <span className="neon-text-gradient">
                  {dispatching ? t.inspector.dispatching : t.inspector.dispatchBtn}
                </span>
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
