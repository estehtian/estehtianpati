import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Plus, Trash2, Wand2 } from 'lucide-react';
import { getTranslations } from '../i18n';
import { authorizedFetch } from '../services/apiClient';
import { LIMITS, type AppLanguage, type ReplyMatchMode, type ReplyRule } from '../types';

interface ReplyAutomationViewProps {
  language: AppLanguage;
  rules: ReplyRule[];
  onCreateRule: (input: {
    keyword: string;
    matchMode: ReplyMatchMode;
    publicReply: string;
    dmFollowUp: string;
    isActive: boolean;
  }) => Promise<void>;
  onToggleRule: (ruleId: string, nextActive: boolean) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
}

export function ReplyAutomationView({
  language,
  rules,
  onCreateRule,
  onToggleRule,
  onDeleteRule,
}: ReplyAutomationViewProps) {
  const t = getTranslations(language);
  const [keyword, setKeyword] = useState('');
  const [matchMode, setMatchMode] = useState<ReplyMatchMode>('contains');
  const [publicReply, setPublicReply] = useState('');
  const [dmFollowUp, setDmFollowUp] = useState('');
  const [saving, setSaving] = useState(false);

  const [sampleComment, setSampleComment] = useState<string>(t.replies.sampleCommentDefault);
  const [brandTone, setBrandTone] = useState<string>(t.replies.toneDefault);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    matchedKeyword: string | null;
    publicReply: string;
    dmFollowUp: string;
    source: 'rule' | 'auto';
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSampleComment(t.replies.sampleCommentDefault);
    setBrandTone(t.replies.toneDefault);
  }, [language, t.replies.sampleCommentDefault, t.replies.toneDefault]);

  const handleAddRule = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!keyword.trim() || !publicReply.trim()) {
      setError(t.replies.errRequired);
      return;
    }
    setSaving(true);
    try {
      await onCreateRule({
        keyword: keyword.trim().toUpperCase(),
        matchMode,
        publicReply: publicReply.trim(),
        dmFollowUp: dmFollowUp.trim(),
        isActive: true,
      });
      setKeyword('');
      setPublicReply('');
      setDmFollowUp('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save reply rule.');
    } finally {
      setSaving(false);
    }
  };

  const handleSimulateReply = async () => {
    setError(null);
    const normalized = sampleComment.trim().toLowerCase();
    if (!normalized) return;

    const matched = rules.find((r) => {
      if (!r.isActive) return false;
      const kw = r.keyword.trim().toLowerCase();
      return r.matchMode === 'exact' ? normalized === kw : normalized.includes(kw);
    });

    if (matched) {
      setTestResult({
        matchedKeyword: matched.keyword,
        publicReply: matched.publicReply,
        dmFollowUp: matched.dmFollowUp,
        source: 'rule',
      });
      return;
    }

    setTesting(true);
    try {
      const response = await authorizedFetch('/api/gemini/reply', {
        method: 'POST',
        body: JSON.stringify({
          viewerComment: sampleComment.trim(),
          brandTone,
          language,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate reply.');
      }
      setTestResult({
        matchedKeyword: null,
        publicReply: data.publicReply,
        dmFollowUp: data.dmFollowUp,
        source: 'auto',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to draft reply.');
    } finally {
      setTesting(false);
    }
  };

  const inputCls = 'w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 space-y-6">
        <div className="futuristic-panel rounded-xl p-4 sm:p-6">
          <h2 className="text-base font-semibold neon-text-gradient mb-4">
            {t.replies.newRuleTitle}
          </h2>

          {error && (
            <div className="mb-4 p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-sm text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleAddRule} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t.replies.keywordLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.KEYWORD_MAX}
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder={t.replies.keywordPlaceholder}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t.replies.matchModeLabel}
                </label>
                <select
                  value={matchMode}
                  onChange={(e) => setMatchMode(e.target.value as ReplyMatchMode)}
                  className={inputCls}
                >
                  <option value="contains">{t.replies.matchContains}</option>
                  <option value="exact">{t.replies.matchExact}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {t.replies.publicReplyLabel}
              </label>
              <input
                type="text"
                required
                maxLength={LIMITS.PUBLIC_REPLY_MAX}
                value={publicReply}
                onChange={(e) => setPublicReply(e.target.value)}
                placeholder={t.replies.publicReplyPlaceholder}
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {t.replies.dmFollowUpLabel}
              </label>
              <textarea
                rows={2}
                maxLength={LIMITS.DM_FOLLOWUP_MAX}
                value={dmFollowUp}
                onChange={(e) => setDmFollowUp(e.target.value)}
                placeholder={t.replies.dmFollowUpPlaceholder}
                className={inputCls}
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="neon-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4 text-cyan-300" />
                <span className="neon-text-gradient">
                  {saving ? t.replies.adding : t.replies.addRuleBtn}
                </span>
              </button>
            </div>
          </form>
        </div>

        <div className="futuristic-panel rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-cyan-500/20 flex items-center justify-between">
            <h3 className="text-sm font-semibold neon-text-gradient">
              {t.replies.configuredTitle} ({rules.length})
            </h3>
          </div>

          {rules.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              {t.replies.noRules}
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {rules.map((rule) => (
                <div key={rule.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 hover:bg-slate-800/35 transition-colors">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                      <span className="font-mono font-semibold neon-text-gradient">{rule.keyword}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {rule.matchMode === 'exact' ? t.replies.matchExact : t.replies.matchContains}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={rule.isActive ? 'text-emerald-400 font-medium' : 'text-slate-500'}>
                        {rule.isActive ? t.common.automationStatuses.active : t.common.automationStatuses.paused}
                      </span>
                    </div>
                    <p className="text-sm text-slate-100">{rule.publicReply}</p>
                    {rule.dmFollowUp && (
                      <p className="text-xs text-slate-400">
                        {t.replies.dmPrefix} {rule.dmFollowUp}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleRule(rule.id, !rule.isActive)}
                      className="neon-btn px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <span className="neon-text-gradient">
                        {rule.isActive ? t.replies.pause : t.replies.activate}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRule(rule.id)}
                      aria-label={`Delete rule ${rule.keyword}`}
                      className="neon-btn-danger p-1.5 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 text-red-300" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="lg:col-span-5">
        <div className="futuristic-panel rounded-xl p-4 sm:p-6 space-y-4">
          <h3 className="text-base font-semibold neon-text-gradient">{t.replies.simTitle}</h3>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {t.replies.sampleCommentLabel}
            </label>
            <textarea
              rows={3}
              value={sampleComment}
              onChange={(e) => setSampleComment(e.target.value)}
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {t.replies.toneLabel}
            </label>
            <input
              type="text"
              value={brandTone}
              onChange={(e) => setBrandTone(e.target.value)}
              className={inputCls}
            />
          </div>

          <button
            type="button"
            onClick={handleSimulateReply}
            disabled={testing}
            className="neon-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
          >
            {testing ? (
              <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
            ) : (
              <Wand2 className="w-4 h-4 text-cyan-300" />
            )}
            <span className="neon-text-gradient">
              {testing ? t.replies.testing : t.replies.testBtn}
            </span>
          </button>

          {testResult && (
            <div className="pt-4 border-t border-cyan-500/20 space-y-3">
              <p className="text-xs font-semibold neon-text-gradient">
                {testResult.source === 'rule' && testResult.matchedKeyword
                  ? t.replies.matchedRule(testResult.matchedKeyword)
                  : t.replies.aiFallback}
              </p>
              <div className="neon-frame p-3 rounded-lg">
                <p className="text-xs font-medium text-slate-400 mb-1">
                  {t.replies.publicReplyHeading}
                </p>
                <p className="text-sm text-slate-100">{testResult.publicReply}</p>
              </div>
              {testResult.dmFollowUp && (
                <div className="neon-frame p-3 rounded-lg">
                  <p className="text-xs font-medium text-slate-400 mb-1">
                    {t.replies.dmHeading}
                  </p>
                  <p className="text-sm text-slate-100">{testResult.dmFollowUp}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
