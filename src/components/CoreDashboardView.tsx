import { motion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  Calendar,
  Cpu,
  Plus,
  Send,
  Sparkles,
  Workflow,
} from 'lucide-react';
import { getTranslations } from '../i18n';
import type {
  AppLanguage,
  AutomationRun,
  AutomationWorkflow,
  ReplyRule,
  TikTokPost,
} from '../types';

export type PlatformSection =
  | 'core-dashboard'
  | 'core-projects'
  | 'core-saas'
  | 'core-system'
  | 'core-logs'
  | 'ai-studio'
  | 'video-studio'
  | 'auto-pipelines'
  | 'auto-queue'
  | 'auto-calendar'
  | 'auto-replies'
  | 'auto-tiktok'
  | 'auto-monitoring';

interface CoreDashboardViewProps {
  language: AppLanguage;
  handle: string;
  automations: AutomationWorkflow[];
  posts: TikTokPost[];
  replyRules: ReplyRule[];
  runs: AutomationRun[];
  seeding: boolean;
  onNavigate: (section: PlatformSection) => void;
  onNewPipeline: () => void;
  onInspectPost: (post: TikTokPost) => void;
  onLoadStarterPack: () => Promise<void>;
}

export function CoreDashboardView({
  language,
  automations,
  posts,
  runs,
  seeding,
  onNavigate,
  onNewPipeline,
  onInspectPost,
  onLoadStarterPack,
}: CoreDashboardViewProps) {
  const t = getTranslations(language);

  const activePipelines = automations.filter((a) => a.status === 'active').length;
  const scheduledPosts = posts
    .filter((p) => p.status === 'scheduled')
    .sort((a, b) => (a.scheduledFor || '').localeCompare(b.scheduledFor || ''));
  const succeededRuns = runs.filter((r) => r.outcome === 'succeeded').length;
  const successRate = runs.length > 0 ? Math.round((succeededRuns / runs.length) * 100) : 100;

  const kpis = [
    { label: t.coreDashboard.kpiPipelines, value: `${activePipelines}/${automations.length}` },
    { label: t.coreDashboard.kpiQueue, value: String(posts.length) },
    { label: t.coreDashboard.kpiScheduled, value: String(scheduledPosts.length) },
    {
      label: t.coreDashboard.kpiSuccessRate,
      value: runs.length > 0 ? `${successRate}%` : '—',
    },
  ];

  const modules: {
    id: PlatformSection;
    title: string;
    icon: typeof Cpu;
  }[] = [
    {
      id: 'core-system',
      title: t.groups.core,
      icon: Cpu,
    },
    {
      id: 'ai-studio',
      title: t.groups.aiStudio,
      icon: Sparkles,
    },
    {
      id: 'auto-tiktok',
      title: t.groups.automation,
      icon: Send,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Futuristic Neon Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="futuristic-panel-neon rounded-2xl p-4 sm:p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6"
      >
        <div className="space-y-1.5 max-w-4xl">
          <p className="text-sm font-mono font-extrabold tracking-wider animated-rainbow-text">
            OK Estehtian PATI
          </p>
          <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight neon-text-gradient [text-wrap:balance]">
            {t.coreDashboard.heroTitle}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('ai-studio')}
            className="neon-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-cyan-300" />
            <span className="neon-text-gradient">{t.coreDashboard.launchAiBtn}</span>
          </button>
          <button
            type="button"
            onClick={onNewPipeline}
            className="neon-btn inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-cyan-300" />
            <span className="neon-text-gradient">{t.coreDashboard.newPipelineBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('video-studio')}
            className="neon-btn inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="neon-text-gradient">{language === 'id' ? 'Produksi Video' : 'Video Studio'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('auto-queue')}
            className="neon-btn inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="neon-text-gradient">{t.coreDashboard.openQueueBtn}</span>
          </button>
        </div>
      </motion.section>

      {automations.length === 0 && (
        <div className="futuristic-panel rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Workflow className="w-5 h-5 text-cyan-300 shrink-0" />
            <p className="text-sm font-semibold neon-text-gradient">{t.coreDashboard.emptyStarterBanner}</p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={onLoadStarterPack}
            className="neon-btn-primary px-4 py-2 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="neon-text-gradient">
              {seeding ? t.coreDashboard.loadingStarterPack : t.coreDashboard.loadStarterPack}
            </span>
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map((stat, idx) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
            className="futuristic-panel rounded-xl p-3.5 sm:p-5"
          >
            <p className="text-xs font-medium text-slate-300">{stat.label}</p>
            <p className="text-xl sm:text-2xl font-semibold font-mono tabular-nums mt-1.5 neon-text-gradient">
              {stat.value}
            </p>
          </motion.div>
        ))}
      </div>

      {/* 3 Main AUTOTIKTOK Pillars */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold neon-text-gradient">{t.coreDashboard.pillarTitle}</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {modules.map((mod, idx) => {
            const Icon = mod.icon;
            return (
              <motion.div
                key={mod.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                whileHover={{ y: -3 }}
                className="futuristic-panel rounded-xl p-5 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0 py-0.5">
                  <Icon className="w-5 h-5 text-cyan-300 shrink-0" />
                  <span className="text-xs font-mono font-extrabold animated-rainbow-text py-0.5">
                    {mod.title}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(mod.id)}
                  className="neon-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="neon-text-gradient">{t.coreDashboard.openModule}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-cyan-300" />
                </button>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Operational Feeds */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 futuristic-panel rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-cyan-500/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-cyan-300" />
              <h3 className="text-sm font-semibold neon-text-gradient">{t.coreDashboard.upcomingTitle}</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('auto-calendar')}
              className="neon-btn px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
            >
              <span className="neon-text-gradient">{t.coreDashboard.viewCalendar}</span>
            </button>
          </div>
          {scheduledPosts.length === 0 ? (
            <div className="p-6 text-xs text-slate-400">{t.coreDashboard.noUpcoming}</div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {scheduledPosts.slice(0, 4).map((post) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => onInspectPost(post)}
                  className="w-full text-left px-5 py-3.5 hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3 text-xs text-slate-400 mb-1">
                    <span className="font-mono tabular-nums neon-text-gradient">
                      {post.scheduledFor ? post.scheduledFor.replace('T', ' ') : '—'}
                    </span>
                    <span className="font-mono tabular-nums text-cyan-300">{post.durationSec}s</span>
                  </div>
                  <p className="text-sm font-medium text-slate-100 truncate">{post.title}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 futuristic-panel rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-cyan-500/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-semibold neon-text-gradient">{t.coreDashboard.recentLogsTitle}</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('core-logs')}
              className="neon-btn px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
            >
              <span className="neon-text-gradient">{t.coreDashboard.viewAllLogs}</span>
            </button>
          </div>
          {runs.length === 0 ? (
            <div className="p-6 text-xs text-slate-400">{t.coreDashboard.noLogs}</div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {runs.slice(0, 4).map((run) => (
                <div key={run.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">{run.automationName}</p>
                    <p className="text-xs text-slate-400 truncate mt-0.5">{run.summary}</p>
                  </div>
                  <span
                    className={`text-xs font-mono shrink-0 ${
                      run.outcome === 'succeeded' ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {run.outcome === 'succeeded' ? t.runs.succeeded : t.runs.failed}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
