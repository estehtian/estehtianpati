import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Crown,
  Loader2,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { authorizedFetch } from '../services/apiClient';
import type {
  AppLanguage,
  PlanTier,
  TeamMember,
  TeamMemberStatus,
  TeamRole,
  UserProfile,
} from '../types';

interface PlanSpec {
  id: PlanTier;
  label: string;
  priceMonthlyUsd: number;
  limits: {
    projects: number;
    pipelines: number;
    posts: number;
    aiCallsPerMonth: number;
    videoJobs: number;
    scheduledJobs: number;
    channels: number;
    teamSeats: number;
  };
}

interface SaasManagementViewProps {
  language: AppLanguage;
  profile: UserProfile;
  counts: {
    projects: number;
    pipelines: number;
    posts: number;
    videoJobs: number;
    scheduledJobs: number;
    channels: number;
  };
  teamMembers: TeamMember[];
  onSelectPlanTier: (tier: PlanTier) => Promise<void>;
  onAddTeamMember: (input: {
    email: string;
    displayName: string;
    role: TeamRole;
    status: TeamMemberStatus;
  }) => Promise<string>;
  onUpdateTeamMemberRole: (memberId: string, role: TeamRole, status: TeamMemberStatus) => Promise<void>;
  onDeleteTeamMember: (memberId: string) => Promise<void>;
}

const FALLBACK_PLANS: PlanSpec[] = [
  {
    id: 'free',
    label: 'Creator Free',
    priceMonthlyUsd: 0,
    limits: { projects: 2, pipelines: 5, posts: 50, aiCallsPerMonth: 100, videoJobs: 15, scheduledJobs: 5, channels: 3, teamSeats: 1 },
  },
  {
    id: 'pro',
    label: 'Pro Studio',
    priceMonthlyUsd: 29,
    limits: { projects: 10, pipelines: 30, posts: 500, aiCallsPerMonth: 1500, videoJobs: 150, scheduledJobs: 30, channels: 15, teamSeats: 5 },
  },
  {
    id: 'agency',
    label: 'Agency Scale',
    priceMonthlyUsd: 99,
    limits: { projects: 50, pipelines: 150, posts: 5000, aiCallsPerMonth: 10000, videoJobs: 1000, scheduledJobs: 150, channels: 60, teamSeats: 25 },
  },
];

export function SaasManagementView({
  language,
  profile,
  counts,
  teamMembers,
  onSelectPlanTier,
  onAddTeamMember,
  onUpdateTeamMemberRole,
  onDeleteTeamMember,
}: SaasManagementViewProps) {
  const isId = language === 'id';
  const [plans, setPlans] = useState<PlanSpec[]>(FALLBACK_PLANS);
  const [switchingTier, setSwitchingTier] = useState<PlanTier | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Team member form
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<TeamRole>('editor');
  const [adding, setAdding] = useState(false);

  const currentTier: PlanTier = profile.planTier || 'free';
  const activePlan = plans.find((p) => p.id === currentTier) || plans[0];

  useEffect(() => {
    let mounted = true;
    authorizedFetch('/api/saas/status')
      .then((res) => res.json())
      .then((data) => {
        if (mounted && Array.isArray(data.plans) && data.plans.length > 0) {
          setPlans(data.plans as PlanSpec[]);
        }
      })
      .catch(() => {
        // Fallback plans already loaded
      });
    return () => {
      mounted = false;
    };
  }, []);

  const inputCls = 'w-full px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg neon-input';

  const handlePlanChange = async (tier: PlanTier) => {
    if (tier === currentTier) return;
    setError(null);
    setNotice(null);
    setSwitchingTier(tier);
    try {
      await onSelectPlanTier(tier);
      setNotice(
        isId
          ? `Mode pratinjau paket workspace diubah ke ${tier.toUpperCase()}. Integrasi tagihan aktif saat billing provider dihubungkan.`
          : `Workspace plan preview updated to ${tier.toUpperCase()}. Billing remains preview-only until a payment gateway is connected.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update plan tier.');
    } finally {
      setSwitchingTier(null);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.includes('@') || displayName.trim().length < 2) {
      setError(isId ? 'Masukkan nama dan email valid.' : 'Enter a valid name and email.');
      return;
    }
    setAdding(true);
    try {
      await onAddTeamMember({
        email: email.trim(),
        displayName: displayName.trim(),
        role,
        status: 'invited',
      });
      setEmail('');
      setDisplayName('');
      setRole('editor');
      setNotice(isId ? 'Anggota tim ditambahkan ke daftar RBAC.' : 'Team member added to RBAC roster.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add team member.');
    } finally {
      setAdding(false);
    }
  };

  const quotaMetrics = [
    { label: isId ? 'Proyek' : 'Projects', used: counts.projects, max: activePlan.limits.projects },
    { label: isId ? 'Pipeline Otomasi' : 'Pipelines', used: counts.pipelines, max: activePlan.limits.pipelines },
    { label: isId ? 'Naskah & Post' : 'Posts', used: counts.posts, max: activePlan.limits.posts },
    { label: isId ? 'Panggilan AI / bln' : 'AI Calls / mo', used: profile.aiMonthlyCalls || 0, max: activePlan.limits.aiCallsPerMonth },
    { label: isId ? 'Job Video' : 'Video Jobs', used: counts.videoJobs, max: activePlan.limits.videoJobs },
    { label: isId ? 'Scheduler Aktif' : 'Scheduler Jobs', used: counts.scheduledJobs, max: activePlan.limits.scheduledJobs },
    { label: isId ? 'Kanal Sosial' : 'Social Channels', used: counts.channels, max: activePlan.limits.channels },
    { label: isId ? 'Kursi Tim' : 'Team Seats', used: teamMembers.length + 1, max: activePlan.limits.teamSeats },
  ];

  return (
    <div className="space-y-6">
      {error && <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-lg text-xs text-red-200">{error}</div>}
      {notice && <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-xs text-emerald-200">{notice}</div>}

      {/* Plan Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {plans.map((plan) => {
          const isCurrent = plan.id === currentTier;
          return (
            <div
              key={plan.id}
              className={`rounded-xl p-5 space-y-4 ${
                isCurrent ? 'futuristic-panel-neon border border-cyan-400/70' : 'futuristic-panel'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold neon-text-gradient flex items-center gap-1.5">
                    {plan.id !== 'free' && <Crown className="w-4 h-4 text-amber-300" />}
                    {plan.label}
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                    ${plan.priceMonthlyUsd}
                    <span className="text-xs font-normal text-slate-400">/{isId ? 'bln' : 'mo'}</span>
                  </p>
                </div>
                {isCurrent && (
                  <span className="neon-frame px-2 py-0.5 rounded text-[10px] font-mono text-emerald-300">
                    {isId ? 'AKTIF' : 'ACTIVE'}
                  </span>
                )}
              </div>

              <ul className="space-y-1.5 text-xs text-slate-300 font-mono">
                <li>• {plan.limits.projects} {isId ? 'Proyek' : 'Projects'}</li>
                <li>• {plan.limits.pipelines} Pipelines</li>
                <li>• {plan.limits.aiCallsPerMonth.toLocaleString()} AI Calls/{isId ? 'bln' : 'mo'}</li>
                <li>• {plan.limits.videoJobs} Video Jobs</li>
                <li>• {plan.limits.teamSeats} {isId ? 'Kursi Tim' : 'Team Seats'}</li>
              </ul>

              <button
                type="button"
                disabled={isCurrent || switchingTier !== null}
                onClick={() => handlePlanChange(plan.id)}
                className={`w-full py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  isCurrent ? 'neon-btn-muted' : 'neon-btn-primary'
                }`}
              >
                {switchingTier === plan.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                ) : isCurrent ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : null}
                <span>
                  {isCurrent
                    ? isId ? 'Paket Saat Ini' : 'Current Tier'
                    : isId ? 'Pratinjau Paket Ini' : 'Preview This Tier'}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Live Usage Quotas */}
      <div className="futuristic-panel rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold neon-text-gradient">
            {isId ? 'Kuota Penggunaan Workspace (Live)' : 'Live Workspace Usage Quotas'}
          </h3>
          <span className="text-[11px] font-mono text-slate-400">
            {isId ? 'Mode pratinjau paket — tanpa penagihan otomatis' : 'Preview tier mode — no live billing'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {quotaMetrics.map((m) => {
            const pct = Math.min(Math.round((m.used / Math.max(m.max, 1)) * 100), 100);
            const warn = pct >= 85;
            return (
              <div key={m.label} className="neon-frame rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 truncate">{m.label}</span>
                  <span className={`font-mono tabular-nums ${warn ? 'text-rose-300' : 'text-cyan-300'}`}>
                    {m.used}/{m.max}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-cyan-500/15">
                  <div
                    className={`h-full ${warn ? 'bg-rose-400' : 'bg-gradient-to-r from-cyan-400 to-emerald-400'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Team Roster & RBAC */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-4 futuristic-panel rounded-xl p-4 sm:p-6 h-fit space-y-4">
          <h3 className="text-base font-semibold neon-text-gradient flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-cyan-300" />
            {isId ? 'Tambah Anggota Tim' : 'Add Team Member'}
          </h3>
          <form onSubmit={handleAddMember} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isId ? 'Nama' : 'Display Name'}
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Dina Editor"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="dina@studio.com"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isId ? 'Peran Akses (RBAC)' : 'Access Role (RBAC)'}
              </label>
              <select value={role} onChange={(e) => setRole(e.target.value as TeamRole)} className={inputCls}>
                <option value="admin">Admin</option>
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
                <option value="owner">Owner</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={adding}
              className="neon-btn-primary w-full py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {adding ? <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" /> : <UserPlus className="w-3.5 h-3.5 text-cyan-300" />}
              <span>{isId ? 'Tambahkan ke Tim' : 'Add to Roster'}</span>
            </button>
          </form>
        </div>

        <div className="xl:col-span-8 futuristic-panel rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold neon-text-gradient flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-300" />
              {isId ? 'Daftar Tim & Peran' : 'Team Roster & Roles'}
            </h3>
            <span className="text-xs font-mono text-slate-400">
              {teamMembers.length + 1} / {activePlan.limits.teamSeats} {isId ? 'kursi' : 'seats'}
            </span>
          </div>

          <div className="space-y-2.5">
            {/* Workspace Owner */}
            <div className="neon-frame rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-100 truncate">{profile.displayName}</p>
                <p className="text-xs font-mono text-slate-400 truncate">{profile.email}</p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-mono text-cyan-300">
                <Shield className="w-3.5 h-3.5" />
                owner · active
              </span>
            </div>

            {teamMembers.map((member) => (
              <div key={member.id} className="neon-frame rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-100 truncate">{member.displayName}</p>
                  <p className="text-xs font-mono text-slate-400 truncate">{member.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={member.role}
                    onChange={(e) => onUpdateTeamMemberRole(member.id, e.target.value as TeamRole, member.status)}
                    className="px-2.5 py-1 text-xs font-mono rounded-lg neon-input"
                  >
                    <option value="admin">admin</option>
                    <option value="editor">editor</option>
                    <option value="viewer">viewer</option>
                    <option value="owner">owner</option>
                  </select>
                  <select
                    value={member.status}
                    onChange={(e) => onUpdateTeamMemberRole(member.id, member.role, e.target.value as TeamMemberStatus)}
                    className="px-2.5 py-1 text-xs font-mono rounded-lg neon-input"
                  >
                    <option value="invited">invited</option>
                    <option value="active">active</option>
                    <option value="paused">paused</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => onDeleteTeamMember(member.id)}
                    className="neon-btn-danger p-1.5 rounded-lg cursor-pointer"
                    aria-label="Remove member"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
