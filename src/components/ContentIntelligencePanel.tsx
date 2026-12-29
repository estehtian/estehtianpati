import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Hash,
  Loader2,
  Radar,
  Sparkles,
} from 'lucide-react';
import { authorizedFetch } from '../services/apiClient';
import type {
  AiModelRouteId,
  AppLanguage,
  ContentIntelligenceResult,
  TikTokPost,
} from '../types';

interface ContentIntelligencePanelProps {
  language: AppLanguage;
  posts: TikTokPost[];
  preferredModel?: AiModelRouteId;
  onApplyScoreToPost?: (postId: string, score: number, newHook?: string) => Promise<void>;
  onLogScan?: (summary: string) => Promise<void>;
  onAiCall?: () => Promise<void>;
}

export function ContentIntelligencePanel({
  language,
  posts,
  preferredModel = 'auto',
  onApplyScoreToPost,
  onLogScan,
  onAiCall,
}: ContentIntelligencePanelProps) {
  const isId = language === 'id';
  const [selectedPostId, setSelectedPostId] = useState<string>(posts[0]?.id || '');
  const [title, setTitle] = useState(posts[0]?.title || '');
  const [niche, setNiche] = useState(posts[0]?.niche || (isId ? 'Kreator & Edukasi' : 'Creator & Education'));
  const [hook, setHook] = useState(posts[0]?.hook || '');
  const [scriptBody, setScriptBody] = useState(posts[0]?.scriptBody || '');
  const [caption, setCaption] = useState(posts[0]?.caption || '');
  const [durationSec, setDurationSec] = useState(posts[0]?.durationSec || 35);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<ContentIntelligenceResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const inputCls = 'w-full px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  const handleSelectPost = (postId: string) => {
    setSelectedPostId(postId);
    const found = posts.find((p) => p.id === postId);
    if (!found) return;
    setTitle(found.title);
    setNiche(found.niche);
    setHook(found.hook);
    setScriptBody(found.scriptBody);
    setCaption(found.caption);
    setDurationSec(found.durationSec);
  };

  const handleAnalyze = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (hook.trim().length < 3) {
      setError(isId ? 'Masukkan hook pembuka minimal 3 karakter.' : 'Enter an opening hook (at least 3 characters).');
      return;
    }
    setLoading(true);
    try {
      const res = await authorizedFetch('/api/ai-intelligence/analyze', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          hook: hook.trim(),
          scriptBody: scriptBody.trim(),
          caption: caption.trim(),
          niche: niche.trim(),
          durationSec,
          language,
          preferredModel,
        }),
      });
      const data = (await res.json()) as ContentIntelligenceResult & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Intelligence analysis failed.');
      setResult(data);
      if (selectedPostId && onApplyScoreToPost) {
        await onApplyScoreToPost(selectedPostId, data.overallScore).catch(() => undefined);
      }
      await onLogScan?.(`${isId ? 'Audit skor viral' : 'Viral score audit'}: ${title || hook.slice(0, 40)} -> ${data.overallScore}/100`);
      await onAiCall?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run content intelligence.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const scoreBars = result
    ? [
        { label: isId ? 'Kekuatan Hook' : 'Hook Strength', val: result.scores.hookStrength },
        { label: isId ? 'Retensi & Ritme' : 'Retention Pacing', val: result.scores.retentionPacing },
        { label: isId ? 'Celah Rasa Penasaran' : 'Curiosity Gap', val: result.scores.curiosityGap },
        { label: isId ? 'Kejelasan CTA' : 'CTA Clarity', val: result.scores.ctaClarity },
        { label: isId ? 'SEO & Discoverability' : 'SEO Discovery', val: result.scores.seoDiscovery },
      ]
    : [];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      <div className="xl:col-span-5 futuristic-panel rounded-xl p-4 sm:p-6 h-fit space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold neon-text-gradient flex items-center gap-2">
            <Radar className="w-4 h-4 text-cyan-300" />
            {isId ? 'AI Content Intelligence' : 'AI Content Intelligence'}
          </h2>
        </div>

        {error && (
          <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-xs text-red-200">{error}</div>
        )}
        {notice && (
          <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-xs text-emerald-200">{notice}</div>
        )}

        <form onSubmit={handleAnalyze} className="space-y-3.5">
          {posts.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isId ? 'Audit Postingan Tersimpan' : 'Audit Saved Post'}
              </label>
              <select
                value={selectedPostId}
                onChange={(e) => handleSelectPost(e.target.value)}
                className={inputCls}
              >
                <option value="">{isId ? '— Input manual —' : '— Manual input —'}</option>
                {posts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} {typeof p.viralScore === 'number' ? `(${p.viralScore}/100)` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isId ? 'Judul' : 'Title'}
              </label>
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Niche</label>
              <input type="text" value={niche} onChange={(e) => setNiche(e.target.value)} className={inputCls} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {isId ? 'Hook Pembuka (Wajib)' : 'Opening Hook (Required)'}
            </label>
            <textarea
              rows={2}
              required
              value={hook}
              onChange={(e) => setHook(e.target.value)}
              placeholder={isId ? 'Tulis kalimat 3 detik pertama...' : 'Paste the first 3 seconds hook...'}
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {isId ? 'Isi Naskah (Opsional)' : 'Script Body (Optional)'}
            </label>
            <textarea
              rows={3}
              value={scriptBody}
              onChange={(e) => setScriptBody(e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">Caption</label>
              <input type="text" value={caption} onChange={(e) => setCaption(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isId ? 'Durasi (d)' : 'Duration (s)'}
              </label>
              <input
                type="number"
                min={5}
                max={300}
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="neon-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg disabled:opacity-60 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin text-cyan-300" /> : <Sparkles className="w-4 h-4 text-cyan-300" />}
            <span className="neon-text-gradient">
              {loading
                ? isId ? 'Menganalisis Konten...' : 'Scoring Content...'
                : isId ? 'Audit Skor Viral & Retensi' : 'Run Viral & Retention Audit'}
            </span>
          </button>
        </form>
      </div>

      <div className="xl:col-span-7 space-y-4">
        {!result ? (
          <div className="futuristic-panel rounded-xl p-10 text-center space-y-2">
            <Radar className="w-8 h-8 text-cyan-300 mx-auto" />
            <p className="text-sm font-semibold neon-text-gradient">
              {isId ? 'Skor Viral, Klaster Hashtag & Waktu Posting' : 'Viral Score, Hashtag Clusters & Timing'}
            </p>
            <p className="text-xs text-slate-400">
              {isId
                ? 'Pilih naskah atau masukkan hook untuk melihat evaluasi 5 dimensi retensi dan 3 alternatif hook lebih tajam.'
                : 'Select a post or paste a hook to audit 5 retention dimensions plus 3 sharper rewrites.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Score Hero */}
            <div className="futuristic-panel rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-cyan-300">{result.sentiment}</span>
                  {result.providerUsed && (
                    <span className="neon-frame px-2 py-0.5 rounded font-mono text-[11px] text-slate-300">
                      {result.providerUsed} · {result.latencyMs ?? 0}ms
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-100 leading-relaxed">{result.summary}</p>
              </div>
              <div className="shrink-0 neon-frame rounded-xl px-5 py-3 text-center">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">Viral Score</p>
                <p className="text-3xl font-bold font-mono tabular-nums neon-text-gradient">
                  {result.overallScore}
                </p>
              </div>
            </div>

            {/* 5-Dimension Breakdown */}
            <div className="futuristic-panel rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold neon-text-gradient">
                {isId ? 'Dimensi Retensi' : 'Retention Breakdown'}
              </h3>
              <div className="space-y-2.5">
                {scoreBars.map((bar) => (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300">{bar.label}</span>
                      <span className="font-mono tabular-nums text-cyan-300">{bar.val}/100</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-cyan-500/15">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-400 to-rose-400"
                        style={{ width: `${bar.val}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Strengths & Risks */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="futuristic-panel rounded-xl p-4 space-y-2">
                <h4 className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  {isId ? 'Kekuatan Utama' : 'Strengths'}
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-200">
                  {result.strengths.map((s, i) => (
                    <li key={i}>• {s}</li>
                  ))}
                </ul>
              </div>
              <div className="futuristic-panel rounded-xl p-4 space-y-2">
                <h4 className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  {isId ? 'Risiko Drop-off' : 'Drop-off Risks'}
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-200">
                  {result.risks.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Improved Hooks */}
            <div className="futuristic-panel rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold neon-text-gradient">
                {isId ? '3 Alternatif Hook Lebih Tajam' : '3 Sharper Hook Rewrites'}
              </h3>
              <div className="space-y-2.5">
                {result.improvedHooks.map((item, idx) => (
                  <div key={idx} className="neon-frame rounded-xl p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-cyan-300">{item.angle}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(item.hook, `hook-${idx}`)}
                          className="neon-btn p-1.5 rounded cursor-pointer"
                          aria-label="Copy hook"
                        >
                          {copiedKey === `hook-${idx}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-cyan-300" />
                          )}
                        </button>
                        {selectedPostId && onApplyScoreToPost && (
                          <button
                            type="button"
                            onClick={async () => {
                              await onApplyScoreToPost(selectedPostId, result.overallScore, item.hook);
                              setHook(item.hook);
                              setNotice(isId ? 'Hook dan skor viral disimpan ke postingan.' : 'Hook and viral score applied to post.');
                            }}
                            className="neon-btn-primary px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer"
                          >
                            {isId ? 'Terapkan' : 'Apply'}
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-slate-100 font-medium">“{item.hook}”</p>
                    <p className="text-[11px] text-slate-400">{item.reason}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Hashtag Clusters & Posting Slots */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="futuristic-panel rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold neon-text-gradient flex items-center gap-1.5">
                    <Hash className="w-3.5 h-3.5 text-cyan-300" />
                    {isId ? 'Klaster Hashtag' : 'Hashtag Clusters'}
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        [
                          ...result.hashtagClusters.broad,
                          ...result.hashtagClusters.niche,
                          ...result.hashtagClusters.longTail,
                        ].join(' '),
                        'tags',
                      )
                    }
                    className="neon-btn px-2 py-1 text-[11px] rounded cursor-pointer"
                  >
                    {copiedKey === 'tags' ? (isId ? 'Tersalin' : 'Copied') : isId ? 'Salin' : 'Copy'}
                  </button>
                </div>
                <div className="space-y-1.5 text-[11px]">
                  <p className="text-slate-300">
                    <span className="text-cyan-300 font-mono mr-1.5">Broad:</span>
                    {result.hashtagClusters.broad.join(' ')}
                  </p>
                  <p className="text-slate-300">
                    <span className="text-emerald-300 font-mono mr-1.5">Niche:</span>
                    {result.hashtagClusters.niche.join(' ')}
                  </p>
                  <p className="text-slate-300">
                    <span className="text-rose-300 font-mono mr-1.5">Long-tail:</span>
                    {result.hashtagClusters.longTail.join(' ')}
                  </p>
                </div>
              </div>

              <div className="futuristic-panel rounded-xl p-4 space-y-2.5">
                <h4 className="text-xs font-semibold neon-text-gradient flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-cyan-300" />
                  {isId ? 'Slot Posting Terbaik' : 'Best Posting Slots'}
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-200 font-mono">
                  {result.bestPostingSlots.map((slot, i) => (
                    <li key={i} className="neon-frame px-2.5 py-1.5 rounded-lg">
                      {slot}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
