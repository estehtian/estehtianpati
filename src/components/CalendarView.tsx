import { Calendar, CheckCircle2, Clock } from 'lucide-react';
import { getTranslations } from '../i18n';
import type { AppLanguage, PostStatus, TikTokPost } from '../types';

interface CalendarViewProps {
  language: AppLanguage;
  posts: TikTokPost[];
  onInspectPost: (post: TikTokPost) => void;
  onStatusChange: (postId: string, nextStatus: PostStatus, scheduledFor?: string) => Promise<void>;
  onOpenGenerator: () => void;
}

export function CalendarView({
  language,
  posts,
  onInspectPost,
  onStatusChange,
  onOpenGenerator,
}: CalendarViewProps) {
  const t = getTranslations(language);
  const scheduledPosts = posts
    .filter((p) => p.status === 'scheduled' || p.status === 'published')
    .sort((a, b) => (a.scheduledFor || '').localeCompare(b.scheduledFor || ''));

  const unscheduledDrafts = posts.filter((p) => p.status === 'draft');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 futuristic-panel rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-cyan-500/20 flex items-center justify-between">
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
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-800/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onInspectPost(post)}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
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
    </div>
  );
}
