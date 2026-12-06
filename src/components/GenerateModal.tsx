import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Loader2, X } from 'lucide-react';
import { getTranslations } from '../i18n';
import { authorizedFetch } from '../services/apiClient';
import { LIMITS, type AppLanguage, type CoverKey, type GeneratedPostDraft } from '../types';

interface GenerateModalProps {
  language: AppLanguage;
  creatorHandle?: string;
  defaultDurationSec?: number;
  defaultHookStyle?: string;
  onClose: () => void;
  onGenerated: (draft: GeneratedPostDraft, meta: { niche: string; coverKey: CoverKey; scheduledFor?: string }) => Promise<void>;
}

export function GenerateModal({
  language,
  creatorHandle,
  defaultDurationSec = 35,
  defaultHookStyle = 'Visual Proof First',
  onClose,
  onGenerated,
}: GenerateModalProps) {
  const t = getTranslations(language);
  const [topic, setTopic] = useState('');
  const [niche, setNiche] = useState(language === 'id' ? 'Alur Kerja Kreator' : 'Creator Workflow');
  const [hookStyle, setHookStyle] = useState(defaultHookStyle);
  const [targetDurationSec, setTargetDurationSec] = useState(defaultDurationSec);
  const [outputLanguage, setOutputLanguage] = useState<AppLanguage>(language);
  const [ctaTemplate, setCtaTemplate] = useState(
    language === 'id' ? 'Komentar PANDUAN untuk checklist lengkapnya.' : 'Comment GUIDE for the checklist.',
  );
  const [coverKey, setCoverKey] = useState<CoverKey>('studio');
  const [scheduledFor, setScheduledFor] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (topic.trim().length < 3) {
      setError(t.generateModal.errTopic);
      return;
    }

    setLoading(true);
    try {
      const response = await authorizedFetch('/api/automations/generate', {
        method: 'POST',
        body: JSON.stringify({
          topic: topic.trim(),
          niche: niche.trim(),
          hookStyle,
          targetDurationSec,
          ctaTemplate: ctaTemplate.trim(),
          creatorHandle,
          language: outputLanguage,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate TikTok script package.');
      }
      await onGenerated(data as GeneratedPostDraft, {
        niche: niche.trim() || 'General',
        coverKey,
        scheduledFor: scheduledFor || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const inputCls = 'w-full px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  return (
    <div className="fixed inset-0 z-50 bg-[#02040a]/75 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="futuristic-panel-neon rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-cyan-500/20">
          <h2 className="text-lg font-semibold neon-text-gradient">
            {t.generateModal.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="neon-btn p-2 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4 text-cyan-300" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-sm text-red-200">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.generateModal.topicLabel}
            </label>
            <textarea
              required
              rows={3}
              maxLength={500}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={t.generateModal.topicPlaceholder}
              className={`${inputCls} py-2.5`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.generateModal.nicheLabel}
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
                {t.generateModal.hookStyleLabel}
              </label>
              <select
                value={hookStyle}
                onChange={(e) => setHookStyle(e.target.value)}
                className={inputCls}
              >
                <option value="Visual Proof First">Visual Proof First</option>
                <option value="Contrarian Question">Contrarian Question</option>
                <option value="3-Step Framework">3-Step Framework</option>
                <option value="Costly Mistake">Costly Mistake</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.generateModal.outputLanguageLabel}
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
                {t.generateModal.durationLabel}
              </label>
              <input
                type="number"
                min={10}
                max={180}
                value={targetDurationSec}
                onChange={(e) => setTargetDurationSec(Number(e.target.value))}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.generateModal.frameLabel}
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
                {t.generateModal.scheduleLabel}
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
              {t.generateModal.ctaLabel}
            </label>
            <input
              type="text"
              maxLength={LIMITS.CTA_MAX}
              value={ctaTemplate}
              onChange={(e) => setCtaTemplate(e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="pt-4 border-t border-cyan-500/20 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="neon-btn px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
            >
              <span className="neon-text-gradient">{t.common.cancel}</span>
            </button>
            <button
              type="submit"
              disabled={loading}
              className="neon-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />}
              <span className="neon-text-gradient">
                {loading ? t.generateModal.generating : t.generateModal.submitBtn}
              </span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
