import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { getTranslations } from '../i18n';
import {
  COVER_ASSETS,
  LIMITS,
  type AppLanguage,
  type AutomationStatus,
  type AutomationWorkflow,
  type CoverKey,
  type TriggerType,
} from '../types';

interface AutomationModalProps {
  language: AppLanguage;
  initial?: AutomationWorkflow | null;
  defaultDurationSec?: number;
  defaultHookStyle?: string;
  defaultWebhookUrl?: string;
  onClose: () => void;
  onSave: (data: {
    name: string;
    niche: string;
    triggerType: TriggerType;
    cadenceLabel: string;
    targetDurationSec: number;
    hookStyle: string;
    ctaTemplate: string;
    webhookUrl?: string;
    coverKey: CoverKey;
    status: AutomationStatus;
  }) => Promise<void>;
}

export function AutomationModal({
  language,
  initial,
  defaultDurationSec = 35,
  defaultHookStyle = 'Visual Proof First',
  defaultWebhookUrl = '',
  onClose,
  onSave,
}: AutomationModalProps) {
  const t = getTranslations(language);
  const [name, setName] = useState(initial?.name ?? '');
  const [niche, setNiche] = useState(initial?.niche ?? (language === 'id' ? 'Alur Kerja Kreator' : 'Creator Workflow'));
  const [triggerType, setTriggerType] = useState<TriggerType>(initial?.triggerType ?? 'schedule');
  const [cadenceLabel, setCadenceLabel] = useState(
    initial?.cadenceLabel ?? (language === 'id' ? 'Sen, Rab, Jum · 09:00' : 'Mon, Wed, Fri · 09:00'),
  );
  const [targetDurationSec, setTargetDurationSec] = useState(initial?.targetDurationSec ?? defaultDurationSec);
  const [hookStyle, setHookStyle] = useState(initial?.hookStyle ?? defaultHookStyle);
  const [ctaTemplate, setCtaTemplate] = useState(
    initial?.ctaTemplate ??
      (language === 'id' ? 'Komentar PANDUAN untuk rincian lengkap.' : 'Comment GUIDE for the full breakdown.'),
  );
  const [webhookUrl, setWebhookUrl] = useState(initial?.webhookUrl ?? defaultWebhookUrl);
  const [coverKey, setCoverKey] = useState<CoverKey>(initial?.coverKey ?? 'studio');
  const [status, setStatus] = useState<AutomationStatus>(initial?.status ?? 'active');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError(t.automationModal.errName);
      return;
    }
    if (webhookUrl.trim() && !webhookUrl.trim().startsWith('https://')) {
      setError(t.automationModal.errWebhook);
      return;
    }
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        niche: niche.trim() || 'General',
        triggerType,
        cadenceLabel: cadenceLabel.trim() || 'On Demand',
        targetDurationSec: Number(targetDurationSec) || 35,
        hookStyle: hookStyle.trim() || 'Direct Outcome',
        ctaTemplate: ctaTemplate.trim(),
        webhookUrl: webhookUrl.trim() || undefined,
        coverKey,
        status,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save automation.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'w-full px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  return (
    <div className="fixed inset-0 z-50 bg-[#02040a]/75 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="futuristic-panel-neon rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-cyan-500/20">
          <h2 className="text-lg font-semibold neon-text-gradient">
            {initial ? t.automationModal.editTitle : t.automationModal.createTitle}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-sm text-red-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.automationModal.nameLabel}
              </label>
              <input
                type="text"
                required
                maxLength={LIMITS.NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.automationModal.namePlaceholder}
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.automationModal.nicheLabel}
              </label>
              <input
                type="text"
                required
                maxLength={LIMITS.NICHE_MAX}
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                placeholder={t.automationModal.nichePlaceholder}
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.automationModal.triggerLabel}
              </label>
              <select
                value={triggerType}
                onChange={(e) => setTriggerType(e.target.value as TriggerType)}
                className={inputCls}
              >
                <option value="schedule">{t.common.triggers.schedule}</option>
                <option value="trend_alert">{t.common.triggers.trend_alert}</option>
                <option value="comment_keyword">{t.common.triggers.comment_keyword}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.automationModal.cadenceLabel}
              </label>
              <input
                type="text"
                required
                maxLength={LIMITS.CADENCE_MAX}
                value={cadenceLabel}
                onChange={(e) => setCadenceLabel(e.target.value)}
                placeholder={t.automationModal.cadencePlaceholder}
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.automationModal.durationLabel}
              </label>
              <input
                type="number"
                min={LIMITS.DURATION_MIN}
                max={LIMITS.DURATION_MAX}
                value={targetDurationSec}
                onChange={(e) => setTargetDurationSec(Number(e.target.value))}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.automationModal.hookFrameworkLabel}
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
                {t.automationModal.statusLabel}
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AutomationStatus)}
                className={inputCls}
              >
                <option value="active">{t.common.automationStatuses.active}</option>
                <option value="paused">{t.common.automationStatuses.paused}</option>
                <option value="draft">{t.common.automationStatuses.draft}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.automationModal.ctaLabel}
            </label>
            <input
              type="text"
              maxLength={LIMITS.CTA_MAX}
              value={ctaTemplate}
              onChange={(e) => setCtaTemplate(e.target.value)}
              placeholder={t.automationModal.ctaPlaceholder}
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.automationModal.webhookLabel}
            </label>
            <input
              type="url"
              maxLength={LIMITS.WEBHOOK_MAX}
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://..."
              className={`${inputCls} font-mono`}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              {t.automationModal.frameLabel}
            </label>
            <div className="grid grid-cols-3 gap-3">
              {(['studio', 'product', 'workflow'] as const).map((key) => {
                const asset = COVER_ASSETS[key];
                const selected = coverKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCoverKey(key)}
                    className={`flex items-center gap-3 p-2.5 rounded-lg text-left cursor-pointer ${
                      selected ? 'neon-btn-primary' : 'neon-btn-muted'
                    }`}
                  >
                    <img
                      src={asset.src}
                      alt={asset.alt}
                      referrerPolicy="no-referrer"
                      className="w-10 h-14 object-cover rounded shrink-0 border border-cyan-500/40"
                    />
                    <span className="text-xs font-semibold leading-snug neon-text-gradient">
                      {t.common.coverLabels[key]}
                    </span>
                  </button>
                );
              })}
            </div>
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
              disabled={saving}
              className="neon-btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <span className="neon-text-gradient">
                {saving
                  ? t.automationModal.saving
                  : initial
                  ? t.automationModal.saveChanges
                  : t.automationModal.createBtn}
              </span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
