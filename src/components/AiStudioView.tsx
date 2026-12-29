import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  Bot,
  Check,
  Copy,
  Cpu,
  FileText,
  Lightbulb,
  Loader2,
  Radar,
  Send,
  Sparkles,
} from 'lucide-react';
import { getTranslations } from '../i18n';
import { authorizedFetch } from '../services/apiClient';
import { ContentIntelligencePanel } from './ContentIntelligencePanel';
import {
  LIMITS,
  type AiModelRouteId,
  type AppLanguage,
  type CoverKey,
  type GeneratedIdeaConcept,
  type GeneratedPostDraft,
  type TikTokPost,
} from '../types';

type StudioTab = 'ideas' | 'script' | 'assistant' | 'intelligence';

interface AssistantTurn {
  role: 'user' | 'assistant';
  text: string;
  suggestedHook?: string;
  suggestedCta?: string;
  hashtags?: string[];
}

interface AiStudioViewProps {
  language: AppLanguage;
  creatorHandle?: string;
  defaultDurationSec?: number;
  defaultHookStyle?: string;
  posts?: TikTokPost[];
  preferredModel?: AiModelRouteId;
  onChangePreferredModel?: (model: AiModelRouteId) => void;
  onApplyScoreToPost?: (postId: string, score: number, newHook?: string) => Promise<void>;
  onLogScan?: (summary: string) => Promise<void>;
  onAiCall?: () => Promise<void>;
  onSaveDraftToQueue: (
    draft: GeneratedPostDraft,
    meta: { niche: string; coverKey: CoverKey; scheduledFor?: string },
  ) => Promise<void>;
}

export function AiStudioView({
  language,
  creatorHandle,
  defaultDurationSec = 35,
  defaultHookStyle = 'Visual Proof First',
  posts = [],
  preferredModel = 'auto',
  onChangePreferredModel,
  onApplyScoreToPost,
  onLogScan,
  onAiCall,
  onSaveDraftToQueue,
}: AiStudioViewProps) {
  const t = getTranslations(language);
  const isId = language === 'id';
  const [activeTab, setActiveTab] = useState<StudioTab>('ideas');
  const [selectedModel, setSelectedModel] = useState<AiModelRouteId>(preferredModel);
  const [lastRouteMeta, setLastRouteMeta] = useState<{ provider: string; latencyMs: number } | null>(null);

  // Tab 1: Ideas & Video Concepts
  const [ideaNiche, setIdeaNiche] = useState('');
  const [ideaAudience, setIdeaAudience] = useState('');
  const [ideaGoal, setIdeaGoal] = useState('');
  const [ideasLoading, setIdeasLoading] = useState(false);
  const [ideasError, setIdeasError] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<GeneratedIdeaConcept[]>([]);
  const [savingIdeaIdx, setSavingIdeaIdx] = useState<number | null>(null);
  const [ideaNotice, setIdeaNotice] = useState<string | null>(null);

  // Tab 2: Script, Caption & Hashtags
  const [topic, setTopic] = useState('');
  const [niche, setNiche] = useState(language === 'id' ? 'Alur Kerja Kreator' : 'Creator Workflow');
  const [hookStyle, setHookStyle] = useState(defaultHookStyle);
  const [durationSec, setDurationSec] = useState(defaultDurationSec);
  const [outputLanguage, setOutputLanguage] = useState<AppLanguage>(language);
  const [coverKey, setCoverKey] = useState<CoverKey>('studio');
  const [scheduledFor, setScheduledFor] = useState('');
  const [ctaTemplate, setCtaTemplate] = useState(
    language === 'id' ? 'Komentar PANDUAN untuk checklist lengkapnya.' : 'Comment GUIDE for the checklist.',
  );
  const [scriptLoading, setScriptLoading] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [scriptNotice, setScriptNotice] = useState<string | null>(null);

  // Tab 3: Creative Assistant
  const [assistantInput, setAssistantInput] = useState('');
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [history, setHistory] = useState<AssistantTurn[]>([]);
  const [copiedHookIdx, setCopiedHookIdx] = useState<number | null>(null);

  const inputCls = 'w-full px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  const handleGenerateIdeas = async (e: FormEvent) => {
    e.preventDefault();
    setIdeasError(null);
    setIdeaNotice(null);
    if (ideaNiche.trim().length < 2) return;
    setIdeasLoading(true);
    try {
      const res = await authorizedFetch('/api/ai-studio/ideas', {
        method: 'POST',
        body: JSON.stringify({
          niche: ideaNiche.trim(),
          audience: ideaAudience.trim(),
          goal: ideaGoal.trim(),
          language,
          preferredModel: selectedModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate video concepts.');
      setIdeas(Array.isArray(data.ideas) ? data.ideas : []);
      if (data.providerUsed) {
        setLastRouteMeta({ provider: String(data.providerUsed), latencyMs: Number(data.latencyMs) || 0 });
      }
      await onAiCall?.();
    } catch (err) {
      setIdeasError(err instanceof Error ? err.message : 'Concept generation failed.');
    } finally {
      setIdeasLoading(false);
    }
  };

  const handleSaveConcept = async (concept: GeneratedIdeaConcept, idx: number) => {
    setIdeasError(null);
    setIdeaNotice(null);
    setSavingIdeaIdx(idx);
    try {
      await onSaveDraftToQueue(
        {
          title: concept.title,
          hook: concept.hook,
          hookVariants: [concept.hook],
          scriptBody: `[0:00-0:03] HOOK: ${concept.hook}\n[0:03-${concept.durationSec}s] VISUAL CONCEPT:\n${concept.visualConcept}`,
          visualCues: [concept.visualConcept],
          caption: concept.caption,
          hashtags: concept.hashtags,
          audioDirection: `${concept.formatAngle} · Clean voiceover`,
          durationSec: concept.durationSec,
        },
        {
          niche: ideaNiche.trim() || concept.formatAngle || 'General',
          coverKey: 'studio',
        },
      );
      setIdeaNotice(t.aiStudio.savedToQueueNotice);
    } catch (err) {
      setIdeasError(err instanceof Error ? err.message : 'Unable to save draft.');
    } finally {
      setSavingIdeaIdx(null);
    }
  };

  const handleGenerateScript = async (e: FormEvent) => {
    e.preventDefault();
    setScriptError(null);
    setScriptNotice(null);
    if (topic.trim().length < 3) {
      setScriptError(t.generateModal.errTopic);
      return;
    }
    setScriptLoading(true);
    try {
      const response = await authorizedFetch('/api/automations/generate', {
        method: 'POST',
        body: JSON.stringify({
          topic: topic.trim(),
          niche: niche.trim(),
          hookStyle,
          targetDurationSec: durationSec,
          ctaTemplate: ctaTemplate.trim(),
          creatorHandle,
          language: outputLanguage,
          preferredModel: selectedModel,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to generate script package.');
      if (data.providerUsed) {
        setLastRouteMeta({ provider: String(data.providerUsed), latencyMs: Number(data.latencyMs) || 0 });
      }
      await onSaveDraftToQueue(data as GeneratedPostDraft, {
        niche: niche.trim() || 'General',
        coverKey,
        scheduledFor: scheduledFor || undefined,
      });
      await onAiCall?.();
      setScriptNotice(t.aiStudio.scriptSavedNotice);
      setTopic('');
    } catch (err) {
      setScriptError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setScriptLoading(false);
    }
  };

  const sendAssistantPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (clean.length < 2) return;
    setAssistantError(null);
    const nextHistory: AssistantTurn[] = [...history, { role: 'user', text: clean }];
    setHistory(nextHistory);
    setAssistantInput('');
    setAssistantLoading(true);
    try {
      const res = await authorizedFetch('/api/ai-studio/assistant', {
        method: 'POST',
        body: JSON.stringify({
          message: clean,
          history: nextHistory.map((h) => ({ role: h.role, text: h.text })),
          niche: niche.trim() || ideaNiche.trim(),
          creatorHandle,
          language,
          preferredModel: selectedModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Assistant request failed.');
      if (data.providerUsed) {
        setLastRouteMeta({ provider: String(data.providerUsed), latencyMs: Number(data.latencyMs) || 0 });
      }
      await onAiCall?.();
      setHistory([
        ...nextHistory,
        {
          role: 'assistant',
          text: data.reply,
          suggestedHook: data.suggestedHook,
          suggestedCta: data.suggestedCta,
          hashtags: data.hashtags,
        },
      ]);
    } catch (err) {
      setAssistantError(err instanceof Error ? err.message : 'Unable to reach creative assistant.');
    } finally {
      setAssistantLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Studio Mode Selector + Model Router */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="neon-frame flex items-center gap-2 p-1.5 rounded-xl w-full sm:w-fit max-w-full overflow-x-auto scroll-x-touch">
          <button
            type="button"
            onClick={() => setActiveTab('ideas')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
              activeTab === 'ideas' ? 'neon-btn-primary' : 'neon-btn-muted'
            }`}
          >
            <Lightbulb className="w-4 h-4 text-cyan-300" />
            <span className="neon-text-gradient">{t.aiStudio.tabIdeas}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('script')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
              activeTab === 'script' ? 'neon-btn-primary' : 'neon-btn-muted'
            }`}
          >
            <FileText className="w-4 h-4 text-cyan-300" />
            <span className="neon-text-gradient">{t.aiStudio.tabScript}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('intelligence')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
              activeTab === 'intelligence' ? 'neon-btn-primary' : 'neon-btn-muted'
            }`}
          >
            <Radar className="w-4 h-4 text-cyan-300" />
            <span className="neon-text-gradient">{isId ? 'Intelijen' : 'Intelligence'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('assistant')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
              activeTab === 'assistant' ? 'neon-btn-primary' : 'neon-btn-muted'
            }`}
          >
            <Bot className="w-4 h-4 text-cyan-300" />
            <span className="neon-text-gradient">{t.aiStudio.tabAssistant}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="neon-frame inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-slate-300">
            <Cpu className="w-3.5 h-3.5 text-cyan-300" />
            <select
              value={selectedModel}
              onChange={(e) => {
                const next = e.target.value as AiModelRouteId;
                setSelectedModel(next);
                onChangePreferredModel?.(next);
              }}
              className="bg-transparent text-xs font-mono text-cyan-200 focus:outline-none cursor-pointer"
              aria-label="AI Model Route"
            >
              <option value="auto" className="bg-slate-950">Auto Router (Fallback)</option>
              <option value="gemini-4-hydrogen" className="bg-slate-950">gemini-4-hydrogen</option>
              <option value="gemini-helium" className="bg-slate-950">gemini-helium</option>
              <option value="gemini-3.5-flash-lite" className="bg-slate-950">gemini-3.5-flash-lite</option>
            </select>
          </label>
          {lastRouteMeta && (
            <span className="neon-frame px-2.5 py-1.5 rounded-lg text-[11px] font-mono text-emerald-300">
              {lastRouteMeta.provider} · {lastRouteMeta.latencyMs}ms
            </span>
          )}
        </div>
      </div>

      {/* TAB 1: Idea & Video Concepts */}
      {activeTab === 'ideas' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 futuristic-panel rounded-xl p-4 sm:p-6 h-fit space-y-4">
            <h2 className="text-base font-semibold neon-text-gradient">{t.aiStudio.ideasTitle}</h2>

            {ideasError && (
              <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-xs text-red-200">
                {ideasError}
              </div>
            )}
            {ideaNotice && (
              <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-xs text-emerald-200">
                {ideaNotice}
              </div>
            )}

            <form onSubmit={handleGenerateIdeas} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.aiStudio.nicheLabel}
                </label>
                <input
                  type="text"
                  required
                  value={ideaNiche}
                  onChange={(e) => setIdeaNiche(e.target.value)}
                  placeholder={t.aiStudio.nichePlaceholder}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.aiStudio.audienceLabel}
                </label>
                <input
                  type="text"
                  value={ideaAudience}
                  onChange={(e) => setIdeaAudience(e.target.value)}
                  placeholder={t.aiStudio.audiencePlaceholder}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.aiStudio.goalLabel}
                </label>
                <input
                  type="text"
                  value={ideaGoal}
                  onChange={(e) => setIdeaGoal(e.target.value)}
                  placeholder={t.aiStudio.goalPlaceholder}
                  className={inputCls}
                />
              </div>

              <button
                type="submit"
                disabled={ideasLoading}
                className="neon-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                {ideasLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                ) : (
                  <Sparkles className="w-4 h-4 text-cyan-300" />
                )}
                <span className="neon-text-gradient">
                  {ideasLoading ? t.aiStudio.generatingIdeas : t.aiStudio.generateIdeasBtn}
                </span>
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {ideas.length === 0 ? (
              <div className="futuristic-panel rounded-xl p-10 text-center space-y-2">
                <Lightbulb className="w-8 h-8 text-cyan-300 mx-auto" />
                <p className="text-sm font-semibold neon-text-gradient">{t.aiStudio.ideasTitle}</p>
              </div>
            ) : (
              ideas.map((concept, idx) => (
                <motion.div
                  key={`${concept.title}-${idx}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: idx * 0.04 }}
                  className="futuristic-panel rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-400 flex items-center gap-2">
                      <span className="font-mono neon-text-gradient">0{idx + 1}</span>
                      <span aria-hidden="true">·</span>
                      <span>{concept.formatAngle}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-cyan-300">{concept.durationSec}s</span>
                    </div>
                  </div>

                  <h3 className="text-base font-semibold neon-text-gradient">{concept.title}</h3>
                  <p className="text-sm text-cyan-200 font-medium">“{concept.hook}”</p>

                  <div className="neon-frame p-3 rounded-lg space-y-1">
                    <p className="text-xs font-medium text-slate-400">{t.aiStudio.visualDirectionLabel}</p>
                    <p className="text-xs text-slate-200 leading-relaxed">{concept.visualConcept}</p>
                  </div>

                  <p className="text-xs text-slate-300">{concept.caption}</p>
                  <p className="text-xs font-mono text-cyan-300/90">
                    {concept.hashtags.join(' ')}
                  </p>

                  <div className="pt-3 border-t border-cyan-500/15 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setTopic(`${concept.title} — ${concept.hook}\nVisual concept: ${concept.visualConcept}`);
                        if (ideaNiche.trim()) setNiche(ideaNiche.trim());
                        setDurationSec(concept.durationSec);
                        setActiveTab('script');
                      }}
                      className="neon-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-cyan-300" />
                      <span className="neon-text-gradient">{t.aiStudio.sendToScript}</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingIdeaIdx === idx}
                      onClick={() => handleSaveConcept(concept, idx)}
                      className="neon-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      {savingIdeaIdx === idx && <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />}
                      <span className="neon-text-gradient">
                        {savingIdeaIdx === idx ? t.aiStudio.savingDraft : t.aiStudio.saveConceptDraft}
                      </span>
                    </button>
                  </div>
                </motion.div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Full Script, Caption & Hashtag Generator */}
      {activeTab === 'script' && (
        <div className="futuristic-panel rounded-xl p-4 sm:p-6 w-full space-y-5">
          <h2 className="text-base font-semibold neon-text-gradient">{t.aiStudio.scriptTitle}</h2>

          {scriptError && (
            <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-sm text-red-200">
              {scriptError}
            </div>
          )}
          {scriptNotice && (
            <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-sm text-emerald-200">
              {scriptNotice}
            </div>
          )}

          <form onSubmit={handleGenerateScript} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.aiStudio.topicLabel}
              </label>
              <textarea
                required
                rows={3}
                maxLength={500}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={t.aiStudio.topicPlaceholder}
                className={inputCls}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.aiStudio.nicheLabel}
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.NICHE_MAX}
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.aiStudio.hookStyleLabel}
                </label>
                <select
                  value={hookStyle}
                  onChange={(e) => setHookStyle(e.target.value)}
                  className={inputCls}
                >
                  {t.automationModal.hookStyles.map((style) => (
                    <option key={style} value={style}>
                      {style}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.aiStudio.outputLangLabel}
                </label>
                <select
                  value={outputLanguage}
                  onChange={(e) => setOutputLanguage(e.target.value as AppLanguage)}
                  className={inputCls}
                >
                  <option value="en">{t.english}</option>
                  <option value="id">{t.indonesian}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.aiStudio.durationLabel}
                </label>
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.aiStudio.frameLabel}
                </label>
                <select
                  value={coverKey}
                  onChange={(e) => setCoverKey(e.target.value as CoverKey)}
                  className={inputCls}
                >
                  <option value="studio">{t.common.coverLabels.studio}</option>
                  <option value="product">{t.common.coverLabels.product}</option>
                  <option value="workflow">{t.common.coverLabels.workflow}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.aiStudio.scheduleLabel}
                </label>
                <input
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.aiStudio.ctaLabel}
              </label>
              <input
                type="text"
                maxLength={LIMITS.CTA_MAX}
                value={ctaTemplate}
                onChange={(e) => setCtaTemplate(e.target.value)}
                className={inputCls}
              />
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={scriptLoading}
                className="neon-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                {scriptLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                ) : (
                  <Sparkles className="w-4 h-4 text-cyan-300" />
                )}
                <span className="neon-text-gradient">
                  {scriptLoading ? t.aiStudio.generatingScript : t.aiStudio.generateScriptBtn}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: Interactive Creative Assistant */}
      {activeTab === 'assistant' && (
        <div className="futuristic-panel rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 sm:px-6 py-4 border-b border-cyan-500/20 flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold neon-text-gradient">{t.aiStudio.assistantTitle}</h2>
            <Bot className="w-5 h-5 text-cyan-300 shrink-0" />
          </div>

          <div className="p-4 sm:p-6 space-y-4 min-h-[260px] max-h-[520px] overflow-y-auto">
            {history.length === 0 ? (
              <div className="py-12 text-center">
                <Bot className="w-8 h-8 text-cyan-300 mx-auto" />
              </div>
            ) : (
              history.map((turn, idx) => (
                <div
                  key={idx}
                  className={`neon-frame p-3.5 sm:p-4 rounded-xl ${
                    turn.role === 'user'
                      ? 'ml-auto max-w-[92%] sm:max-w-2xl'
                      : 'mr-auto max-w-[95%] sm:max-w-3xl space-y-3'
                  }`}
                >
                  <p className="text-sm text-slate-100 whitespace-pre-wrap leading-relaxed">
                    {turn.text}
                  </p>
                  {turn.suggestedHook && (
                    <div className="neon-frame p-3 rounded-lg flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium neon-text-gradient mb-0.5">
                          {t.aiStudio.suggestedHookLabel}
                        </p>
                        <p className="text-xs text-slate-100">{turn.suggestedHook}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(turn.suggestedHook || '');
                          setCopiedHookIdx(idx);
                          setTimeout(() => setCopiedHookIdx(null), 1500);
                        }}
                        className="neon-btn p-1.5 rounded-md cursor-pointer shrink-0"
                        aria-label="Copy hook"
                      >
                        {copiedHookIdx === idx ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-cyan-300" />
                        )}
                      </button>
                    </div>
                  )}
                  {turn.suggestedCta && (
                    <p className="text-xs text-slate-300">
                      <span className="neon-text-gradient font-medium">{t.aiStudio.suggestedCtaLabel}: </span>
                      {turn.suggestedCta}
                    </p>
                  )}
                  {turn.hashtags && turn.hashtags.length > 0 && (
                    <p className="text-xs font-mono text-cyan-300/90">{turn.hashtags.join(' ')}</p>
                  )}
                </div>
              ))
            )}
          </div>

          {assistantError && (
            <div className="mx-6 mb-3 p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-xs text-red-200">
              {assistantError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendAssistantPrompt(assistantInput);
            }}
            className="p-3 sm:p-4 border-t border-cyan-500/20 bg-slate-950/70 flex items-center gap-2 sm:gap-3"
          >
            <input
              type="text"
              value={assistantInput}
              onChange={(e) => setAssistantInput(e.target.value)}
              placeholder={t.aiStudio.assistantPlaceholder}
              className={inputCls}
            />
            <button
              type="submit"
              disabled={assistantLoading}
              className="neon-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              {assistantLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
              ) : (
                <Send className="w-4 h-4 text-cyan-300" />
              )}
              <span className="neon-text-gradient">
                {assistantLoading ? t.aiStudio.assistantThinking : t.aiStudio.assistantSend}
              </span>
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: AI Content Intelligence */}
      {activeTab === 'intelligence' && (
        <ContentIntelligencePanel
          language={language}
          posts={posts}
          preferredModel={selectedModel}
          onApplyScoreToPost={onApplyScoreToPost}
          onLogScan={onLogScan}
          onAiCall={onAiCall}
        />
      )}
    </div>
  );
}
