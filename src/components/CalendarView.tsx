import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Server,
  Trash2,
} from 'lucide-react';
import { getTranslations } from '../i18n';
import { authorizedFetch } from '../services/apiClient';
import type {
  AppLanguage,
  PostStatus,
  ScheduledJob,
  SchedulerJobStatus,
  SocialPlatform,
  TikTokPost,
} from '../types';

interface SchedulerHeartbeat {
  running: boolean;
  tickCount: number;
  lastTickAt: number;
  uptimeSec: number;
}

interface ServerLogItem {
  id: string;
  jobId: string;
  jobName: string;
  outcome: 'succeeded' | 'failed';
  detail: string;
  attempt: number;
  ranAt: number;
}

interface CalendarViewProps {
  language: AppLanguage;
  posts: TikTokPost[];
  onInspectPost: (post: TikTokPost) => void;
  onStatusChange: (postId: string, nextStatus: PostStatus, scheduledFor?: string) => Promise<void>;
  onOpenGenerator: () => void;
  scheduledJobs?: ScheduledJob[];
  activeProjectId?: string;
  defaultTimezone?: string;
  onCreateScheduledJob?: (input: {
    projectId?: string;
    postId?: string;
    name: string;
    platform: SocialPlatform;
    cadenceExpr: string;
    intervalMinutes: number;
    timezone: string;
    webhookUrl?: string;
    maxRetries: number;
    status: SchedulerJobStatus;
    nextRunAtIso?: string;
  }) => Promise<string>;
  onUpdateScheduledJobState?: (
    jobId: string,
    updates: { status: SchedulerJobStatus; retryCount: number; lastOutcome?: string; nextRunAtIso?: string },
  ) => Promise<void>;
  onDeleteScheduledJob?: (jobId: string) => Promise<void>;
  onLogSchedulerRun?: (summary: string, outcome: 'succeeded' | 'failed') => Promise<void>;
}

export function CalendarView({
  language,
  posts,
  onInspectPost,
  onStatusChange,
  onOpenGenerator,
  scheduledJobs = [],
  activeProjectId,
  defaultTimezone = 'Asia/Jakarta',
  onCreateScheduledJob,
  onUpdateScheduledJobState,
  onDeleteScheduledJob,
  onLogSchedulerRun,
}: CalendarViewProps) {
  const t = getTranslations(language);
  const isId = language === 'id';
  const scheduledPosts = posts
    .filter((p) => p.status === 'scheduled' || p.status === 'published')
    .sort((a, b) => (a.scheduledFor || '').localeCompare(b.scheduledFor || ''));

  const unscheduledDrafts = posts.filter((p) => p.status === 'draft');

  // Server-side scheduler state
  const [heartbeat, setHeartbeat] = useState<SchedulerHeartbeat | null>(null);
  const [serverLogs, setServerLogs] = useState<ServerLogItem[]>([]);
  const [syncingAll, setSyncingAll] = useState(false);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [jobName, setJobName] = useState('');
  const [jobPlatform, setJobPlatform] = useState<SocialPlatform>('tiktok');
  const [jobIntervalMin, setJobIntervalMin] = useState(60);
  const [jobCadence, setJobCadence] = useState('Setiap 60 menit');
  const [jobWebhook, setJobWebhook] = useState('');
  const [jobMaxRetries, setJobMaxRetries] = useState(3);
  const [creatingJob, setCreatingJob] = useState(false);
  const [schedError, setSchedError] = useState<string | null>(null);
  const [schedNotice, setSchedNotice] = useState<string | null>(null);

  const loadServerScheduler = useCallback(async () => {
    try {
      const res = await authorizedFetch('/api/scheduler/jobs');
      if (!res.ok) return;
      const data = await res.json();
      if (data.heartbeat) setHeartbeat(data.heartbeat as SchedulerHeartbeat);
      if (Array.isArray(data.logs)) setServerLogs(data.logs as ServerLogItem[]);
    } catch {
      // Non-blocking heartbeat poll
    }
  }, []);

  useEffect(() => {
    if (!onCreateScheduledJob) return;
    loadServerScheduler();
    const timer = setInterval(loadServerScheduler, 20_000);
    return () => clearInterval(timer);
  }, [loadServerScheduler, onCreateScheduledJob]);

  const inputCls = 'w-full px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  const registerJobOnServer = async (job: {
    id: string;
    name: string;
    platform: SocialPlatform;
    cadenceExpr: string;
    intervalMinutes: number;
    timezone: string;
    webhookUrl?: string;
    maxRetries: number;
  }) => {
    const res = await authorizedFetch('/api/scheduler/jobs', {
      method: 'POST',
      body: JSON.stringify(job),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to sync job with server scheduler.');
    return data.job;
  };

  const handleCreateJob = async (e: FormEvent) => {
    e.preventDefault();
    if (!onCreateScheduledJob) return;
    setSchedError(null);
    setSchedNotice(null);
    if (jobName.trim().length < 2) {
      setSchedError(isId ? 'Nama job minimal 2 karakter.' : 'Job name must be at least 2 characters.');
      return;
    }
    if (jobWebhook.trim() && !jobWebhook.trim().startsWith('https://')) {
      setSchedError(isId ? 'Webhook wajib diawali https://' : 'Webhook must start with https://');
      return;
    }
    setCreatingJob(true);
    try {
      const nextIso = new Date(Date.now() + jobIntervalMin * 60_000).toISOString();
      const jobId = await onCreateScheduledJob({
        projectId: activeProjectId,
        name: jobName.trim(),
        platform: jobPlatform,
        cadenceExpr: jobCadence.trim() || `Every ${jobIntervalMin}m`,
        intervalMinutes: jobIntervalMin,
        timezone: defaultTimezone,
        webhookUrl: jobWebhook.trim() || undefined,
        maxRetries: jobMaxRetries,
        status: 'active',
        nextRunAtIso: nextIso,
      });
      await registerJobOnServer({
        id: jobId,
        name: jobName.trim(),
        platform: jobPlatform,
        cadenceExpr: jobCadence.trim() || `Every ${jobIntervalMin}m`,
        intervalMinutes: jobIntervalMin,
        timezone: defaultTimezone,
        webhookUrl: jobWebhook.trim() || undefined,
        maxRetries: jobMaxRetries,
      });
      setJobName('');
      setJobWebhook('');
      setSchedNotice(isId ? 'Job terdaftar di Server Scheduler & Firestore.' : 'Job registered in Server Scheduler & Firestore.');
      await loadServerScheduler();
    } catch (err) {
      setSchedError(err instanceof Error ? err.message : 'Unable to create scheduler job.');
    } finally {
      setCreatingJob(false);
    }
  };

  const handleSyncAll = async () => {
    setSchedError(null);
    setSchedNotice(null);
    setSyncingAll(true);
    try {
      const active = scheduledJobs.filter((j) => j.status === 'active');
      for (const job of active) {
        await registerJobOnServer({
          id: job.id,
          name: job.name,
          platform: job.platform,
          cadenceExpr: job.cadenceExpr,
          intervalMinutes: job.intervalMinutes,
          timezone: job.timezone,
          webhookUrl: job.webhookUrl,
          maxRetries: job.maxRetries,
        });
      }
      await loadServerScheduler();
      setSchedNotice(isId ? `${active.length} job aktif disinkronkan ke server.` : `${active.length} active jobs synced to server.`);
    } catch (err) {
      setSchedError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncingAll(false);
    }
  };

  const handleRunNow = async (job: ScheduledJob) => {
    setSchedError(null);
    setSchedNotice(null);
    setBusyJobId(job.id);
    try {
      // Ensure registered on server after potential restart
      await registerJobOnServer({
        id: job.id,
        name: job.name,
        platform: job.platform,
        cadenceExpr: job.cadenceExpr,
        intervalMinutes: job.intervalMinutes,
        timezone: job.timezone,
        webhookUrl: job.webhookUrl,
        maxRetries: job.maxRetries,
      });
      const res = await authorizedFetch(`/api/scheduler/jobs/${encodeURIComponent(job.id)}/run-now`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Run failed.');
      await onUpdateScheduledJobState?.(job.id, {
        status: data.job?.status || (data.ok ? 'active' : 'failed'),
        retryCount: Number(data.job?.retryCount) || 0,
        lastOutcome: String(data.detail || ''),
        nextRunAtIso: data.job?.nextRunAt ? new Date(data.job.nextRunAt).toISOString() : undefined,
      });
      await onLogSchedulerRun?.(`${job.name}: ${data.detail}`, data.ok ? 'succeeded' : 'failed');
      setSchedNotice(String(data.detail || 'Executed'));
      await loadServerScheduler();
    } catch (err) {
      setSchedError(err instanceof Error ? err.message : 'Execution failed.');
    } finally {
      setBusyJobId(null);
    }
  };

  const handleToggleJob = async (job: ScheduledJob) => {
    setBusyJobId(job.id);
    try {
      const nextStatus: SchedulerJobStatus = job.status === 'active' ? 'paused' : 'active';
      await authorizedFetch(`/api/scheduler/jobs/${encodeURIComponent(job.id)}/toggle`, { method: 'POST' }).catch(() => undefined);
      await onUpdateScheduledJobState?.(job.id, {
        status: nextStatus,
        retryCount: nextStatus === 'active' ? 0 : job.retryCount,
        lastOutcome: nextStatus === 'active' ? 'Resumed' : 'Paused',
      });
      await loadServerScheduler();
    } finally {
      setBusyJobId(null);
    }
  };

  const handleDeleteJob = async (jobId: string) => {
    setBusyJobId(jobId);
    try {
      await authorizedFetch(`/api/scheduler/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' }).catch(() => undefined);
      await onDeleteScheduledJob?.(jobId);
      await loadServerScheduler();
    } finally {
      setBusyJobId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 futuristic-panel rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-cyan-500/20 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold neon-text-gradient">{t.calendar.title}</h2>
            <span className="text-xs font-mono tabular-nums neon-text-gradient">
              {scheduledPosts.length} {t.calendar.items}
            </span>
          </div>

          {scheduledPosts.length === 0 ? (
            <div className="p-10 text-center space-y-4">
              <Calendar className="w-7 h-7 text-cyan-300 mx-auto" />
              <p className="text-sm font-semibold neon-text-gradient">{t.calendar.emptyTitle}</p>
              <button
                type="button"
                onClick={onOpenGenerator}
                className="neon-btn-primary px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <span className="neon-text-gradient">{t.calendar.generateBtn}</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {scheduledPosts.map((post) => (
                <div
                  key={post.id}
                  className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 hover:bg-slate-800/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onInspectPost(post)}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 mb-1">
                      <span className="font-mono tabular-nums neon-text-gradient">
                        {post.scheduledFor ? post.scheduledFor.replace('T', ' ') : t.calendar.unassigned}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{post.niche}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-cyan-300">{post.durationSec}s</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-100 truncate">{post.title}</p>
                    <p className="text-xs text-slate-400 truncate mt-0.5">{post.hook}</p>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {post.status === 'scheduled' ? (
                      <button
                        type="button"
                        onClick={() => onStatusChange(post.id, 'published')}
                        className="neon-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="neon-text-gradient">{t.calendar.markPublished}</span>
                      </button>
                    ) : (
                      <span className="neon-frame inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="neon-text-gradient">{t.calendar.published}</span>
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 futuristic-panel rounded-xl overflow-hidden h-fit">
          <div className="px-5 py-4 border-b border-cyan-500/20">
            <h3 className="text-sm font-semibold neon-text-gradient">
              {t.calendar.unscheduledTitle} ({unscheduledDrafts.length})
            </h3>
          </div>

          {unscheduledDrafts.length === 0 ? (
            <div className="p-6 text-xs text-slate-400">{t.calendar.allScheduled}</div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {unscheduledDrafts.map((post) => {
                const tomorrow = new Date(Date.now() + 86400000);
                const isoSlot = `${tomorrow.toISOString().slice(0, 10)}T09:00`;
                return (
                  <div key={post.id} className="p-4 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => onInspectPost(post)}
                      className="text-left w-full cursor-pointer"
                    >
                      <p className="text-sm font-medium text-slate-100 truncate">{post.title}</p>
                      <p className="text-xs text-slate-400 truncate mt-0.5">{post.hook}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStatusChange(post.id, 'scheduled', post.scheduledFor || isoSlot)}
                      className="neon-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5 text-cyan-300" />
                      <span className="neon-text-gradient">{t.calendar.scheduleNext}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Server-side Scheduler Engine */}
      {onCreateScheduledJob && (
        <div className="futuristic-panel rounded-xl p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold neon-text-gradient flex items-center gap-2">
                <Server className="w-4 h-4 text-cyan-300" />
                {isId ? 'Mesin Server-side Scheduler' : 'Server-side Scheduler Engine'}
              </h2>
              <p className="text-xs text-slate-400">
                {heartbeat
                  ? `Heartbeat #${heartbeat.tickCount} · Uptime ${heartbeat.uptimeSec}s · Retry + exponential backoff`
                  : isId ? 'Menghubungkan heartbeat server...' : 'Connecting to server heartbeat...'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={syncingAll}
                onClick={handleSyncAll}
                className="neon-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-cyan-300 ${syncingAll ? 'animate-spin' : ''}`} />
                <span>{isId ? 'Sinkronkan Semua' : 'Sync All to Server'}</span>
              </button>
            </div>
          </div>

          {schedError && <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-xs text-red-200">{schedError}</div>}
          {schedNotice && <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-xs text-emerald-200">{schedNotice}</div>}

          <form onSubmit={handleCreateJob} className="neon-frame rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3">
              <label className="block text-[11px] font-medium text-slate-400 mb-1">{isId ? 'Nama Job' : 'Job Name'}</label>
              <input
                type="text"
                required
                value={jobName}
                onChange={(e) => setJobName(e.target.value)}
                placeholder={isId ? 'Auto Publish Malam' : 'Evening Auto Publish'}
                className={inputCls}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-medium text-slate-400 mb-1">Platform</label>
              <select value={jobPlatform} onChange={(e) => setJobPlatform(e.target.value as SocialPlatform)} className={inputCls}>
                <option value="tiktok">TikTok</option>
                <option value="youtube_shorts">YouTube Shorts</option>
                <option value="instagram_reels">Instagram Reels</option>
                <option value="facebook_reels">Facebook Reels</option>
                <option value="webhook">Webhook</option>
              </select>
            </div>
            <div className="md:col-span-1">
              <label className="block text-[11px] font-medium text-slate-400 mb-1">{isId ? 'Menit' : 'Min'}</label>
              <input
                type="number"
                min={1}
                max={43200}
                value={jobIntervalMin}
                onChange={(e) => {
                  const v = Number(e.target.value) || 60;
                  setJobIntervalMin(v);
                  setJobCadence(isId ? `Setiap ${v} menit` : `Every ${v}m`);
                }}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="md:col-span-1">
              <label className="block text-[11px] font-medium text-slate-400 mb-1">Retry</label>
              <input
                type="number"
                min={0}
                max={10}
                value={jobMaxRetries}
                onChange={(e) => setJobMaxRetries(Number(e.target.value) || 0)}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-medium text-slate-400 mb-1">HTTPS Webhook</label>
              <input
                type="url"
                value={jobWebhook}
                onChange={(e) => setJobWebhook(e.target.value)}
                placeholder="https://..."
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={creatingJob}
                className="neon-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
              >
                {creatingJob ? <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" /> : <Plus className="w-3.5 h-3.5 text-cyan-300" />}
                <span>{isId ? 'Tambah Job' : 'Add Job'}</span>
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-8 space-y-2.5">
              {scheduledJobs.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  {isId ? 'Belum ada job terjadwal di server.' : 'No server-side scheduled jobs yet.'}
                </p>
              ) : (
                scheduledJobs.map((job) => {
                  const busy = busyJobId === job.id;
                  const isPaused = job.status === 'paused';
                  return (
                    <div key={job.id} className="neon-frame rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-100 truncate">{job.name}</span>
                          <span className="text-[10px] font-mono text-cyan-300 uppercase">{job.platform}</span>
                          <span
                            className={`text-[10px] font-mono uppercase ${
                              job.status === 'failed'
                                ? 'text-rose-300'
                                : job.status === 'paused'
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                            }`}
                          >
                            {job.status}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-slate-400">
                          {job.cadenceExpr} · {job.timezone} · retries {job.retryCount}/{job.maxRetries}
                        </p>
                        {job.lastOutcome && (
                          <p className="text-[11px] text-slate-300 truncate">{job.lastOutcome}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRunNow(job)}
                          className="neon-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Activity className="w-3 h-3" />}
                          <span>{isId ? 'Jalankan' : 'Run Now'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleJob(job)}
                          className="neon-btn p-1.5 rounded-lg cursor-pointer"
                          aria-label="Toggle scheduler job"
                        >
                          {isPaused ? <Play className="w-3.5 h-3.5 text-emerald-300" /> : <Pause className="w-3.5 h-3.5 text-amber-300" />}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteJob(job.id)}
                          className="neon-btn-danger p-1.5 rounded-lg cursor-pointer"
                          aria-label="Delete scheduler job"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="xl:col-span-4 neon-frame rounded-xl p-3.5 space-y-2.5 max-h-[320px] overflow-y-auto">
              <p className="text-xs font-semibold neon-text-gradient">
                {isId ? 'Log Eksekusi Server' : 'Server Execution Logs'}
              </p>
              {serverLogs.length === 0 ? (
                <p className="text-[11px] text-slate-400">{isId ? 'Belum ada eksekusi tercatat.' : 'No executions logged yet.'}</p>
              ) : (
                serverLogs.slice(0, 12).map((log) => (
                  <div key={log.id} className="border-b border-cyan-500/15 pb-2 last:border-b-0 space-y-0.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-200 truncate">{log.jobName}</span>
                      <span className={`font-mono uppercase ${log.outcome === 'succeeded' ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {log.outcome}
                      </span>
                    </div>
                    <p className="text-slate-400 truncate">{log.detail}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
