import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Clapperboard,
  Download,
  FileCode2,
  Film,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { authorizedFetch } from '../services/apiClient';
import {
  COVER_ASSETS,
  type AiModelRouteId,
  type AppLanguage,
  type CoverKey,
  type TikTokPost,
  type VideoProductionJob,
  type VideoSceneItem,
} from '../types';

interface VideoProductionViewProps {
  language: AppLanguage;
  posts: TikTokPost[];
  jobs: VideoProductionJob[];
  creatorHandle?: string;
  preferredModel?: AiModelRouteId;
  activeProjectId?: string;
  onCreateJob: (input: {
    projectId?: string;
    postId?: string;
    title: string;
    aspectRatio: '9:16' | '1:1' | '16:9';
    coverKey: CoverKey;
    durationSec: number;
    stylePreset: string;
    status: VideoProductionJob['status'];
    sceneCount: number;
    subtitleFormat: 'srt' | 'vtt';
    notes?: string;
  }) => Promise<string>;
  onUpdateJobStatus: (
    jobId: string,
    status: VideoProductionJob['status'],
    notes?: string,
  ) => Promise<void>;
  onDeleteJob: (jobId: string) => Promise<void>;
  onLogRun: (summary: string, outcome: 'succeeded' | 'failed', postId?: string) => Promise<void>;
  onAiCall?: () => Promise<void>;
}

const STYLE_PRESETS = ['Neon Kinetic', 'Minimal Studio', 'Bold Contrast'] as const;

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function formatSrtTime(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${String(ms).padStart(3, '0')}`;
}

function formatVttTime(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}.${String(ms).padStart(3, '0')}`;
}

function buildSubtitleFile(scenes: VideoSceneItem[], format: 'srt' | 'vtt'): string {
  if (format === 'vtt') {
    const blocks = scenes.map(
      (s, i) =>
        `${i + 1}\n${formatVttTime(s.startSec)} --> ${formatVttTime(s.endSec)}\n${s.onScreenText || s.voiceover}`,
    );
    return `WEBVTT\n\n${blocks.join('\n\n')}\n`;
  }
  return `${scenes
    .map(
      (s, i) =>
        `${i + 1}\n${formatSrtTime(s.startSec)} --> ${formatSrtTime(s.endSec)}\n${s.onScreenText || s.voiceover}`,
    )
    .join('\n\n')}\n`;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

export function VideoProductionView({
  language,
  posts,
  jobs,
  creatorHandle = '@creator',
  preferredModel = 'auto',
  activeProjectId,
  onCreateJob,
  onUpdateJobStatus,
  onDeleteJob,
  onLogRun,
  onAiCall,
}: VideoProductionViewProps) {
  const isId = language === 'id';
  const [selectedPostId, setSelectedPostId] = useState<string>(posts[0]?.id || '');
  const [title, setTitle] = useState<string>(posts[0]?.title || '');
  const [hook, setHook] = useState<string>(posts[0]?.hook || '');
  const [scriptBody, setScriptBody] = useState<string>(posts[0]?.scriptBody || '');
  const [coverKey, setCoverKey] = useState<CoverKey>(posts[0]?.coverKey || 'studio');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '1:1' | '16:9'>('9:16');
  const [stylePreset, setStylePreset] = useState<string>('Neon Kinetic');
  const [durationSec, setDurationSec] = useState<number>(posts[0]?.durationSec || 30);
  const [subtitleFormat, setSubtitleFormat] = useState<'srt' | 'vtt'>('srt');

  const [scenes, setScenes] = useState<VideoSceneItem[]>([]);
  const [providerBadge, setProviderBadge] = useState<{ provider: string; latencyMs: number } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);
  const [videoFilename, setVideoFilename] = useState<string>('estehtian-preview.webm');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const lastJobIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoBlobUrl) URL.revokeObjectURL(videoBlobUrl);
    };
  }, [videoBlobUrl]);

  const inputCls = 'w-full px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  const mediaRecorderSupported = useMemo(() => {
    return typeof window !== 'undefined' && 'MediaRecorder' in window && typeof HTMLCanvasElement !== 'undefined';
  }, []);

  const handleLoadPost = (postId: string) => {
    setSelectedPostId(postId);
    const p = posts.find((item) => item.id === postId);
    if (!p) return;
    setTitle(p.title);
    setHook(p.hook);
    setScriptBody(p.scriptBody);
    setCoverKey(p.coverKey);
    setDurationSec(Math.min(Math.max(p.durationSec || 30, 10), 120));
  };

  const handleGenerateStoryboard = async () => {
    setError(null);
    setNotice(null);
    if (title.trim().length < 2) {
      setError(isId ? 'Isi judul video minimal 2 karakter.' : 'Enter a video title (at least 2 characters).');
      return;
    }
    setGenerating(true);
    let jobId: string | null = null;
    try {
      jobId = await onCreateJob({
        projectId: activeProjectId,
        postId: selectedPostId || undefined,
        title: title.trim(),
        aspectRatio,
        coverKey,
        durationSec,
        stylePreset,
        status: 'storyboarding',
        sceneCount: 0,
        subtitleFormat,
        notes: isId ? 'Menyusun storyboard adegan...' : 'Generating storyboard scenes...',
      });
      lastJobIdRef.current = jobId;

      const res = await authorizedFetch('/api/video/storyboard', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          hook: hook.trim(),
          scriptBody: scriptBody.trim(),
          durationSec,
          stylePreset,
          aspectRatio,
          language,
          preferredModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate storyboard.');

      const parsedScenes: VideoSceneItem[] = Array.isArray(data.scenes) ? data.scenes : [];
      setScenes(parsedScenes);
      setProviderBadge(
        data.providerUsed ? { provider: String(data.providerUsed), latencyMs: Number(data.latencyMs) || 0 } : null,
      );
      if (jobId) {
        await onUpdateJobStatus(
          jobId,
          'queued',
          `${parsedScenes.length} ${isId ? 'adegan siap dirender' : 'scenes ready to render'}`,
        );
      }
      await onLogRun(
        `${isId ? 'Storyboard dibuat' : 'Storyboard created'}: ${title.trim()} (${parsedScenes.length} scenes)`,
        'succeeded',
        selectedPostId || undefined,
      );
      await onAiCall?.();
      setNotice(
        isId
          ? `Storyboard ${parsedScenes.length} adegan siap. Kamu bisa edit teks, unduh subtitle, atau render preview video.`
          : `${parsedScenes.length}-scene storyboard ready. Edit text, export subtitles, or render a video preview.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Storyboard failed.';
      setError(msg);
      if (jobId) {
        await onUpdateJobStatus(jobId, 'failed', msg).catch(() => undefined);
      }
      await onLogRun(msg, 'failed', selectedPostId || undefined).catch(() => undefined);
    } finally {
      setGenerating(false);
    }
  };

  const handleUpdateScene = (idx: number, field: keyof VideoSceneItem, value: string | number) => {
    setScenes((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s)));
  };

  const handleAddScene = () => {
    const lastEnd = scenes.length > 0 ? scenes[scenes.length - 1].endSec : 0;
    const nextEnd = lastEnd + 5;
    setScenes((prev) => [
      ...prev,
      {
        index: prev.length + 1,
        startSec: lastEnd,
        endSec: nextEnd,
        headline: isId ? `Adegan ${prev.length + 1}` : `Scene ${prev.length + 1}`,
        voiceover: isId ? 'Tambahkan narasi di sini...' : 'Add narration here...',
        visualPrompt: isId ? 'Close-up frame dengan teks neon' : 'Close-up shot with neon caption',
        onScreenText: isId ? 'POIN UTAMA' : 'KEY POINT',
      },
    ]);
  };

  const handleRemoveScene = (idx: number) => {
    setScenes((prev) => prev.filter((_, i) => i !== idx).map((s, i) => ({ ...s, index: i + 1 })));
  };

  const handleExportSubtitles = (fmt: 'srt' | 'vtt') => {
    if (scenes.length === 0) return;
    const content = buildSubtitleFile(scenes, fmt);
    const safeName = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'storyboard';
    triggerDownload(new Blob([content], { type: 'text/plain;charset=utf-8' }), `${safeName}.${fmt}`);
  };

  const handleRenderPreviewVideo = async () => {
    setError(null);
    setNotice(null);
    if (scenes.length === 0) {
      setError(isId ? 'Buat storyboard terlebih dahulu.' : 'Generate a storyboard first.');
      return;
    }
    if (!mediaRecorderSupported) {
      setError(
        isId
          ? 'Browser ini belum mendukung perekaman video otomatis (MediaRecorder). Gunakan unduhan subtitle .SRT/.VTT.'
          : 'This browser does not support MediaRecorder video rendering. Export .SRT/.VTT subtitles instead.',
      );
      return;
    }

    setRendering(true);
    setRenderProgress(0);
    const dims =
      aspectRatio === '9:16'
        ? { w: 540, h: 960 }
        : aspectRatio === '1:1'
        ? { w: 720, h: 720 }
        : { w: 960, h: 540 };

    const canvas = document.createElement('canvas');
    canvas.width = dims.w;
    canvas.height = dims.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setRendering(false);
      setError('Canvas context unavailable.');
      return;
    }

    const activeJobId = lastJobIdRef.current;
    if (activeJobId) {
      await onUpdateJobStatus(activeJobId, 'rendering', isId ? 'Merender video preview...' : 'Rendering preview...').catch(() => undefined);
    }

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = COVER_ASSETS[coverKey].src;
      });

      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_800_000 });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
      });

      recorder.start();

      // Render a crisp 1.4s-per-scene kinetic preview (keeps browser render fast & reliable)
      const msPerScene = 1400;
      const totalMs = Math.max(scenes.length * msPerScene, 2800);
      const startTime = performance.now();

      const accentPrimary =
        stylePreset === 'Bold Contrast'
          ? '#fb7185'
          : stylePreset === 'Minimal Studio'
          ? '#e2e8f0'
          : '#22d3ee';
      const accentSecondary =
        stylePreset === 'Bold Contrast'
          ? '#f59e0b'
          : stylePreset === 'Minimal Studio'
          ? '#94a3b8'
          : '#f43f5e';

      await new Promise<void>((resolve) => {
        const drawFrame = () => {
          const elapsed = performance.now() - startTime;
          const pct = Math.min(elapsed / totalMs, 1);
          const sceneIdx = Math.min(Math.floor(pct * scenes.length), scenes.length - 1);
          const scene = scenes[sceneIdx];
          setRenderProgress(Math.round(pct * 100));

          // Background base
          ctx.fillStyle = '#050812';
          ctx.fillRect(0, 0, dims.w, dims.h);

          // Cover photo with subtle Ken Burns zoom
          if (img.naturalWidth > 0) {
            const zoom = 1.04 + pct * 0.08;
            const scale = Math.max(dims.w / img.naturalWidth, dims.h / img.naturalHeight) * zoom;
            const dw = img.naturalWidth * scale;
            const dh = img.naturalHeight * scale;
            ctx.globalAlpha = stylePreset === 'Minimal Studio' ? 0.55 : 0.45;
            ctx.drawImage(img, (dims.w - dw) / 2, (dims.h - dh) / 2, dw, dh);
            ctx.globalAlpha = 1;
          }

          // Dark cinematic scrim
          const grad = ctx.createLinearGradient(0, 0, 0, dims.h);
          grad.addColorStop(0, 'rgba(5, 8, 18, 0.72)');
          grad.addColorStop(0.5, 'rgba(5, 8, 18, 0.35)');
          grad.addColorStop(1, 'rgba(5, 8, 18, 0.92)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, dims.w, dims.h);

          // Neon edge frame
          ctx.strokeStyle = accentPrimary;
          ctx.lineWidth = 4;
          ctx.strokeRect(18, 18, dims.w - 36, dims.h - 36);

          // Top progress bar
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(36, 42, dims.w - 72, 6);
          const barGrad = ctx.createLinearGradient(36, 0, dims.w - 36, 0);
          barGrad.addColorStop(0, accentPrimary);
          barGrad.addColorStop(1, accentSecondary);
          ctx.fillStyle = barGrad;
          ctx.fillRect(36, 42, (dims.w - 72) * pct, 6);

          // Top scene badge
          ctx.fillStyle = accentPrimary;
          ctx.font = 'bold 20px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`SCENE 0${sceneIdx + 1}/${String(scenes.length).padStart(2, '0')} · ${scene.startSec}-${scene.endSec}s`, 40, 88);

          // Watermark handle
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '600 18px "DM Sans", sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(creatorHandle, dims.w - 40, 88);

          // Center headline card
          ctx.textAlign = 'center';
          ctx.fillStyle = '#f8fafc';
          ctx.font = `700 ${aspectRatio === '9:16' ? 38 : 32}px "Plus Jakarta Sans", sans-serif`;
          const headLines = wrapCanvasText(ctx, scene.headline.toUpperCase(), dims.w - 96, 3);
          const centerY = dims.h * 0.44 - (headLines.length * 46) / 2;
          headLines.forEach((line, li) => {
            ctx.fillText(line, dims.w / 2, centerY + li * 48);
          });

          // On-screen subtitle box at bottom
          const subText = scene.onScreenText || scene.voiceover;
          ctx.font = `600 ${aspectRatio === '9:16' ? 24 : 20}px "DM Sans", sans-serif`;
          const subLines = wrapCanvasText(ctx, subText, dims.w - 110, 3);
          const boxH = Math.max(84, subLines.length * 34 + 36);
          const boxY = dims.h - boxH - 56;
          ctx.fillStyle = 'rgba(2, 6, 23, 0.84)';
          ctx.fillRect(40, boxY, dims.w - 80, boxH);
          ctx.strokeStyle = accentSecondary;
          ctx.lineWidth = 2;
          ctx.strokeRect(40, boxY, dims.w - 80, boxH);

          ctx.fillStyle = '#f1f5f9';
          subLines.forEach((line, li) => {
            ctx.fillText(line, dims.w / 2, boxY + 40 + li * 32);
          });

          if (elapsed < totalMs) {
            requestAnimationFrame(drawFrame);
          } else {
            recorder.stop();
            resolve();
          }
        };
        requestAnimationFrame(drawFrame);
      });

      const blob = await donePromise;
      const safeName = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'estehtian-preview';
      setVideoFilename(`${safeName}-${aspectRatio.replace(':', 'x')}.webm`);
      setVideoBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });

      if (activeJobId) {
        await onUpdateJobStatus(activeJobId, 'ready', `${(blob.size / 1024).toFixed(0)} KB WebM preview`).catch(() => undefined);
      } else {
        await onCreateJob({
          projectId: activeProjectId,
          postId: selectedPostId || undefined,
          title: title.trim() || 'Preview Video',
          aspectRatio,
          coverKey,
          durationSec,
          stylePreset,
          status: 'ready',
          sceneCount: scenes.length,
          subtitleFormat,
          notes: `${(blob.size / 1024).toFixed(0)} KB WebM preview`,
        }).catch(() => undefined);
      }

      await onLogRun(
        `${isId ? 'Video preview dirender' : 'Video preview rendered'}: ${title.trim()} (${aspectRatio})`,
        'succeeded',
        selectedPostId || undefined,
      );
      setNotice(
        isId
          ? 'Video preview (.webm) siap diputar dan diunduh.'
          : 'Preview video (.webm) is ready to play and download.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Render failed.';
      setError(msg);
      if (activeJobId) {
        await onUpdateJobStatus(activeJobId, 'failed', msg).catch(() => undefined);
      }
      await onLogRun(msg, 'failed', selectedPostId || undefined).catch(() => undefined);
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Builder Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 futuristic-panel rounded-xl p-4 sm:p-6 space-y-4 h-fit">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold neon-text-gradient flex items-center gap-2">
              <Clapperboard className="w-4 h-4 text-cyan-300" />
              {isId ? 'Produksi Video Otomatis' : 'Automated Video Production'}
            </h2>
            {providerBadge && (
              <span className="text-[11px] font-mono text-cyan-300/90 neon-frame px-2 py-0.5 rounded-md">
                {providerBadge.provider} · {providerBadge.latencyMs}ms
              </span>
            )}
          </div>

          {error && (
            <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-xs text-red-200">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-xs text-emerald-200">
              {notice}
            </div>
          )}

          {posts.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {isId ? 'Ambil dari Naskah Tersimpan' : 'Load From Saved Script'}
              </label>
              <select
                value={selectedPostId}
                onChange={(e) => handleLoadPost(e.target.value)}
                className={inputCls}
              >
                <option value="">{isId ? '— Brief kustom —' : '— Custom brief —'}</option>
                {posts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.durationSec}s)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {isId ? 'Judul Video' : 'Video Title'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isId ? 'Contoh: Setup Meja Minimalis 2026' : 'e.g. Minimal Desk Rig 2026'}
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {isId ? 'Hook Pembuka (0-3 detik)' : 'Opening Hook (0-3s)'}
            </label>
            <input
              type="text"
              value={hook}
              onChange={(e) => setHook(e.target.value)}
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {isId ? 'Ringkasan Naskah' : 'Script Brief'}
            </label>
            <textarea
              rows={3}
              value={scriptBody}
              onChange={(e) => setScriptBody(e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                {isId ? 'Rasio' : 'Aspect'}
              </label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as '9:16' | '1:1' | '16:9')}
                className={inputCls}
              >
                <option value="9:16">9:16</option>
                <option value="1:1">1:1</option>
                <option value="16:9">16:9</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                {isId ? 'Gaya' : 'Style'}
              </label>
              <select
                value={stylePreset}
                onChange={(e) => setStylePreset(e.target.value)}
                className={inputCls}
              >
                {STYLE_PRESETS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                {isId ? 'Durasi (d)' : 'Duration (s)'}
              </label>
              <input
                type="number"
                min={10}
                max={120}
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">Subtitle</label>
              <select
                value={subtitleFormat}
                onChange={(e) => setSubtitleFormat(e.target.value as 'srt' | 'vtt')}
                className={inputCls}
              >
                <option value="srt">.SRT</option>
                <option value="vtt">.VTT</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {isId ? 'Frame Latar' : 'Background Frame'}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['studio', 'product', 'workflow'] as CoverKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCoverKey(key)}
                  className={`relative rounded-lg overflow-hidden border h-16 cursor-pointer ${
                    coverKey === key ? 'border-cyan-400 ring-2 ring-cyan-400/40' : 'border-cyan-500/20 opacity-75'
                  }`}
                >
                  <img
                    src={COVER_ASSETS[key].src}
                    alt={COVER_ASSETS[key].alt}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-0 inset-x-0 text-[10px] bg-slate-950/80 text-slate-100 py-0.5 capitalize">
                    {key}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerateStoryboard}
              className="neon-btn-primary flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg disabled:opacity-60 cursor-pointer"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin text-cyan-300" /> : <Sparkles className="w-4 h-4 text-cyan-300" />}
              <span className="neon-text-gradient">
                {generating
                  ? isId ? 'Menyusun Adegan...' : 'Building Scenes...'
                  : isId ? 'Buat Storyboard AI' : 'Generate AI Storyboard'}
              </span>
            </button>
          </div>
        </div>

        {/* Right: Storyboard Editor + Live WebM Renderer */}
        <div className="xl:col-span-7 space-y-5">
          <div className="futuristic-panel rounded-xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold neon-text-gradient">
                  {isId ? 'Editor Adegan & Subtitle' : 'Scene & Subtitle Timeline'}
                </h3>
                <p className="text-xs text-slate-400">
                  {scenes.length} {isId ? 'adegan' : 'scenes'} · {aspectRatio} · {stylePreset}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddScene}
                  className="neon-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-cyan-300" />
                  <span>{isId ? 'Tambah' : 'Add'}</span>
                </button>
                <button
                  type="button"
                  disabled={scenes.length === 0}
                  onClick={() => handleExportSubtitles('srt')}
                  className="neon-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-cyan-300" />
                  <span>.SRT</span>
                </button>
                <button
                  type="button"
                  disabled={scenes.length === 0}
                  onClick={() => handleExportSubtitles('vtt')}
                  className="neon-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-cyan-300" />
                  <span>.VTT</span>
                </button>
                <button
                  type="button"
                  disabled={rendering || scenes.length === 0}
                  onClick={handleRenderPreviewVideo}
                  className="neon-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  {rendering ? <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" /> : <Play className="w-3.5 h-3.5 text-cyan-300" />}
                  <span className="neon-text-gradient">
                    {rendering
                      ? `${renderProgress}%`
                      : isId ? 'Render Preview .WebM' : 'Render .WebM Preview'}
                  </span>
                </button>
              </div>
            </div>

            {rendering && (
              <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden border border-cyan-500/20">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-rose-400 transition-all duration-150"
                  style={{ width: `${renderProgress}%` }}
                />
              </div>
            )}

            {scenes.length === 0 ? (
              <div className="neon-frame rounded-xl p-8 text-center space-y-2">
                <Film className="w-8 h-8 text-cyan-300 mx-auto" />
                <p className="text-sm font-medium text-slate-200">
                  {isId ? 'Belum ada adegan storyboard' : 'No storyboard scenes yet'}
                </p>
                <p className="text-xs text-slate-400">
                  {isId
                    ? 'Pilih naskah lalu klik Buat Storyboard AI untuk membuat timeline, subtitle .SRT/.VTT, dan video preview.'
                    : 'Choose a script and click Generate AI Storyboard to build scenes, .SRT/.VTT captions, and a WebM preview.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                {scenes.map((scene, idx) => (
                  <motion.div
                    key={`scene-${idx}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="neon-frame rounded-xl p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-cyan-300">
                        0{idx + 1} · {scene.startSec}s–{scene.endSec}s
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveScene(idx)}
                        className="neon-btn-danger p-1 rounded cursor-pointer"
                        aria-label="Remove scene"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={scene.headline}
                        onChange={(e) => handleUpdateScene(idx, 'headline', e.target.value)}
                        placeholder={isId ? 'Judul adegan' : 'Scene headline'}
                        className={`${inputCls} text-xs`}
                      />
                      <input
                        type="text"
                        value={scene.onScreenText}
                        onChange={(e) => handleUpdateScene(idx, 'onScreenText', e.target.value)}
                        placeholder={isId ? 'Teks layar' : 'On-screen caption'}
                        className={`${inputCls} text-xs`}
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={scene.voiceover}
                      onChange={(e) => handleUpdateScene(idx, 'voiceover', e.target.value)}
                      className={`${inputCls} text-xs`}
                    />
                    <p className="text-[11px] text-slate-400">
                      <span className="text-cyan-300/80 font-medium">{isId ? 'Visual:' : 'Visual:'}</span>{' '}
                      {scene.visualPrompt}
                    </p>
                  </motion.div>
                ))}
              </div>
            )}
          </div>

          {videoBlobUrl && (
            <div className="futuristic-panel rounded-xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold neon-text-gradient">
                  {isId ? 'Hasil Render Video Preview' : 'Rendered Preview Output'}
                </h3>
                <a
                  href={videoBlobUrl}
                  download={videoFilename}
                  className="neon-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg"
                >
                  <Download className="w-3.5 h-3.5 text-cyan-300" />
                  <span className="neon-text-gradient">{isId ? 'Unduh .WebM' : 'Download .WebM'}</span>
                </a>
              </div>
              <video
                src={videoBlobUrl}
                controls
                loop
                playsInline
                className={`w-full max-h-[420px] rounded-xl bg-black border border-cyan-500/20 ${
                  aspectRatio === '9:16' ? 'max-w-[260px] mx-auto' : ''
                }`}
              />
            </div>
          )}
        </div>
      </div>

      {/* Production Job Queue */}
      <div className="futuristic-panel rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold neon-text-gradient">
            {isId ? 'Antrian Produksi Video' : 'Video Render Queue'}
          </h3>
          <span className="text-xs font-mono text-slate-400">{jobs.length} jobs</span>
        </div>

        {jobs.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            {isId ? 'Belum ada riwayat produksi video.' : 'No video production jobs yet.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {jobs.map((job) => (
              <div key={job.id} className="neon-frame rounded-xl p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-100 truncate">{job.title}</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      {job.aspectRatio} · {job.durationSec}s · {job.sceneCount} scenes · .{job.subtitleFormat}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteJob(job.id)}
                    className="neon-btn-danger p-1.5 rounded cursor-pointer shrink-0"
                    aria-label="Delete render job"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span
                    className={`font-mono uppercase ${
                      job.status === 'ready'
                        ? 'text-emerald-300'
                        : job.status === 'failed'
                        ? 'text-rose-300'
                        : 'text-cyan-300'
                    }`}
                  >
                    {job.status}
                  </span>
                  <span className="text-slate-400 truncate">{job.stylePreset}</span>
                </div>
                {job.notes && <p className="text-[11px] text-slate-400 truncate">{job.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
