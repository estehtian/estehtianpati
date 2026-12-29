import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Download,
  Loader2,
  RefreshCw,
  Server,
  Sparkles,
} from 'lucide-react';
import { getTranslations } from '../i18n';
import { authorizedFetch } from '../services/apiClient';
import type {
  AiModelRouteId,
  AnalyticsInsightsResult,
  AppLanguage,
  AutomationRun,
  AutomationWorkflow,
  ReplyRule,
  TikTokPost,
} from '../types';

interface MonitoringSummary {
  uptimeSec: number;
  scheduler: {
    activeJobs: number;
    failedJobs: number;
    totalTicks: number;
    lastTickAt: number;
    recentFailures: { id: string; jobName: string; detail: string; attempt: number; ranAt: number }[];
  };
  aiEngine: {
    totalCalls: number;
    succeededCalls: number;
    failedCalls: number;
    fallbackCount: number;
    avgLatencyMs: number;
    lastProviderUsed: string;
    providersConfigured: number;
    callsByModel: Record<string, number>;
  };
  tiktokVault: {
    connected: boolean;
    expiresAt: number | null;
  };
}

interface MonitoringViewProps {
  language: AppLanguage;
  automations: AutomationWorkflow[];
  posts: TikTokPost[];
  replyRules: ReplyRule[];
  runs: AutomationRun[];
  preferredModel?: AiModelRouteId;
  onAiCall?: () => Promise<void>;
}

export function MonitoringView({
  language,
  automations,
  posts,
  replyRules,
  runs,
  preferredModel = 'auto',
  onAiCall,
}: MonitoringViewProps) {
  const t = getTranslations(language);
  const isId = language === 'id';
  const [tab, setTab] = useState<'monitoring' | 'analytics'>('monitoring');
  const [summary, setSummary] = useState<MonitoringSummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showFailuresOnly, setShowFailuresOnly] = useState(false);

  // AI Analytics Insights state
  const [insights, setInsights] = useState<AnalyticsInsightsResult | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const loadSummary = async () => {
    setRefreshing(true);
    try {
      const res = await authorizedFetch('/api/monitoring/summary');
      if (res.ok) {
        setSummary((await res.json()) as MonitoringSummary);
      }
    } catch {
      // Non-blocking
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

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
    { label: isId ? 'Video Render' : 'Video Render', count: runs.filter((r) => r.actionType === 'video_render').length },
    { label: isId ? 'Scheduler Run' : 'Scheduler Run', count: runs.filter((r) => r.actionType === 'scheduler_run').length },
    { label: isId ? 'Social Relay' : 'Social Relay', count: runs.filter((r) => r.actionType === 'social_dispatch').length },
    { label: isId ? 'Audit Viral AI' : 'Viral AI Audit', count: runs.filter((r) => r.actionType === 'intelligence_scan').length },
  ];

  const scoredPosts = useMemo(
    () => posts.filter((p) => typeof p.viralScore === 'number'),
    [posts],
  );
  const avgViralScore = scoredPosts.length
    ? Math.round(scoredPosts.reduce((acc, p) => acc + (p.viralScore || 0), 0) / scoredPosts.length)
    : 0;

  const durationBuckets = [
    { label: '< 25s', count: posts.filter((p) => p.durationSec < 25).length },
    { label: '25–45s', count: posts.filter((p) => p.durationSec >= 25 && p.durationSec <= 45).length },
    { label: '46–90s', count: posts.filter((p) => p.durationSec > 45 && p.durationSec <= 90).length },
    { label: '> 90s', count: posts.filter((p) => p.durationSec > 90).length },
  ];

  const handleGenerateInsights = async () => {
    setInsightsError(null);
    setInsightsLoading(true);
    try {
      const res = await authorizedFetch('/api/analytics/insights', {
        method: 'POST',
        body: JSON.stringify({
          language,
          preferredModel,
          metricsSummary: {
            totalPipelines: automations.length,
            activePipelines: automations.filter((a) => a.status === 'active').length,
            totalPosts: posts.length,
            drafts: posts.filter((p) => p.status === 'draft').length,
            scheduled: posts.filter((p) => p.status === 'scheduled').length,
            published: posts.filter((p) => p.status === 'published').length,
            avgViralScore,
            scoredPosts: scoredPosts.length,
            totalRuns: runs.length,
            succeededRuns,
            failedRuns,
            activeReplyRules,
          },
        }),
      });
      const data = (await res.json()) as AnalyticsInsightsResult & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to generate AI insights.');
      setInsights(data);
      await onAiCall?.();
    } catch (err) {
      setInsightsError(err instanceof Error ? err.message : 'Unable to generate insights.');
    } finally {
      setInsightsLoading(false);
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      totals: { pipelines: automations.length, posts: posts.length, runs: runs.length, avgViralScore },
      serverSummary: summary,
      recentRuns: runs.slice(0, 50),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estehtian-monitoring-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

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
      {/* Tabs & Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="neon-frame flex items-center gap-2 p-1.5 rounded-xl">
          <button
            type="button"
            onClick={() => setTab('monitoring')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === 'monitoring' ? 'neon-btn-primary' : 'neon-btn-muted'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-cyan-300" />
            <span>{isId ? 'Publishing Monitoring' : 'Publishing Monitoring'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('analytics')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === 'analytics' ? 'neon-btn-primary' : 'neon-btn-muted'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-cyan-300" />
            <span>{isId ? 'Analytics Intelligence' : 'Analytics Intelligence'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadSummary}
            disabled={refreshing}
            className="neon-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-300 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{isId ? 'Segarkan' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="neon-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-300" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="neon-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-300" />
            <span className="neon-text-gradient">{t.monitoring.exportCsvBtn}</span>
          </button>
        </div>
      </div>

      {/* Live Server Health Strip */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="neon-frame rounded-xl p-3.5">
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5"><Server className="w-3.5 h-3.5 text-cyan-300" />Uptime / Ticks</p>
            <p className="text-lg font-mono font-semibold text-emerald-300 mt-0.5">{summary.uptimeSec}s · #{summary.scheduler.totalTicks}</p>
          </div>
          <div className="neon-frame rounded-xl p-3.5">
            <p className="text-[11px] text-slate-400">AI Avg Latency</p>
            <p className="text-lg font-mono font-semibold text-cyan-300 mt-0.5">{summary.aiEngine.avgLatencyMs}ms</p>
          </div>
          <div className="neon-frame rounded-xl p-3.5">
            <p className="text-[11px] text-slate-400">AI Fallbacks / Providers</p>
            <p className="text-lg font-mono font-semibold text-slate-100 mt-0.5">{summary.aiEngine.fallbackCount} / {summary.aiEngine.providersConfigured}</p>
          </div>
          <div className="neon-frame rounded-xl p-3.5">
            <p className="text-[11px] text-slate-400">TikTok Vault</p>
            <p className={`text-lg font-mono font-semibold mt-0.5 ${summary.tiktokVault.connected ? 'text-emerald-300' : 'text-amber-300'}`}>
              {summary.tiktokVault.connected ? 'Connected' : 'Standby'}
            </p>
          </div>
        </div>
      )}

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
        <div className="lg:col-span-6 futuristic-panel rounded-xl p-4 sm:p-6 space-y-5">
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
        <div className="lg:col-span-6 futuristic-panel rounded-xl p-4 sm:p-6 space-y-5">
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

      {/* Failures & Dead-Letter Log Panel (Monitoring Tab) */}
      {tab === 'monitoring' && (
        <div className="futuristic-panel rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold neon-text-gradient">
              {isId ? 'Monitor Kegagalan & Log Eksekusi' : 'Failure & Execution Log Monitor'}
            </h3>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showFailuresOnly}
                onChange={(e) => setShowFailuresOnly(e.target.checked)}
                className="w-3.5 h-3.5 accent-rose-400"
              />
              <span>{isId ? 'Hanya gagal' : 'Failures only'}</span>
            </label>
          </div>
          <div className="space-y-2 max-h-[260px] overflow-y-auto">
            {runs.filter((r) => (!showFailuresOnly || r.outcome === 'failed')).slice(0, 20).map((run) => (
              <div key={run.id} className="neon-frame rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-medium text-slate-100">{run.automationName}</span>
                  <span className="text-slate-400 ml-2 font-mono">{run.actionType}</span>
                  <p className="text-[11px] text-slate-400 truncate">{run.summary}</p>
                </div>
                <span className={`font-mono uppercase text-[10px] ${run.outcome === 'succeeded' ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {run.outcome}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Analytics Intelligence Panel */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="futuristic-panel rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold neon-text-gradient">
                {isId ? 'Rata-rata Viral Score & Distribusi Durasi' : 'Average Viral Score & Duration Mix'}
              </h3>
              <div className="flex items-center gap-4">
                <div className="neon-frame rounded-xl px-5 py-3 text-center shrink-0">
                  <p className="text-[10px] uppercase text-slate-400">Avg Score</p>
                  <p className="text-2xl font-bold font-mono neon-text-gradient">{avgViralScore}</p>
                </div>
                <div className="flex-1 grid grid-cols-2 gap-2 text-xs font-mono">
                  {durationBuckets.map((b) => (
                    <div key={b.label} className="neon-frame rounded-lg px-2.5 py-1.5 flex justify-between">
                      <span className="text-slate-400">{b.label}</span>
                      <span className="text-cyan-300">{b.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="futuristic-panel rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold neon-text-gradient">
                {isId ? 'Distribusi Model AI Engine' : 'AI Engine Model Distribution'}
              </h3>
              <div className="space-y-2 text-xs font-mono">
                {Object.entries(summary?.aiEngine.callsByModel || { 'gemini-4-hydrogen': 0 }).map(([model, cnt]) => (
                  <div key={model} className="neon-frame rounded-lg px-3 py-1.5 flex justify-between">
                    <span className="text-slate-300 truncate">{model}</span>
                    <span className="text-cyan-300">{cnt}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="futuristic-panel rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold neon-text-gradient">
                  {isId ? 'Rekomendasi Strategi Pertumbuhan AI' : 'AI Growth Strategy Insights'}
                </h3>
                <p className="text-xs text-slate-400">
                  {isId ? 'Berdasarkan data nyata pipeline, naskah, dan skor viral workspace Anda.' : 'Grounded strictly in your live workspace metrics.'}
                </p>
              </div>
              <button
                type="button"
                disabled={insightsLoading}
                onClick={handleGenerateInsights}
                className="neon-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
              >
                {insightsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" /> : <Sparkles className="w-3.5 h-3.5 text-cyan-300" />}
                <span>{isId ? 'Analisis Strategi AI' : 'Generate AI Insights'}</span>
              </button>
            </div>

            {insightsError && <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-xs text-red-200">{insightsError}</div>}

            {insights && (
              <div className="space-y-4">
                <div className="neon-frame rounded-xl p-4 space-y-1">
                  <p className="text-sm text-slate-100 leading-relaxed">{insights.executiveSummary}</p>
                  {insights.providerUsed && (
                    <p className="text-[10px] font-mono text-cyan-300">{insights.providerUsed} · {insights.latencyMs ?? 0}ms</p>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="neon-frame rounded-xl p-3.5 space-y-1.5">
                    <p className="text-xs font-semibold text-emerald-300">{isId ? 'Peluang Utama' : 'Top Opportunities'}</p>
                    <ul className="space-y-1 text-xs text-slate-200">{insights.topOpportunities.map((x, i) => <li key={i}>• {x}</li>)}</ul>
                  </div>
                  <div className="neon-frame rounded-xl p-3.5 space-y-1.5">
                    <p className="text-xs font-semibold text-cyan-300">{isId ? 'Jam Posting Terbaik' : 'Best Posting Windows'}</p>
                    <ul className="space-y-1 text-xs text-slate-200 font-mono">{insights.bestPostingWindows.map((x, i) => <li key={i}>• {x}</li>)}</ul>
                  </div>
                  <div className="neon-frame rounded-xl p-3.5 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-200">{isId ? 'Format Disarankan' : 'Recommended Formats'}</p>
                    <ul className="space-y-1 text-xs text-slate-300">{insights.recommendedFormats.map((x, i) => <li key={i}>• {x}</li>)}</ul>
                  </div>
                  <div className="neon-frame rounded-xl p-3.5 space-y-1.5">
                    <p className="text-xs font-semibold text-amber-300">{isId ? 'Peringatan Risiko' : 'Risk Alerts'}</p>
                    <ul className="space-y-1 text-xs text-slate-200">{insights.riskAlerts.map((x, i) => <li key={i}>• {x}</li>)}</ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
