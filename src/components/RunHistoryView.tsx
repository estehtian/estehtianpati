import { useMemo, useState } from 'react';
import { getTranslations } from '../i18n';
import type { AppLanguage, AutomationRun, RunActionType } from '../types';

interface RunHistoryViewProps {
  language: AppLanguage;
  runs: AutomationRun[];
}

export function RunHistoryView({ language, runs }: RunHistoryViewProps) {
  const t = getTranslations(language);
  const [filterAction, setFilterAction] = useState<'all' | RunActionType>('all');

  const filteredRuns = useMemo(
    () => (filterAction === 'all' ? runs : runs.filter((r) => r.actionType === filterAction)),
    [runs, filterAction],
  );

  const formatTimestamp = (run: AutomationRun) => {
    if (!run.createdAt || typeof run.createdAt.toDate !== 'function') {
      return t.runs.justNow;
    }
    return run.createdAt.toDate().toLocaleString(language === 'id' ? 'id-ID' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatActionLabel = (action: RunActionType) => {
    if (action === 'ai_generate') return t.runs.actionGenerate;
    if (action === 'tiktok_dispatch') return t.runs.actionTikTok;
    if (action === 'webhook_dispatch') return t.runs.actionWebhook;
    return t.runs.actionReply;
  };

  const tabs: { id: 'all' | RunActionType; label: string }[] = [
    { id: 'all', label: t.runs.filterAll },
    { id: 'ai_generate', label: t.runs.actionGenerate },
    { id: 'tiktok_dispatch', label: t.runs.actionTikTok },
    { id: 'webhook_dispatch', label: t.runs.actionWebhook },
    { id: 'reply_draft', label: t.runs.actionReply },
  ];

  return (
    <div className="space-y-4">
      <div className="neon-frame flex items-center gap-1.5 p-1.5 rounded-xl w-full sm:w-fit max-w-full overflow-x-auto scroll-x-touch">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterAction(tab.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
              filterAction === tab.id ? 'neon-btn-primary' : 'neon-btn-muted'
            }`}
          >
            <span className="neon-text-gradient">{tab.label}</span>
          </button>
        ))}
      </div>

      <div className="futuristic-panel rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-cyan-500/20 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold neon-text-gradient">{t.runs.title}</h2>
          <span className="text-xs font-mono tabular-nums neon-text-gradient">
            {filteredRuns.length} {t.runs.runsCount}
          </span>
        </div>

        {filteredRuns.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">{t.runs.empty}</div>
        ) : (
          <div className="overflow-x-auto scroll-x-touch">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-cyan-500/20 bg-slate-900/70 text-xs font-medium text-slate-300">
                  <th className="py-3 px-6">{t.runs.colTime}</th>
                  <th className="py-3 px-4">{t.runs.colPipeline}</th>
                  <th className="py-3 px-4">{t.runs.colAction}</th>
                  <th className="py-3 px-4">{t.runs.colOutcome}</th>
                  <th className="py-3 px-6">{t.runs.colSummary}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm">
                {filteredRuns.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-6 text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatTimestamp(run)}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-100 whitespace-nowrap">
                      {run.automationName}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">
                      {formatActionLabel(run.actionType)}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          run.outcome === 'succeeded' ? 'text-emerald-400' : 'text-red-400'
                        }
                      >
                        {run.outcome === 'succeeded' ? t.runs.succeeded : t.runs.failed}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-xs text-slate-300 max-w-md truncate">
                      {run.summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
