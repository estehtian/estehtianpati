import { Download } from 'lucide-react';
import { getTranslations } from '../i18n';
import type {
  AppLanguage,
  AutomationRun,
  AutomationWorkflow,
  ReplyRule,
  TikTokPost,
} from '../types';

interface MonitoringViewProps {
  language: AppLanguage;
  automations: AutomationWorkflow[];
  posts: TikTokPost[];
  replyRules: ReplyRule[];
  runs: AutomationRun[];
}

export function MonitoringView({
  language,
  automations,
  posts,
  replyRules,
  runs,
}: MonitoringViewProps) {
  const t = getTranslations(language);

  const succeededRuns = runs.filter((r) => r.outcome === 'succeeded').length;
  const failedRuns = runs.filter((r) => r.outcome === 'failed').length;
  const activeReplyRules = replyRules.filter((r) => r.isActive).length;

  const statusBuckets = [
    {
      label: t.common.postStatuses.draft,
      count: posts.filter((p) => p.status === 'draft').length,
      barColor: 'bg-gradient-to-r from-sky-500 to-cyan-400',
    },
    {
      label: t.common.postStatuses.scheduled,
      count: posts.filter((p) => p.status === 'scheduled').length,
      barColor: 'bg-gradient-to-r from-cyan-400 to-sky-300',
    },
    {
      label: t.common.postStatuses.published,
      count: posts.filter((p) => p.status === 'published').length,
      barColor: 'bg-gradient-to-r from-emerald-400 to-cyan-400',
    },
    {
      label: t.common.postStatuses.archived,
      count: posts.filter((p) => p.status === 'archived').length,
      barColor: 'bg-gradient-to-r from-slate-500 to-cyan-500/70',
    },
  ];

  const maxBucket = Math.max(...statusBuckets.map((b) => b.count), 1);
  const maxAutoRuns = Math.max(...automations.map((a) => a.runCount), 1);

  const actionMix = [
    { label: t.runs.actionGenerate, count: runs.filter((r) => r.actionType === 'ai_generate').length },
    { label: t.runs.actionTikTok, count: runs.filter((r) => r.actionType === 'tiktok_dispatch').length },
    { label: t.runs.actionWebhook, count: runs.filter((r) => r.actionType === 'webhook_dispatch').length },
    { label: t.runs.actionReply, count: runs.filter((r) => r.actionType === 'reply_draft').length },
  ];

  const handleExportCsv = () => {
    const header = ['Pipeline', 'Niche', 'Status', 'RunCount', 'TargetDurationSec'];
    const rows = automations.map((a) => [
      `"${a.name.replace(/"/g, '""')}"`,
      `"${a.niche.replace(/"/g, '""')}"`,
      a.status,
      String(a.runCount),
      String(a.targetDurationSec),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `autotiktok-performance-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Export Toolbar */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={handleExportCsv}
          className="neon-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-cyan-300" />
          <span className="neon-text-gradient">{t.monitoring.exportCsvBtn}</span>
        </button>
      </div>

      {/* 4-column Real Operational Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="futuristic-panel rounded-xl p-5">
          <p className="text-xs font-medium text-slate-300">{t.monitoring.totalRuns}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums neon-text-gradient mt-1">
            {runs.length}
          </p>
        </div>
        <div className="futuristic-panel rounded-xl p-5">
          <p className="text-xs font-medium text-slate-300">{t.monitoring.succeededRuns}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums neon-text-gradient mt-1">
            {succeededRuns}
          </p>
        </div>
        <div className="futuristic-panel rounded-xl p-5">
          <p className="text-xs font-medium text-slate-300">{t.monitoring.failedRuns}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums neon-text-gradient mt-1">
            {failedRuns}
          </p>
        </div>
        <div className="futuristic-panel rounded-xl p-5">
          <p className="text-xs font-medium text-slate-300">{t.monitoring.replyRulesActive}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums neon-text-gradient mt-1">
            {activeReplyRules}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Content Queue Funnel */}
        <div className="lg:col-span-6 futuristic-panel rounded-xl p-6 space-y-5">
          <h2 className="text-base font-semibold neon-text-gradient">{t.monitoring.funnelTitle}</h2>

          <div className="space-y-4">
            {statusBuckets.map((bucket) => {
              const pct = Math.round((bucket.count / maxBucket) * 100);
              return (
                <div key={bucket.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">{bucket.label}</span>
                    <span className="font-mono tabular-nums neon-text-gradient">{bucket.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-900 border border-cyan-500/25 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${bucket.barColor}`}
                      style={{ width: `${bucket.count === 0 ? 0 : Math.max(pct, 6)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-cyan-500/20 space-y-2">
            <p className="text-xs font-semibold neon-text-gradient">{t.monitoring.actionMixTitle}</p>
            <div className="grid grid-cols-2 gap-3">
              {actionMix.map((item) => (
                <div
                  key={item.label}
                  className="neon-frame p-3 rounded-lg flex items-center justify-between gap-2"
                >
                  <span className="text-xs text-slate-300 truncate">{item.label}</span>
                  <span className="text-xs font-mono tabular-nums neon-text-gradient font-semibold">
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Pipeline Throughput Breakdown */}
        <div className="lg:col-span-6 futuristic-panel rounded-xl p-6 space-y-5">
          <h2 className="text-base font-semibold neon-text-gradient">{t.monitoring.throughputTitle}</h2>

          {automations.length === 0 ? (
            <p className="text-xs text-slate-400">{t.monitoring.noPipelines}</p>
          ) : (
            <div className="space-y-4">
              {automations.map((auto) => {
                const pct = Math.round((auto.runCount / maxAutoRuns) * 100);
                const lastRunStr =
                  auto.lastRunAt && typeof auto.lastRunAt.toDate === 'function'
                    ? auto.lastRunAt.toDate().toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US')
                    : t.monitoring.neverRun;
                return (
                  <div key={auto.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-100 truncate">{auto.name}</span>
                      <span className="font-mono tabular-nums neon-text-gradient shrink-0">
                        {auto.runCount} {t.monitoring.runsWord}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-900 border border-cyan-500/25 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400"
                        style={{ width: `${auto.runCount === 0 ? 0 : Math.max(pct, 6)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {auto.niche} · {t.monitoring.lastRunLabel}: {lastRunStr}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
