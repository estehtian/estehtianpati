import { useState, type FormEvent } from 'react';
import {
  Archive,
  CheckCircle2,
  FolderKanban,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  COVER_ASSETS,
  type AppLanguage,
  type AutomationWorkflow,
  type CoverKey,
  type ReplyRule,
  type StudioProject,
  type TikTokPost,
  type VideoProductionJob,
} from '../types';

interface ProjectsViewProps {
  language: AppLanguage;
  projects: StudioProject[];
  activeProjectId: string;
  automations: AutomationWorkflow[];
  posts: TikTokPost[];
  replyRules: ReplyRule[];
  videoJobs: VideoProductionJob[];
  onSelectActiveProject: (projectId: string) => Promise<void>;
  onCreateProject: (input: {
    name: string;
    handle: string;
    niche: string;
    defaultLanguage: AppLanguage;
    coverKey: CoverKey;
    accentColor: 'cyan' | 'rose' | 'emerald' | 'amber';
  }) => Promise<string>;
  onUpdateProject: (
    projectId: string,
    input: {
      name: string;
      handle: string;
      niche: string;
      defaultLanguage: AppLanguage;
      coverKey: CoverKey;
      accentColor: 'cyan' | 'rose' | 'emerald' | 'amber';
      status: 'active' | 'archived';
    },
  ) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
}

const ACCENT_STYLES: Record<'cyan' | 'rose' | 'emerald' | 'amber', string> = {
  cyan: 'border-cyan-400/50 text-cyan-300',
  rose: 'border-rose-400/50 text-rose-300',
  emerald: 'border-emerald-400/50 text-emerald-300',
  amber: 'border-amber-400/50 text-amber-300',
};

export function ProjectsView({
  language,
  projects,
  activeProjectId,
  automations,
  posts,
  replyRules,
  videoJobs,
  onSelectActiveProject,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
}: ProjectsViewProps) {
  const isId = language === 'id';
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('@');
  const [niche, setNiche] = useState('');
  const [defaultLanguage, setDefaultLanguage] = useState<AppLanguage>(language);
  const [coverKey, setCoverKey] = useState<CoverKey>('studio');
  const [accentColor, setAccentColor] = useState<'cyan' | 'rose' | 'emerald' | 'amber'>('cyan');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const inputCls = 'w-full px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setHandle('@');
    setNiche('');
    setDefaultLanguage(language);
    setCoverKey('studio');
    setAccentColor('cyan');
  };

  const startEdit = (p: StudioProject) => {
    setEditingId(p.id);
    setName(p.name);
    setHandle(p.handle);
    setNiche(p.niche);
    setDefaultLanguage(p.defaultLanguage);
    setCoverKey(p.coverKey);
    setAccentColor(p.accentColor);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (name.trim().length < 2 || niche.trim().length < 2) {
      setError(isId ? 'Nama proyek dan niche minimal 2 karakter.' : 'Project name and niche must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        const existing = projects.find((p) => p.id === editingId);
        await onUpdateProject(editingId, {
          name: name.trim(),
          handle: handle.trim() || '@creator',
          niche: niche.trim(),
          defaultLanguage,
          coverKey,
          accentColor,
          status: existing?.status || 'active',
        });
        setNotice(isId ? 'Proyek berhasil diperbarui.' : 'Project updated.');
      } else {
        const newId = await onCreateProject({
          name: name.trim(),
          handle: handle.trim() || '@creator',
          niche: niche.trim(),
          defaultLanguage,
          coverKey,
          accentColor,
        });
        await onSelectActiveProject(newId);
        setNotice(isId ? 'Proyek baru dibuat dan diaktifkan.' : 'New project created and activated.');
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save project.');
    } finally {
      setSaving(false);
    }
  };

  const getCounts = (projId: string) => ({
    pipelines: automations.filter((a) => a.projectId === projId).length,
    posts: posts.filter((p) => p.projectId === projId).length,
    rules: replyRules.filter((r) => r.projectId === projId).length,
    videos: videoJobs.filter((v) => v.projectId === projId).length,
  });

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      <div className="xl:col-span-4 futuristic-panel rounded-xl p-4 sm:p-6 h-fit space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold neon-text-gradient flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-cyan-300" />
            {editingId
              ? isId ? 'Edit Proyek' : 'Edit Project'
              : isId ? 'Tambah Proyek Baru' : 'New Studio Project'}
          </h2>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-xs text-slate-400 hover:text-cyan-300 cursor-pointer">
              {isId ? 'Batal' : 'Cancel'}
            </button>
          )}
        </div>

        {error && <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-xs text-red-200">{error}</div>}
        {notice && <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-xs text-emerald-200">{notice}</div>}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {isId ? 'Nama Brand / Proyek' : 'Brand / Project Name'}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isId ? 'Contoh: Estehtian Tech' : 'e.g. Estehtian Tech'}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Handle</label>
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="@estehtian"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isId ? 'Bahasa Default' : 'Default Language'}
              </label>
              <select
                value={defaultLanguage}
                onChange={(e) => setDefaultLanguage(e.target.value as AppLanguage)}
                className={inputCls}
              >
                <option value="id">Bahasa Indonesia</option>
                <option value="en">English</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Niche</label>
            <input
              type="text"
              required
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              placeholder={isId ? 'Contoh: Review Gadget & AI' : 'e.g. Tech Reviews & AI'}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {isId ? 'Frame Sampul' : 'Cover Frame'}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['studio', 'product', 'workflow'] as CoverKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCoverKey(key)}
                  className={`relative rounded-lg overflow-hidden border h-14 cursor-pointer ${
                    coverKey === key ? 'border-cyan-400 ring-2 ring-cyan-400/40' : 'border-cyan-500/20 opacity-75'
                  }`}
                >
                  <img src={COVER_ASSETS[key].src} alt={COVER_ASSETS[key].alt} className="w-full h-full object-cover" />
                  <span className="absolute bottom-0 inset-x-0 text-[10px] bg-slate-950/80 text-slate-100 capitalize">{key}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {isId ? 'Warna Aksen' : 'Accent Color'}
            </label>
            <div className="grid grid-cols-4 gap-2">
              {(['cyan', 'rose', 'emerald', 'amber'] as const).map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setAccentColor(color)}
                  className={`py-1.5 text-xs font-mono rounded-lg border capitalize cursor-pointer ${
                    accentColor === color ? ACCENT_STYLES[color] : 'border-slate-700 text-slate-400'
                  }`}
                >
                  {color}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="neon-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin text-cyan-300" /> : <Plus className="w-4 h-4 text-cyan-300" />}
            <span className="neon-text-gradient">
              {editingId ? (isId ? 'Simpan Perubahan' : 'Save Changes') : isId ? 'Buat Proyek' : 'Create Project'}
            </span>
          </button>
        </form>
      </div>

      <div className="xl:col-span-8 space-y-4">
        <div className="futuristic-panel rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold neon-text-gradient">
              {isId ? 'Daftar Workspace & Multi-Proyek' : 'Studio Projects & Workspaces'}
            </h3>
            <p className="text-xs text-slate-400">
              {isId
                ? 'Pilih satu proyek untuk memfilter pipeline, antrian konten, aturan balas, dan produksi video.'
                : 'Select a project to filter pipelines, content queue, reply rules, and video jobs.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectActiveProject('')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
              !activeProjectId ? 'neon-btn-primary' : 'neon-btn-muted'
            }`}
          >
            {isId ? 'Tampilkan Semua' : 'Show All Projects'}
          </button>
        </div>

        {projects.length === 0 ? (
          <div className="futuristic-panel rounded-xl p-10 text-center space-y-2">
            <FolderKanban className="w-8 h-8 text-cyan-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-200">
              {isId ? 'Belum ada proyek terpisah' : 'No studio projects yet'}
            </p>
            <p className="text-xs text-slate-400">
              {isId
                ? 'Tambahkan brand atau akun klien pertama untuk memisahkan alur kerja dan naskah.'
                : 'Create your first brand or client workspace to isolate workflows and scripts.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {projects.map((p) => {
              const counts = getCounts(p.id);
              const isActive = activeProjectId === p.id;
              return (
                <div
                  key={p.id}
                  className={`futuristic-panel rounded-xl overflow-hidden border transition ${
                    isActive ? 'border-cyan-400/70' : 'border-cyan-500/20'
                  }`}
                >
                  <div className="relative h-24 overflow-hidden">
                    <img src={COVER_ASSETS[p.coverKey].src} alt={p.name} className="w-full h-full object-cover opacity-55" />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent" />
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-mono bg-slate-950/85 border ${ACCENT_STYLES[p.accentColor]}`}>
                        {p.status}
                      </span>
                    </div>
                    <div className="absolute bottom-2.5 left-3.5 right-3.5 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-100 truncate">{p.name}</p>
                        <p className="text-[11px] font-mono text-cyan-300 truncate">
                          {p.handle} · {p.niche}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 space-y-3">
                    <div className="grid grid-cols-4 gap-2 text-center text-[11px] font-mono">
                      <div className="neon-frame rounded-lg py-1.5">
                        <p className="text-slate-100 font-semibold">{counts.pipelines}</p>
                        <p className="text-[10px] text-slate-400">Pipes</p>
                      </div>
                      <div className="neon-frame rounded-lg py-1.5">
                        <p className="text-slate-100 font-semibold">{counts.posts}</p>
                        <p className="text-[10px] text-slate-400">Posts</p>
                      </div>
                      <div className="neon-frame rounded-lg py-1.5">
                        <p className="text-slate-100 font-semibold">{counts.rules}</p>
                        <p className="text-[10px] text-slate-400">Rules</p>
                      </div>
                      <div className="neon-frame rounded-lg py-1.5">
                        <p className="text-slate-100 font-semibold">{counts.videos}</p>
                        <p className="text-[10px] text-slate-400">Videos</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onSelectActiveProject(isActive ? '' : p.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                          isActive ? 'neon-btn-primary' : 'neon-btn'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-cyan-300" />
                        <span>{isActive ? (isId ? 'Aktif' : 'Active') : isId ? 'Aktifkan' : 'Set Active'}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEdit(p)}
                          className="neon-btn p-1.5 rounded-lg cursor-pointer"
                          aria-label="Edit project"
                        >
                          <Pencil className="w-3.5 h-3.5 text-cyan-300" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProject(p.id, {
                              name: p.name,
                              handle: p.handle,
                              niche: p.niche,
                              defaultLanguage: p.defaultLanguage,
                              coverKey: p.coverKey,
                              accentColor: p.accentColor,
                              status: p.status === 'active' ? 'archived' : 'active',
                            })
                          }
                          className="neon-btn p-1.5 rounded-lg cursor-pointer"
                          aria-label="Toggle archive"
                        >
                          <Archive className="w-3.5 h-3.5 text-amber-300" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProject(p.id)}
                          className="neon-btn-danger p-1.5 rounded-lg cursor-pointer"
                          aria-label="Delete project"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
