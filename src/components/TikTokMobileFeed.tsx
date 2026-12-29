import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Film,
  Music2,
  Send,
} from 'lucide-react';
import { getTranslations } from '../i18n';
import { COVER_ASSETS, type AppLanguage, type PostStatus, type TikTokPost } from '../types';

interface TikTokMobileFeedProps {
  language: AppLanguage;
  posts: TikTokPost[];
  handle: string;
  userPhotoURL?: string | null;
  onInspectPost: (post: TikTokPost) => void;
  onStatusChange: (postId: string, nextStatus: PostStatus, scheduledFor?: string) => Promise<void>;
  onOpenTikTokPublish: () => void;
}

export function TikTokMobileFeed({
  language,
  posts,
  handle,
  userPhotoURL,
  onInspectPost,
  onStatusChange,
  onOpenTikTokPublish,
}: TikTokMobileFeedProps) {
  const t = getTranslations(language);
  const isId = language === 'id';
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyCaption = async (post: TikTokPost) => {
    const text = `${post.caption || post.hook}\n\n${post.hashtags.join(' ')}`.trim();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(post.id);
      setTimeout(() => setCopiedId((prev) => (prev === post.id ? null : prev)), 1500);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  if (posts.length === 0) {
    return (
      <div className="futuristic-panel rounded-2xl p-10 text-center space-y-3">
        <Film className="w-8 h-8 text-cyan-300 mx-auto" />
        <p className="text-sm font-semibold neon-text-gradient">{t.queue.emptyTitle}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 snap-y snap-mandatory">
      {posts.map((post) => {
        const asset = COVER_ASSETS[post.coverKey] ?? COVER_ASSETS.studio;
        const isCopied = copiedId === post.id;
        const statusColor =
          post.status === 'published'
            ? 'text-emerald-300'
            : post.status === 'scheduled'
            ? 'text-amber-300'
            : 'text-slate-300';

        return (
          <article
            key={post.id}
            className="snap-start relative w-full h-[calc(100dvh-196px)] min-h-[460px] max-h-[680px] rounded-2xl overflow-hidden bg-slate-950 border border-white/15 shadow-2xl"
          >
            {/* Full-bleed vertical background frame */}
            <img
              src={asset.src}
              alt={asset.alt}
              referrerPolicy="no-referrer"
              onClick={() => onInspectPost(post)}
              className="absolute inset-0 w-full h-full object-cover cursor-pointer"
            />

            {/* Measured contrast scrims matching TikTok video player */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/70 via-black/25 to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/95 via-black/55 to-transparent" />

            {/* Top quiet metadata bar */}
            <div className="relative z-10 flex items-center justify-between gap-2 px-3.5 pt-3 text-[11px] font-medium text-white/90">
              <span className="truncate drop-shadow">{post.niche}</span>
              <span className="font-mono tabular-nums shrink-0 drop-shadow">
                {post.durationSec}s
                {post.scheduledFor ? ` · ${post.scheduledFor.replace('T', ' ')}` : ''}
              </span>
            </div>

            {/* Right-side TikTok Vertical Action Rail */}
            <div className="absolute right-2.5 bottom-5 z-20 flex flex-col items-center gap-4">
              {/* Creator Avatar with TikTok rose + indicator */}
              <button
                type="button"
                onClick={() => onInspectPost(post)}
                aria-label={handle}
                className="relative mb-1 cursor-pointer active:scale-95 transition-transform"
              >
                {userPhotoURL ? (
                  <img
                    src={userPhotoURL}
                    alt={handle}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border-2 border-white shadow-lg"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-slate-900 border-2 border-white flex items-center justify-center text-sm font-bold text-white shadow-lg">
                    {(handle.replace(/^@/, '') || 'C')[0].toUpperCase()}
                  </div>
                )}
                <span className="w-5 h-5 rounded-full bg-[#FE2C55] border border-white flex items-center justify-center absolute -bottom-2 left-1/2 -translate-x-1/2 text-white text-xs font-bold leading-none">
                  {post.status === 'published' ? '✓' : '+'}
                </span>
              </button>

              {/* Inspect / Edit */}
              <button
                type="button"
                onClick={() => onInspectPost(post)}
                className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center active:scale-90 transition-transform cursor-pointer"
              >
                <span className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center text-white">
                  <Eye className="w-5 h-5" />
                </span>
                <span className="text-[11px] font-semibold text-white drop-shadow">
                  {t.common.inspect}
                </span>
              </button>

              {/* Quick Publish / Mark Published */}
              <button
                type="button"
                onClick={() => {
                  if (post.status === 'scheduled') {
                    void onStatusChange(post.id, 'published');
                  } else {
                    onOpenTikTokPublish();
                  }
                }}
                className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center active:scale-90 transition-transform cursor-pointer"
              >
                <span
                  className={`w-10 h-10 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center ${
                    post.status === 'published' ? 'text-[#25F4EE]' : 'text-white'
                  }`}
                >
                  {post.status === 'published' ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <Send className="w-5 h-5" />
                  )}
                </span>
                <span className="text-[11px] font-semibold text-white drop-shadow">
                  {post.status === 'published'
                    ? isId
                      ? 'Tayang'
                      : 'Live'
                    : isId
                    ? 'Posting'
                    : 'Post'}
                </span>
              </button>

              {/* Schedule Quick Action */}
              <button
                type="button"
                onClick={() => {
                  if (post.status === 'draft') {
                    const tomorrow = new Date(Date.now() + 86400000);
                    const slot = `${tomorrow.toISOString().slice(0, 10)}T09:00`;
                    void onStatusChange(post.id, 'scheduled', post.scheduledFor || slot);
                  } else {
                    onInspectPost(post);
                  }
                }}
                className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center active:scale-90 transition-transform cursor-pointer"
              >
                <span
                  className={`w-10 h-10 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center ${
                    post.status === 'scheduled' ? 'text-amber-300' : 'text-white'
                  }`}
                >
                  <Clock className="w-5 h-5" />
                </span>
                <span className="text-[11px] font-semibold text-white drop-shadow">
                  {isId ? 'Jadwal' : 'Plan'}
                </span>
              </button>

              {/* Copy Caption & Hashtags */}
              <button
                type="button"
                onClick={() => void handleCopyCaption(post)}
                className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center active:scale-90 transition-transform cursor-pointer"
              >
                <span className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center text-white">
                  {isCopied ? (
                    <Check className="w-5 h-5 text-emerald-300" />
                  ) : (
                    <Copy className="w-5 h-5" />
                  )}
                </span>
                <span className="text-[11px] font-semibold text-white drop-shadow">
                  {isCopied ? (isId ? 'Tersalin' : 'Copied') : isId ? 'Salin' : 'Copy'}
                </span>
              </button>

              {/* Signature rotating audio disc */}
              <div
                aria-hidden="true"
                className="mt-1 w-10 h-10 rounded-full bg-slate-900 border-[6px] border-slate-800/95 flex items-center justify-center shadow-lg animate-[spin_6s_linear_infinite]"
              >
                <div className="w-3.5 h-3.5 rounded-full bg-gradient-to-tr from-[#25F4EE] to-[#FE2C55]" />
              </div>
            </div>

            {/* Bottom-left TikTok Caption & Info Overlay */}
            <button
              type="button"
              onClick={() => onInspectPost(post)}
              className="absolute left-3.5 right-16 bottom-5 z-10 text-left space-y-1.5 cursor-pointer"
            >
              <div className="flex flex-wrap items-center gap-x-2 text-xs">
                <span className="font-bold text-white drop-shadow">{handle}</span>
                <span className={`font-medium ${statusColor} drop-shadow`}>
                  · {t.common.postStatuses[post.status]}
                </span>
              </div>

              <h3 className="text-base font-bold text-white leading-snug line-clamp-2 drop-shadow">
                {post.title}
              </h3>

              <p className="text-xs text-slate-100/95 leading-relaxed line-clamp-2 drop-shadow">
                {post.hook}
              </p>

              {post.hashtags.length > 0 && (
                <p className="text-xs font-semibold text-[#25F4EE] line-clamp-1 drop-shadow">
                  {post.hashtags.join(' ')}
                </p>
              )}

              {post.audioDirection && (
                <div className="flex items-center gap-1.5 text-[11px] text-white/90 pt-0.5">
                  <Music2 className="w-3.5 h-3.5 shrink-0 text-white" />
                  <span className="truncate">{post.audioDirection}</span>
                </div>
              )}
            </button>
          </article>
        );
      })}
    </div>
  );
}
