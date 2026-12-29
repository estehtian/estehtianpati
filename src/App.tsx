import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  BarChart3,
  Calendar,
  Clapperboard,
  Cpu,
  Crown,
  Film,
  FolderKanban,
  Globe,
  History,
  LayoutDashboard,
  LayoutList,
  Loader2,
  LogOut,
  MessageSquareText,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  Workflow,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import { getTranslations } from './i18n';
import { AccountModal } from './components/AccountModal';
import { AiStudioView } from './components/AiStudioView';
import { AuthGate } from './components/AuthGate';
import { AutomationModal } from './components/AutomationModal';
import { CalendarView } from './components/CalendarView';
import { CoreDashboardView, type PlatformSection } from './components/CoreDashboardView';
import { CoreSystemView } from './components/CoreSystemView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GenerateModal } from './components/GenerateModal';
import { MobileBottomNav, MobileMenuSheet } from './components/MobileNavBar';
import { MonitoringView } from './components/MonitoringView';
import { NeonMarquee } from './components/NeonMarquee';
import { NotificationButton } from './components/NotificationButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PostInspectorDrawer } from './components/PostInspectorDrawer';
import { ProjectsView } from './components/ProjectsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReplyAutomationView } from './components/ReplyAutomationView';
import { RunHistoryView } from './components/RunHistoryView';
import { SaasManagementView } from './components/SaasManagementView';
import { TikTokIntegrationView } from './components/TikTokIntegrationView';
import { TikTokMobileFeed } from './components/TikTokMobileFeed';
import { VideoProductionView } from './components/VideoProductionView';
import { authorizedFetch } from './services/apiClient';
import { sendAppNotification } from './services/notificationService';
import { useEdgeSidePanel, useWindowControlsOverlay } from './hooks/usePWAInstall';
import { syncDocumentSeo } from './utils/seo';
import {
  disconnectTikTokAccount,
  getTikTokAuthStatus,
  publishToTikTokOfficial,
  startTikTokOAuthLogin,
} from './services/tiktokService';
import {
  clearUserSubcollection,
  createAutomation,
  createPost,
  createProject,
  createReplyRule,
  createScheduledJob,
  createSocialChannel,
  createTeamMember,
  createVideoJob,
  deleteAutomation,
  deletePost,
  deleteProject,
  deleteReplyRule,
  deleteScheduledJob,
  deleteSocialChannel,
  deleteTeamMember,
  deleteVideoJob,
  ensureUserProfile,
  incrementUserAiUsage,
  logAutomationRun,
  recordAutomationExecution,
  seedStarterWorkspace,
  subscribeAutomations,
  subscribePosts,
  subscribeProjects,
  subscribeReplyRules,
  subscribeRuns,
  subscribeScheduledJobs,
  subscribeSocialChannels,
  subscribeTeamMembers,
  subscribeVideoJobs,
  toggleAutomationStatus,
  toggleReplyRule,
  updateAutomation,
  updatePost,
  updatePostStatus,
  updatePostViralScore,
  updateProject,
  updateScheduledJobState,
  updateSocialChannelStatus,
  updateTeamMemberRole,
  updateUserProfileSettings,
  updateVideoJobStatus,
} from './services/firestoreService';
import {
  COVER_ASSETS,
  type AiModelRouteId,
  type AppLanguage,
  type AutomationRun,
  type AutomationWorkflow,
  type GeneratedPostDraft,
  type PlanTier,
  type PostStatus,
  type ReplyRule,
  type ScheduledJob,
  type SocialChannel,
  type StudioProject,
  type TeamMember,
  type TikTokAuthStatus,
  type TikTokPost,
  type UserProfile,
  type VideoProductionJob,
} from './types';

const LANG_STORAGE_KEY = 'autotiktok_lang';

function getInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'id';
  const saved =
    window.localStorage.getItem(LANG_STORAGE_KEY) ||
    window.localStorage.getItem('autoktik_lang');
  if (saved === 'id' || saved === 'en') return saved;
  if (document.documentElement.lang === 'id') return 'id';
  return navigator.language?.toLowerCase().startsWith('id') ? 'id' : 'en';
}

const VALID_SECTIONS = new Set<PlatformSection>([
  'core-dashboard',
  'core-projects',
  'core-saas',
  'core-system',
  'core-logs',
  'ai-studio',
  'video-studio',
  'auto-pipelines',
  'auto-queue',
  'auto-calendar',
  'auto-replies',
  'auto-tiktok',
  'auto-monitoring',
]);

function getInitialSection(): PlatformSection {
  if (typeof window === 'undefined') return 'core-dashboard';
  const param = new URLSearchParams(window.location.search).get('section');
  if (param && VALID_SECTIONS.has(param as PlatformSection)) {
    return param as PlatformSection;
  }
  return 'core-dashboard';
}

function WorkspaceApp() {
  const [language, setLanguage] = useState<AppLanguage>(getInitialLanguage);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [section, setSection] = useState<PlatformSection>(getInitialSection);
  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [automations, setAutomations] = useState<AutomationWorkflow[]>([]);
  const [posts, setPosts] = useState<TikTokPost[]>([]);
  const [replyRules, setReplyRules] = useState<ReplyRule[]>([]);
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [videoJobs, setVideoJobs] = useState<VideoProductionJob[]>([]);
  const [socialChannels, setSocialChannels] = useState<SocialChannel[]>([]);
  const [scheduledJobs, setScheduledJobs] = useState<ScheduledJob[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [showAutomationModal, setShowAutomationModal] = useState(false);
  const [editingAutomation, setEditingAutomation] = useState<AutomationWorkflow | null>(null);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [inspectedPost, setInspectedPost] = useState<TikTokPost | null>(null);

  const [runningId, setRunningId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [tiktokAuth, setTiktokAuth] = useState<TikTokAuthStatus | null>(null);

  const [queueFilter, setQueueFilter] = useState<'all' | PostStatus>('all');
  const [queueSearch, setQueueSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileQueueMode, setMobileQueueMode] = useState<'feed' | 'list'>('feed');
  const wcoVisible = useWindowControlsOverlay();
  const isEdgeSidePanel = useEdgeSidePanel();

  const t = getTranslations(language);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LANG_STORAGE_KEY, language);
      document.documentElement.lang = language;
    }
  }, [language]);

  const handleLanguageChange = async (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    }
    if (user && profile) {
      setProfile({ ...profile, preferredLanguage: nextLang });
      try {
        await updateUserProfileSettings(user.uid, {
          displayName: profile.displayName,
          handle: profile.handle || '@creator',
          defaultTimezone: profile.defaultTimezone,
          preferredLanguage: nextLang,
        });
      } catch {
        // Non-blocking UI preference sync
      }
    }
  };

  const loadProfileForUser = async (firebaseUser: User) => {
    setProfileError(null);
    setDataLoading(true);
    try {
      const userProf = await ensureUserProfile(firebaseUser);
      setProfile(userProf);
      setActiveProjectId(userProf.activeProjectId || '');
      if (userProf.preferredLanguage === 'en' || userProf.preferredLanguage === 'id') {
        setLanguage(userProf.preferredLanguage);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.account.profileLoadFailed;
      setProfileError(msg);
      setDataLoading(false);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setProfileError(null);
      if (!firebaseUser) {
        setUser(null);
        setProfile(null);
        setAutomations([]);
        setPosts([]);
        setReplyRules([]);
        setRuns([]);
        setProjects([]);
        setVideoJobs([]);
        setSocialChannels([]);
        setScheduledJobs([]);
        setTeamMembers([]);
        setActiveProjectId('');
        setDataLoading(false);
        setAuthReady(true);
        return;
      }

      if (!firebaseUser.emailVerified) {
        await signOut(auth);
        setUser(null);
        setProfile(null);
        setAutomations([]);
        setPosts([]);
        setReplyRules([]);
        setRuns([]);
        setProjects([]);
        setVideoJobs([]);
        setSocialChannels([]);
        setScheduledJobs([]);
        setTeamMembers([]);
        setActiveProjectId('');
        setAuthError(getTranslations(getInitialLanguage()).account.unverified);
        setDataLoading(false);
        setAuthReady(true);
        return;
      }

      setAuthError(null);
      setUser(firebaseUser);
      setAuthReady(true);
      await loadProfileForUser(firebaseUser);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    syncDocumentSeo(language);
  }, [language]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sharedText = [
      params.get('share_title'),
      params.get('share_text'),
      params.get('share_url'),
      params.get('shared_file'),
      params.get('protocol'),
    ]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().slice(0, 140))
      .join(' · ');

    if (sharedText) {
      setBannerNotice(sharedText);
    }

    const navWindow = window as Window & {
      launchQueue?: {
        setConsumer: (consumer: (params: { files?: Array<{ name?: string }> }) => void) => void;
      };
    };
    if (navWindow.launchQueue?.setConsumer) {
      navWindow.launchQueue.setConsumer((launchParams) => {
        const firstFile = launchParams?.files?.[0];
        if (firstFile?.name) {
          setSection('auto-tiktok');
          setBannerNotice(firstFile.name.slice(0, 120));
        }
      });
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user || !profile) return;

    const unsubAutomations = subscribeAutomations(user.uid, (items) => {
      setAutomations(items);
      setDataLoading(false);
    });
    const unsubPosts = subscribePosts(user.uid, (items) => {
      setPosts(items);
      setInspectedPost((prev) => (prev ? items.find((p) => p.id === prev.id) ?? null : null));
    });
    const unsubRules = subscribeReplyRules(user.uid, setReplyRules);
    const unsubRuns = subscribeRuns(user.uid, setRuns);
    const unsubProjects = subscribeProjects(user.uid, setProjects);
    const unsubVideoJobs = subscribeVideoJobs(user.uid, setVideoJobs);
    const unsubSocial = subscribeSocialChannels(user.uid, setSocialChannels);
    const unsubScheduler = subscribeScheduledJobs(user.uid, setScheduledJobs);
    const unsubTeam = subscribeTeamMembers(user.uid, setTeamMembers);

    getTikTokAuthStatus()
      .then(setTiktokAuth)
      .catch(() => setTiktokAuth(null));

    return () => {
      unsubAutomations();
      unsubPosts();
      unsubRules();
      unsubRuns();
      unsubProjects();
      unsubVideoJobs();
      unsubSocial();
      unsubScheduler();
      unsubTeam();
    };
  }, [authReady, user, profile]);

  const refreshTikTokAuth = async () => {
    try {
      const next = await getTikTokAuthStatus();
      setTiktokAuth(next);
    } catch {
      // Ignore transient refresh failure
    }
  };

  const handleConnectTikTok = async () => {
    await startTikTokOAuthLogin();
    await refreshTikTokAuth();
  };

  const handleDisconnectTikTok = async () => {
    await disconnectTikTokAccount();
    await refreshTikTokAuth();
  };

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-blocked') return t.account.popupBlocked;
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return t.account.popupClosed;
    }
    if (code === 'auth/unauthorized-domain') return t.account.unauthorizedDomain;
    return err instanceof Error ? err.message : 'Google sign-in failed.';
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(mapAuthError(err));
    }
  };

  const handleSignOut = async () => {
    setTiktokAuth(null);
    await signOut(auth);
  };

  const handleSeedStarterPack = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      await seedStarterWorkspace(user.uid, language, activeProjectId || undefined);
    } finally {
      setSeeding(false);
    }
  };

  const handleSelectActiveProject = async (nextProjId: string) => {
    setActiveProjectId(nextProjId);
    if (user && profile) {
      setProfile({ ...profile, activeProjectId: nextProjId });
      await updateUserProfileSettings(user.uid, {
        displayName: profile.displayName,
        handle: profile.handle || '@creator',
        defaultTimezone: profile.defaultTimezone,
        activeProjectId: nextProjId,
      }).catch(() => undefined);
    }
  };

  const handleChangePreferredModel = async (nextModel: AiModelRouteId) => {
    if (user && profile) {
      setProfile({ ...profile, preferredAiModel: nextModel });
      await updateUserProfileSettings(user.uid, {
        displayName: profile.displayName,
        handle: profile.handle || '@creator',
        defaultTimezone: profile.defaultTimezone,
        preferredAiModel: nextModel,
      }).catch(() => undefined);
    }
  };

  const handleAiCallIncrement = async () => {
    if (!user) return;
    await incrementUserAiUsage(user.uid);
    setProfile((prev) => (prev ? { ...prev, aiMonthlyCalls: (prev.aiMonthlyCalls || 0) + 1 } : prev));
  };

  const handleSelectPlanTier = async (tier: PlanTier) => {
    if (!user || !profile) return;
    await updateUserProfileSettings(user.uid, {
      displayName: profile.displayName,
      handle: profile.handle || '@creator',
      defaultTimezone: profile.defaultTimezone,
      planTier: tier,
    });
    setProfile({ ...profile, planTier: tier });
  };

  const handleRunAutomation = async (automation: AutomationWorkflow) => {
    if (!user) return;
    setBannerError(null);
    setBannerNotice(null);
    setRunningId(automation.id);

    try {
      const response = await authorizedFetch('/api/automations/generate', {
        method: 'POST',
        body: JSON.stringify({
          topic: `${automation.name} — ${automation.niche}`,
          niche: automation.niche,
          hookStyle: automation.hookStyle,
          targetDurationSec: automation.targetDurationSec,
          ctaTemplate: automation.ctaTemplate,
          creatorHandle: profile?.handle,
          language,
          preferredModel: profile?.preferredAiModel || 'auto',
        }),
      });
      const generated = await response.json();
      if (!response.ok) {
        throw new Error(generated.error || 'Generation failed.');
      }

      const draft = generated as GeneratedPostDraft;
      const tomorrow = new Date(Date.now() + 86400000);
      const scheduledSlot = `${tomorrow.toISOString().slice(0, 10)}T09:00`;

      const postId = await createPost(user.uid, {
        projectId: activeProjectId || automation.projectId,
        automationId: automation.id,
        title: draft.title,
        niche: automation.niche,
        hook: draft.hook,
        hookVariants: draft.hookVariants,
        scriptBody: draft.scriptBody,
        visualCues: draft.visualCues,
        caption: draft.caption,
        hashtags: draft.hashtags,
        audioDirection: draft.audioDirection,
        durationSec: draft.durationSec,
        scheduledFor: automation.triggerType === 'schedule' ? scheduledSlot : undefined,
        coverKey: automation.coverKey,
        status: automation.triggerType === 'schedule' ? 'scheduled' : 'draft',
      });
      await handleAiCallIncrement();

      await recordAutomationExecution(user.uid, automation.id);
      await logAutomationRun(user.uid, {
        automationId: automation.id,
        automationName: automation.name,
        actionType: 'ai_generate',
        outcome: 'succeeded',
        summary: `Generated "${draft.title}" (${draft.durationSec}s)`,
        postId,
      });

      if (automation.webhookUrl && automation.webhookUrl.startsWith('https://')) {
        const hookRes = await authorizedFetch('/api/webhooks/dispatch', {
          method: 'POST',
          body: JSON.stringify({
            webhookUrl: automation.webhookUrl,
            payload: {
              event: 'tiktok.package.generated',
              automationId: automation.id,
              automationName: automation.name,
              postId,
              ...draft,
            },
          }),
        });
        const hookData = await hookRes.json();
        await logAutomationRun(user.uid, {
          automationId: automation.id,
          automationName: automation.name,
          actionType: 'webhook_dispatch',
          outcome: hookRes.ok && hookData.ok ? 'succeeded' : 'failed',
          summary:
            hookRes.ok && hookData.ok
              ? `Webhook delivered (HTTP ${hookData.statusCode})`
              : `Webhook failed: ${hookData.error || hookData.statusCode}`,
          postId,
        });
      }

      setBannerNotice(t.dashboard.generatedNotice(draft.title));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Pipeline execution failed.';
      setBannerError(msg);
      if (user) {
        await logAutomationRun(user.uid, {
          automationId: automation.id,
          automationName: automation.name,
          actionType: 'ai_generate',
          outcome: 'failed',
          summary: msg.slice(0, 380),
        });
      }
    } finally {
      setRunningId(null);
    }
  };

  const handleDispatchWebhookForPost = async (webhookUrl: string, post: TikTokPost) => {
    if (!user) return;
    const response = await authorizedFetch('/api/webhooks/dispatch', {
      method: 'POST',
      body: JSON.stringify({
        webhookUrl,
        payload: {
          event: 'tiktok.post.dispatched',
          postId: post.id,
          title: post.title,
          niche: post.niche,
          hook: post.hook,
          scriptBody: post.scriptBody,
          caption: post.caption,
          hashtags: post.hashtags,
          durationSec: post.durationSec,
          scheduledFor: post.scheduledFor ?? null,
          status: post.status,
        },
      }),
    });
    const data = await response.json();
    await logAutomationRun(user.uid, {
      automationId: post.automationId || 'manual',
      automationName: post.title,
      actionType: 'webhook_dispatch',
      outcome: response.ok && data.ok ? 'succeeded' : 'failed',
      summary:
        response.ok && data.ok
          ? `Dispatched "${post.title}" (HTTP ${data.statusCode})`
          : `Webhook error: ${data.error || data.statusCode}`,
      postId: post.id,
    });
    if (!response.ok || !data.ok) {
      throw new Error(data.error || `Webhook returned HTTP ${data.statusCode}`);
    }
  };

  const scopedAutomations = useMemo(
    () => (activeProjectId ? automations.filter((a) => a.projectId === activeProjectId) : automations),
    [automations, activeProjectId],
  );
  const scopedPosts = useMemo(
    () => (activeProjectId ? posts.filter((p) => p.projectId === activeProjectId) : posts),
    [posts, activeProjectId],
  );
  const scopedReplyRules = useMemo(
    () => (activeProjectId ? replyRules.filter((r) => r.projectId === activeProjectId) : replyRules),
    [replyRules, activeProjectId],
  );
  const scopedRuns = useMemo(
    () => (activeProjectId ? runs.filter((r) => r.projectId === activeProjectId) : runs),
    [runs, activeProjectId],
  );
  const scopedVideoJobs = useMemo(
    () => (activeProjectId ? videoJobs.filter((v) => v.projectId === activeProjectId) : videoJobs),
    [videoJobs, activeProjectId],
  );
  const scopedSocialChannels = useMemo(
    () => (activeProjectId ? socialChannels.filter((c) => c.projectId === activeProjectId) : socialChannels),
    [socialChannels, activeProjectId],
  );
  const scopedScheduledJobs = useMemo(
    () => (activeProjectId ? scheduledJobs.filter((j) => j.projectId === activeProjectId) : scheduledJobs),
    [scheduledJobs, activeProjectId],
  );

  const filteredPosts = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return scopedPosts.filter((post) => {
      if (queueFilter !== 'all' && post.status !== queueFilter) return false;
      if (!q) return true;
      return (
        post.title.toLowerCase().includes(q) ||
        post.niche.toLowerCase().includes(q) ||
        post.hook.toLowerCase().includes(q)
      );
    });
  }, [scopedPosts, queueFilter, queueSearch]);

  const metrics = useMemo(() => {
    const activeCount = scopedAutomations.filter((a) => a.status === 'active').length;
    const draftCount = scopedPosts.filter((p) => p.status === 'draft').length;
    const scheduledCount = scopedPosts.filter((p) => p.status === 'scheduled').length;
    const publishedCount = scopedPosts.filter((p) => p.status === 'published').length;
    return { activeCount, draftCount, scheduledCount, publishedCount };
  }, [scopedAutomations, scopedPosts]);

  const workspaceMarqueeItems = useMemo(() => {
    const liveItems: string[] = [
      ...t.auth.marqueeItems,
      `${t.brand} · ${profile?.handle || '@creator'}`,
      `${t.dashboard.activePipelines}: ${metrics.activeCount}`,
      `${t.coreDashboard.kpiQueue}: ${posts.length}`,
      `${t.dashboard.scheduledDrops}: ${metrics.scheduledCount}`,
    ];
    for (const auto of automations.slice(0, 3)) {
      liveItems.push(`${auto.name} (${auto.cadenceLabel})`);
    }
    return liveItems;
  }, [t, profile?.handle, metrics.activeCount, metrics.scheduledCount, posts.length, automations]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#04060d] text-slate-100 flex items-center justify-center futuristic-grid">
        <div className="flex items-center gap-2.5 text-sm text-cyan-200">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
          <span>{t.common.loadingWorkspace}</span>
        </div>
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return (
      <AuthGate
        language={language}
        onLanguageChange={handleLanguageChange}
        onSignIn={handleSignIn}
        errorMessage={authError}
      />
    );
  }

  if (profileError && !profile) {
    return (
      <div className="min-h-screen bg-[#04060d] text-slate-100 flex items-center justify-center p-6 futuristic-grid">
        <div className="max-w-md w-full futuristic-panel-neon rounded-2xl p-8 space-y-4">
          <h1 className="text-lg font-semibold neon-text-gradient">{t.account.profileLoadFailed}</h1>
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => loadProfileForUser(user)}
              className="neon-btn-primary px-4 py-2 text-sm font-semibold rounded-lg cursor-pointer"
            >
              <span className="neon-text-gradient">{t.account.retryBtn}</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="neon-btn-danger px-4 py-2 text-sm font-semibold rounded-lg cursor-pointer"
            >
              <span className="neon-text-gradient">{t.account.signOutBtn}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navGroups: {
    groupLabel: string;
    items: { id: PlatformSection; label: string; icon: typeof Workflow; count?: number }[];
  }[] = [
    {
      groupLabel: t.groups.core,
      items: [
        { id: 'core-dashboard', label: t.nav.coreDashboard, icon: LayoutDashboard },
        { id: 'core-projects', label: t.nav.coreProjects, icon: FolderKanban, count: projects.length },
        { id: 'core-saas', label: t.nav.coreSaas, icon: Crown },
        { id: 'core-system', label: t.nav.coreSystem, icon: Cpu },
        { id: 'core-logs', label: t.nav.coreLogs, icon: History, count: scopedRuns.length },
      ],
    },
    {
      groupLabel: t.groups.aiStudio,
      items: [
        { id: 'ai-studio', label: t.nav.aiStudio, icon: Sparkles },
        { id: 'video-studio', label: t.nav.videoStudio, icon: Clapperboard, count: scopedVideoJobs.length },
      ],
    },
    {
      groupLabel: t.groups.automation,
      items: [
        { id: 'auto-pipelines', label: t.nav.automations, icon: Workflow, count: scopedAutomations.length },
        { id: 'auto-queue', label: t.nav.queue, icon: Film, count: scopedPosts.length },
        { id: 'auto-calendar', label: t.nav.calendar, icon: Calendar, count: metrics.scheduledCount + scopedScheduledJobs.length },
        { id: 'auto-replies', label: t.nav.replies, icon: MessageSquareText, count: scopedReplyRules.length },
        { id: 'auto-tiktok', label: t.nav.tiktok, icon: Share2, count: scopedSocialChannels.length || undefined },
        { id: 'auto-monitoring', label: t.nav.monitoring, icon: BarChart3 },
      ],
    },
  ];

  return (
    <div className="relative app-shell-dvh android-safe-bottom w-full max-w-full bg-[#04060d] text-slate-100 flex flex-col lg:flex-row overflow-x-clip">
      <div className="pointer-events-none fixed inset-0 futuristic-grid opacity-75" />
      <div className="pointer-events-none fixed -top-32 right-0 w-[640px] h-[360px] rounded-full bg-cyan-500/12 blur-[130px]" />
      <div className="pointer-events-none fixed bottom-0 left-40 w-[500px] h-[340px] rounded-full bg-sky-500/10 blur-[140px]" />

      {/* Desktop Sidebar (hidden on mobile in favor of TikTok bottom nav + menu sheet) */}
      <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto z-20 lg:w-64 xl:w-68 shrink-0 bg-[#070b18]/95 backdrop-blur-md border-r border-cyan-500/30 flex-col justify-between">
        <div className="min-w-0">
          <div className="h-16 px-6 border-b border-cyan-500/25 flex items-center justify-between gap-2">
            <span className="text-lg font-bold tracking-tight neon-text-gradient whitespace-nowrap">
              {t.brand}
            </span>
            <span className="text-[10px] font-mono tracking-widest neon-text-gradient uppercase shrink-0">
              OS v2
            </span>
          </div>

          {/* Multi-Project Switcher */}
          {projects.length > 0 && (
            <div className="px-3.5 pt-3">
              <label className="neon-frame flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs">
                <FolderKanban className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <select
                  value={activeProjectId}
                  onChange={(e) => void handleSelectActiveProject(e.target.value)}
                  className="bg-transparent text-xs text-slate-100 w-full focus:outline-none cursor-pointer"
                  aria-label="Active Studio Project"
                >
                  <option value="" className="bg-slate-950">
                    {language === 'id' ? 'Semua Proyek' : 'All Projects'}
                  </option>
                  {projects.map((proj) => (
                    <option key={proj.id} value={proj.id} className="bg-slate-950">
                      {proj.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {/* Desktop 3-Group AUTOTIKTOK Nav */}
          <nav className="p-3.5 space-y-5">
            {navGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-1.5">
                <p className="px-3 pt-1 pb-1.5 text-[11px] font-mono font-extrabold tracking-wider uppercase animated-rainbow-text">
                  {group.groupLabel}
                </p>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSection(item.id)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-sm font-semibold whitespace-nowrap cursor-pointer ${
                        active ? 'neon-btn-primary' : 'neon-btn-muted'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0 text-cyan-300" />
                        <span className="truncate neon-text-gradient">{item.label}</span>
                      </span>
                      {typeof item.count === 'number' && (
                        <span className="text-xs font-mono tabular-nums shrink-0 neon-text-gradient">
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Desktop Sidebar Footer: Language, Google Identity, Account, Sign Out */}
        <div className="hidden lg:block p-4 border-t border-cyan-500/25 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Globe className="w-3.5 h-3.5 text-cyan-300" />
              <span>{t.languageLabel}</span>
            </span>
            <div
              role="group"
              aria-label={t.languageLabel}
              className="neon-frame inline-flex items-center gap-1 p-1 rounded-md"
            >
              <button
                type="button"
                onClick={() => handleLanguageChange('en')}
                className={`px-2 py-1 text-xs font-semibold rounded cursor-pointer ${
                  language === 'en' ? 'neon-btn' : 'neon-btn-muted'
                }`}
              >
                <span className="neon-text-gradient">EN</span>
              </button>
              <button
                type="button"
                onClick={() => handleLanguageChange('id')}
                className={`px-2 py-1 text-xs font-semibold rounded cursor-pointer ${
                  language === 'id' ? 'neon-btn' : 'neon-btn-muted'
                }`}
              >
                <span className="neon-text-gradient">ID</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAccountModal(true)}
            className="neon-frame w-full text-left flex items-center gap-3 p-2.5 rounded-lg cursor-pointer"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Creator avatar'}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-cyan-400/50 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-slate-800 border border-cyan-400/40 flex items-center justify-center text-xs font-semibold neon-text-gradient shrink-0">
                {(user.displayName || 'C')[0]}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-100 truncate">
                {profile?.displayName || user.displayName || 'Creator'}
              </p>
              <p className="text-xs font-mono neon-text-gradient truncate">
                {profile?.handle || '@creator'}
              </p>
            </div>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setShowAccountModal(true)}
              className="neon-btn inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-cyan-300" />
              <span className="neon-text-gradient">{t.account.menuLabel}</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="neon-btn-danger inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-red-300" />
              <span className="neon-text-gradient">{t.common.signOut}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className={`relative z-10 flex-1 w-full min-w-0 flex flex-col ${isEdgeSidePanel ? 'max-w-[480px] mx-auto' : ''}`}>
        <header
          className={`sticky top-0 z-30 h-[52px] lg:h-16 bg-[#05070e]/92 backdrop-blur-lg border-b border-white/10 lg:border-cyan-500/25 flex items-center justify-between gap-2 sm:gap-4 ${
            wcoVisible ? 'wco-titlebar' : 'px-3.5 lg:px-8'
          }`}
        >
          {/* Mobile TikTok Top Bar Left/Center: Brand + Section title */}
          <div className="min-w-0 flex-1 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSection('core-dashboard')}
              className="lg:hidden text-sm font-bold tracking-tight neon-text-gradient whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.brand}
            </button>
            <span className="lg:hidden text-slate-600 text-xs" aria-hidden="true">
              /
            </span>
            <h1 className="text-xs sm:text-sm lg:text-base font-semibold text-white lg:neon-text-gradient truncate">
              {t.sections[section].title}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 wco-no-drag">
            <NotificationButton language={language} onStatusNotice={setBannerError} />
            <div className="hidden sm:flex items-center">
              <PWAInstallButton language={language} />
            </div>

            {/* Mobile quick profile trigger opening menu sheet */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t.account.menuLabel}
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-full overflow-hidden border border-cyan-400/50 bg-slate-900 cursor-pointer shrink-0"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Creator avatar'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs font-bold neon-text-gradient">
                  {(user.displayName || 'C')[0]}
                </span>
              )}
            </button>

            {/* Desktop Primary CTA (on mobile, TikTok center + handles creation) */}
            <div className="hidden lg:flex items-center">
              {section === 'auto-pipelines' ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingAutomation(null);
                    setShowAutomationModal(true);
                  }}
                  className="neon-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span className="neon-text-gradient">{t.common.newAutomation}</span>
                </button>
              ) : section === 'ai-studio' ? (
                <button
                  type="button"
                  onClick={() => setSection('auto-queue')}
                  className="neon-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Film className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span className="neon-text-gradient">{t.common.openQueue}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSection('ai-studio')}
                  className="neon-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span className="neon-text-gradient">{t.common.generateScript}</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="hidden sm:block">
          <NeonMarquee items={workspaceMarqueeItems} />
        </div>

        <main className="flex-1 p-3 sm:p-5 lg:p-6 xl:p-8 pb-24 lg:pb-8 w-full min-w-0 space-y-4 lg:space-y-6">

          {bannerError && (
            <div className="neon-frame p-3.5 rounded-xl text-sm text-red-200 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
              <span className="min-w-0 break-words flex-1">{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="neon-btn px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 cursor-pointer"
              >
                <span className="neon-text-gradient">{t.common.dismiss}</span>
              </button>
            </div>
          )}

          {bannerNotice && (
            <div className="neon-frame p-3.5 rounded-xl text-sm text-emerald-200 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
              <span className="min-w-0 break-words flex-1">{bannerNotice}</span>
              <button
                type="button"
                onClick={() => setSection('auto-queue')}
                className="neon-btn px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="neon-text-gradient">{t.common.openQueue}</span>
              </button>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={section}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {/* A. AUTOTIKTOK CORE */}
              {section === 'core-dashboard' && (
                <CoreDashboardView
                  language={language}
                  handle={profile?.handle || '@creator'}
                  automations={scopedAutomations}
                  posts={scopedPosts}
                  replyRules={scopedReplyRules}
                  runs={scopedRuns}
                  seeding={seeding}
                  onNavigate={setSection}
                  onNewPipeline={() => {
                    setEditingAutomation(null);
                    setShowAutomationModal(true);
                  }}
                  onInspectPost={(post) => setInspectedPost(post)}
                  onLoadStarterPack={handleSeedStarterPack}
                />
              )}

              {section === 'core-projects' && (
                <ProjectsView
                  language={language}
                  projects={projects}
                  activeProjectId={activeProjectId}
                  automations={automations}
                  posts={posts}
                  replyRules={replyRules}
                  videoJobs={videoJobs}
                  onSelectActiveProject={handleSelectActiveProject}
                  onCreateProject={(input) => createProject(user.uid, input)}
                  onUpdateProject={(projId, input) => updateProject(user.uid, projId, input)}
                  onDeleteProject={async (projId) => {
                    await deleteProject(user.uid, projId);
                    if (activeProjectId === projId) await handleSelectActiveProject('');
                  }}
                />
              )}

              {section === 'core-saas' && profile && (
                <SaasManagementView
                  language={language}
                  profile={profile}
                  counts={{
                    projects: projects.length,
                    pipelines: automations.length,
                    posts: posts.length,
                    videoJobs: videoJobs.length,
                    scheduledJobs: scheduledJobs.length,
                    channels: socialChannels.length,
                  }}
                  teamMembers={teamMembers}
                  onSelectPlanTier={handleSelectPlanTier}
                  onAddTeamMember={(input) => createTeamMember(user.uid, input)}
                  onUpdateTeamMemberRole={(id, role, status) => updateTeamMemberRole(user.uid, id, role, status)}
                  onDeleteTeamMember={(id) => deleteTeamMember(user.uid, id)}
                />
              )}

              {section === 'core-system' && profile && (
                <CoreSystemView
                  language={language}
                  user={user}
                  profile={profile}
                  tiktokAuth={tiktokAuth}
                  automations={automations}
                  posts={posts}
                  replyRules={replyRules}
                  runs={runs}
                  seeding={seeding}
                  onConnectTikTok={handleConnectTikTok}
                  onDisconnectTikTok={handleDisconnectTikTok}
                  onSaveConfig={async (updates) => {
                    await updateUserProfileSettings(user.uid, updates);
                    setProfile({ ...profile, ...updates });
                    setLanguage(updates.preferredLanguage);
                  }}
                  onSwitchGoogleAccount={handleSignIn}
                  onSignOut={handleSignOut}
                  onSeedStarterPack={handleSeedStarterPack}
                  onClearSubcollection={(sub) => clearUserSubcollection(user.uid, sub)}
                />
              )}

              {section === 'core-logs' && <RunHistoryView language={language} runs={scopedRuns} />}

              {/* B. AUTOTIKTOK AI STUDIO */}
              {section === 'ai-studio' && (
                <AiStudioView
                  language={language}
                  creatorHandle={profile?.handle}
                  defaultDurationSec={profile?.defaultDurationSec ?? 35}
                  defaultHookStyle={profile?.defaultHookStyle || 'Visual Proof First'}
                  posts={scopedPosts}
                  preferredModel={profile?.preferredAiModel || 'auto'}
                  onChangePreferredModel={handleChangePreferredModel}
                  onApplyScoreToPost={async (postId, score, newHook) => {
                    if (newHook) {
                      const target = posts.find((p) => p.id === postId);
                      if (target) {
                        await updatePost(user.uid, postId, {
                          title: target.title,
                          niche: target.niche,
                          hook: newHook,
                          hookVariants: target.hookVariants,
                          scriptBody: target.scriptBody,
                          visualCues: target.visualCues,
                          caption: target.caption,
                          hashtags: target.hashtags,
                          audioDirection: target.audioDirection,
                          durationSec: target.durationSec,
                          scheduledFor: target.scheduledFor,
                          coverKey: target.coverKey,
                          status: target.status,
                          viralScore: score,
                        });
                        return;
                      }
                    }
                    await updatePostViralScore(user.uid, postId, score);
                  }}
                  onLogScan={(summary) =>
                    logAutomationRun(user.uid, {
                      projectId: activeProjectId || undefined,
                      automationId: 'content-intel',
                      automationName: 'AI Content Intelligence',
                      actionType: 'intelligence_scan',
                      outcome: 'succeeded',
                      summary,
                    })
                  }
                  onAiCall={handleAiCallIncrement}
                  onSaveDraftToQueue={async (draft, meta) => {
                    const postId = await createPost(user.uid, {
                      projectId: activeProjectId || undefined,
                      title: draft.title,
                      niche: meta.niche,
                      hook: draft.hook,
                      hookVariants: draft.hookVariants,
                      scriptBody: draft.scriptBody,
                      visualCues: draft.visualCues,
                      caption: draft.caption,
                      hashtags: draft.hashtags,
                      audioDirection: draft.audioDirection,
                      durationSec: draft.durationSec,
                      scheduledFor: meta.scheduledFor,
                      coverKey: meta.coverKey,
                      status: meta.scheduledFor ? 'scheduled' : 'draft',
                    });
                    await logAutomationRun(user.uid, {
                      projectId: activeProjectId || undefined,
                      automationId: 'ai-studio',
                      automationName: 'AUTOTIKTOK Studio',
                      actionType: 'ai_generate',
                      outcome: 'succeeded',
                      summary: `Generated "${draft.title}" (${draft.durationSec}s)`,
                      postId,
                    });
                    setBannerNotice(t.dashboard.generatedNotice(draft.title));
                    void sendAppNotification(
                      t.pwa.notifGeneratedTitle,
                      draft.title,
                      '/?section=auto-queue',
                    );
                  }}
                />
              )}

              {section === 'video-studio' && (
                <VideoProductionView
                  language={language}
                  posts={scopedPosts}
                  jobs={scopedVideoJobs}
                  creatorHandle={profile?.handle}
                  preferredModel={profile?.preferredAiModel || 'auto'}
                  activeProjectId={activeProjectId || undefined}
                  onCreateJob={(input) => createVideoJob(user.uid, input)}
                  onUpdateJobStatus={(id, status, notes) => updateVideoJobStatus(user.uid, id, status, notes)}
                  onDeleteJob={(id) => deleteVideoJob(user.uid, id)}
                  onLogRun={(summary, outcome, postId) =>
                    logAutomationRun(user.uid, {
                      projectId: activeProjectId || undefined,
                      automationId: 'video-studio',
                      automationName: 'Video Production Studio',
                      actionType: 'video_render',
                      outcome,
                      summary,
                      postId,
                    })
                  }
                  onAiCall={handleAiCallIncrement}
                />
              )}

              {/* C. AUTOTIKTOK AUTOMATION */}
              {section === 'auto-pipelines' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      { label: t.dashboard.activePipelines, value: metrics.activeCount },
                      { label: t.dashboard.draftScripts, value: metrics.draftCount },
                      { label: t.dashboard.scheduledDrops, value: metrics.scheduledCount },
                      { label: t.dashboard.publishedReels, value: metrics.publishedCount },
                    ].map((stat, idx) => (
                      <motion.div
                        key={stat.label}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
                        className="futuristic-panel rounded-xl p-5"
                      >
                        <p className="text-xs font-medium text-slate-300">{stat.label}</p>
                        <p className="text-2xl font-semibold font-mono tabular-nums mt-1 neon-text-gradient">
                          {stat.value}
                        </p>
                      </motion.div>
                    ))}
                  </div>

                  {dataLoading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="h-56 futuristic-panel rounded-xl animate-pulse p-6" />
                      ))}
                    </div>
                  ) : scopedAutomations.length === 0 ? (
                    <div className="futuristic-panel rounded-xl p-10 text-center space-y-4">
                      <Workflow className="w-8 h-8 text-cyan-300 mx-auto" />
                      <h2 className="text-base font-semibold neon-text-gradient">
                        {t.dashboard.emptyTitle}
                      </h2>
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAutomation(null);
                            setShowAutomationModal(true);
                          }}
                          className="neon-btn-primary px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                        >
                          <span className="neon-text-gradient">{t.dashboard.createCustom}</span>
                        </button>
                        <button
                          type="button"
                          disabled={seeding}
                          onClick={handleSeedStarterPack}
                          className="neon-btn px-4 py-2 text-sm font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
                        >
                          <span className="neon-text-gradient">
                            {seeding ? t.dashboard.loadingStarters : t.dashboard.loadStarters}
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 sm:gap-5">
                      {scopedAutomations.map((auto, idx) => {
                        const asset = COVER_ASSETS[auto.coverKey] ?? COVER_ASSETS.studio;
                        const isRunning = runningId === auto.id;
                        return (
                          <motion.div
                            key={auto.id}
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: 0.24,
                              delay: Math.min(idx * 0.05, 0.25),
                              ease: [0.16, 1, 0.3, 1],
                            }}
                            whileHover={{ y: -3 }}
                            className="futuristic-panel rounded-xl p-5 flex flex-col justify-between gap-5"
                          >
                            <div className="flex items-start gap-4">
                              <img
                                src={asset.src}
                                alt={asset.alt}
                                referrerPolicy="no-referrer"
                                className="w-14 h-20 object-cover rounded-lg border border-cyan-500/30 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <h3 className="text-base font-semibold text-slate-100 truncate">
                                  {auto.name}
                                </h3>
                                <p className="text-xs text-slate-400 mt-1">
                                  {auto.niche} ·{' '}
                                  <span className="font-mono tabular-nums text-cyan-300">
                                    {auto.targetDurationSec}s
                                  </span>{' '}
                                  ·{' '}
                                  <span
                                    className={
                                      auto.status === 'active'
                                        ? 'text-emerald-400 font-medium'
                                        : 'text-slate-400'
                                    }
                                  >
                                    {t.common.automationStatuses[auto.status]}
                                  </span>
                                </p>
                                <p className="text-xs text-slate-300 mt-2 truncate">
                                  {auto.cadenceLabel} · {auto.hookStyle}
                                </p>
                                <p className="text-xs font-mono tabular-nums text-slate-400 mt-1">
                                  {auto.runCount} {t.dashboard.runsLabel}
                                  {auto.webhookUrl ? ` · ${t.dashboard.webhookLinked}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="pt-4 border-t border-cyan-500/20 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => handleRunAutomation(auto)}
                                disabled={isRunning}
                                className="neon-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
                              >
                                {isRunning ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                                ) : (
                                  <Play className="w-3.5 h-3.5 text-cyan-300" />
                                )}
                                <span className="neon-text-gradient">
                                  {isRunning ? t.dashboard.generating : t.dashboard.runPipeline}
                                </span>
                              </button>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleAutomationStatus(
                                      user.uid,
                                      auto.id,
                                      auto.status === 'active' ? 'paused' : 'active',
                                    )
                                  }
                                  title={
                                    auto.status === 'active'
                                      ? t.dashboard.pausePipeline
                                      : t.dashboard.activatePipeline
                                  }
                                  className="neon-btn p-2 rounded-lg cursor-pointer"
                                >
                                  {auto.status === 'active' ? (
                                    <Pause className="w-4 h-4 text-cyan-300" />
                                  ) : (
                                    <Play className="w-4 h-4 text-cyan-300" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAutomation(auto);
                                    setShowAutomationModal(true);
                                  }}
                                  title={t.dashboard.editPipeline}
                                  className="neon-btn p-2 rounded-lg cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4 text-cyan-300" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteAutomation(user.uid, auto.id)}
                                  title={t.dashboard.deletePipeline}
                                  className="neon-btn-danger p-2 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4 text-red-300" />
                                </button>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {section === 'auto-queue' && (
                <div className="space-y-4">
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 w-full xl:w-auto">
                      <div className="neon-frame flex items-center gap-1.5 p-1.5 rounded-xl flex-1 sm:flex-none sm:w-fit max-w-full overflow-x-auto scroll-x-touch">
                        {(['all', 'draft', 'scheduled', 'published', 'archived'] as const).map((tab) => (
                          <button
                            key={tab}
                            type="button"
                            onClick={() => setQueueFilter(tab)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                              queueFilter === tab ? 'neon-btn-primary' : 'neon-btn-muted'
                            }`}
                          >
                            <span className="neon-text-gradient">{t.common.postStatuses[tab]}</span>
                          </button>
                        ))}
                      </div>

                      {/* Mobile TikTok Feed / List switcher */}
                      <div className="lg:hidden inline-flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-white/15 shrink-0">
                        <button
                          type="button"
                          onClick={() => setMobileQueueMode('feed')}
                          aria-label={language === 'id' ? 'Tampilan Feed TikTok' : 'TikTok Feed view'}
                          className={`p-2 rounded-lg cursor-pointer ${
                            mobileQueueMode === 'feed'
                              ? 'bg-white text-black'
                              : 'text-slate-400'
                          }`}
                        >
                          <Smartphone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setMobileQueueMode('list')}
                          aria-label={language === 'id' ? 'Tampilan Daftar' : 'List view'}
                          className={`p-2 rounded-lg cursor-pointer ${
                            mobileQueueMode === 'list'
                              ? 'bg-white text-black'
                              : 'text-slate-400'
                          }`}
                        >
                          <LayoutList className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full xl:w-auto">
                      <div className="relative flex-1 sm:w-72 xl:w-80">
                        <Search className="w-4 h-4 text-cyan-300 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={queueSearch}
                          onChange={(e) => setQueueSearch(e.target.value)}
                          placeholder={t.queue.searchPlaceholder}
                          className="neon-input w-full pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 rounded-lg"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowGenerateModal(true)}
                        className="neon-btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-cyan-300" />
                        <span className="neon-text-gradient">{t.queue.generateFirst}</span>
                      </button>
                    </div>
                  </div>

                  {/* Mobile TikTok Vertical 9:16 Feed Mode */}
                  {mobileQueueMode === 'feed' && (
                    <div className="lg:hidden">
                      <TikTokMobileFeed
                        language={language}
                        posts={filteredPosts}
                        handle={profile?.handle || '@creator'}
                        userPhotoURL={user.photoURL}
                        onInspectPost={(post) => setInspectedPost(post)}
                        onStatusChange={async (postId, nextStatus, scheduledFor) => {
                          await updatePostStatus(user.uid, postId, nextStatus, scheduledFor);
                        }}
                        onOpenTikTokPublish={() => setSection('auto-tiktok')}
                      />
                    </div>
                  )}

                  <div className={`${mobileQueueMode === 'feed' ? 'hidden lg:block' : 'block'} futuristic-panel rounded-xl overflow-hidden`}>
                    {filteredPosts.length === 0 ? (
                      <div className="p-10 text-center space-y-4">
                        <Film className="w-7 h-7 text-cyan-300 mx-auto" />
                        <p className="text-sm font-semibold neon-text-gradient">
                          {posts.length === 0 ? t.queue.emptyTitle : t.queue.noMatchTitle}
                        </p>
                        {posts.length === 0 && (
                          <button
                            type="button"
                            onClick={() => setSection('ai-studio')}
                            className="neon-btn-primary px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                          >
                            <span className="neon-text-gradient">{t.common.generateScript}</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-cyan-500/20 bg-slate-900/70 text-xs font-medium text-slate-300">
                              <th className="py-3 px-6">{t.queue.colTitle}</th>
                              <th className="py-3 px-4">{t.queue.colNiche}</th>
                              <th className="py-3 px-4">{t.queue.colDuration}</th>
                              <th className="py-3 px-4">{t.queue.colSchedule}</th>
                              <th className="py-3 px-4">{t.queue.colStatus}</th>
                              <th className="py-3 px-6 text-right">{t.queue.colAction}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/80 text-sm">
                            {filteredPosts.map((post) => {
                              const asset = COVER_ASSETS[post.coverKey] ?? COVER_ASSETS.studio;
                              return (
                                <tr
                                  key={post.id}
                                  onClick={() => setInspectedPost(post)}
                                  className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                                >
                                  <td className="py-3.5 px-6">
                                    <div className="flex items-center gap-3 min-w-0">
                                      <img
                                        src={asset.src}
                                        alt={asset.alt}
                                        referrerPolicy="no-referrer"
                                        className="w-8 h-12 rounded object-cover border border-cyan-500/35 shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <p className="font-medium text-slate-100 truncate max-w-[180px] sm:max-w-xs xl:max-w-md">
                                          {post.title}
                                        </p>
                                        <p className="text-xs text-slate-400 truncate max-w-[180px] sm:max-w-sm xl:max-w-lg">
                                          {post.hook}
                                        </p>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-3.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                                    {post.niche}
                                  </td>
                                  <td className="py-3.5 px-4 text-xs font-mono tabular-nums neon-text-gradient whitespace-nowrap">
                                    {post.durationSec}s
                                  </td>
                                  <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                                    {post.scheduledFor ? post.scheduledFor.replace('T', ' ') : '—'}
                                  </td>
                                  <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                                    <span
                                      className={
                                        post.status === 'published'
                                          ? 'text-emerald-400'
                                          : post.status === 'scheduled'
                                          ? 'text-amber-300'
                                          : 'text-slate-400'
                                      }
                                    >
                                      {t.common.postStatuses[post.status]}
                                    </span>
                                  </td>
                                  <td className="py-3.5 px-6 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setInspectedPost(post);
                                      }}
                                      className="neon-btn px-3 py-1 rounded-md text-xs font-semibold cursor-pointer"
                                    >
                                      <span className="neon-text-gradient">{t.common.inspect}</span>
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {section === 'auto-calendar' && (
                <CalendarView
                  language={language}
                  posts={scopedPosts}
                  onInspectPost={(post) => setInspectedPost(post)}
                  onStatusChange={async (postId, nextStatus, scheduledFor) => {
                    await updatePostStatus(user.uid, postId, nextStatus, scheduledFor);
                  }}
                  onOpenGenerator={() => setShowGenerateModal(true)}
                  scheduledJobs={scopedScheduledJobs}
                  activeProjectId={activeProjectId || undefined}
                  defaultTimezone={profile?.defaultTimezone || 'Asia/Jakarta'}
                  onCreateScheduledJob={(input) => createScheduledJob(user.uid, input)}
                  onUpdateScheduledJobState={(id, updates) => updateScheduledJobState(user.uid, id, updates)}
                  onDeleteScheduledJob={(id) => deleteScheduledJob(user.uid, id)}
                  onLogSchedulerRun={(summary, outcome) =>
                    logAutomationRun(user.uid, {
                      projectId: activeProjectId || undefined,
                      automationId: 'server-scheduler',
                      automationName: 'Server Scheduler',
                      actionType: 'scheduler_run',
                      outcome,
                      summary,
                    })
                  }
                />
              )}

              {section === 'auto-replies' && (
                <ReplyAutomationView
                  language={language}
                  rules={scopedReplyRules}
                  onCreateRule={async (input) => {
                    await createReplyRule(user.uid, { ...input, projectId: activeProjectId || undefined });
                  }}
                  onToggleRule={(ruleId, nextActive) => toggleReplyRule(user.uid, ruleId, nextActive)}
                  onDeleteRule={(ruleId) => deleteReplyRule(user.uid, ruleId)}
                />
              )}

              {section === 'auto-tiktok' && profile && (
                <TikTokIntegrationView
                  language={language}
                  profile={profile}
                  posts={scopedPosts}
                  tiktokAuth={tiktokAuth}
                  onConnectTikTok={handleConnectTikTok}
                  onDisconnectTikTok={handleDisconnectTikTok}
                  onSaveTikTokSettings={async (updates) => {
                    await updateUserProfileSettings(user.uid, {
                      displayName: profile.displayName,
                      handle: profile.handle || '@creator',
                      defaultTimezone: profile.defaultTimezone,
                      ...updates,
                    });
                    setProfile({ ...profile, ...updates });
                  }}
                  onPublishOfficial={async ({
                    post,
                    mode,
                    privacyLevel,
                    allowDuet,
                    allowStitch,
                    allowComments,
                    videoUrl,
                  }) => {
                    const combinedTitle = `${post.caption} ${post.hashtags.join(' ')}`.trim() || post.title;
                    try {
                      const result = await publishToTikTokOfficial({
                        title: combinedTitle,
                        mode,
                        privacyLevel,
                        allowDuet,
                        allowStitch,
                        allowComments,
                        videoUrl,
                      });
                      await logAutomationRun(user.uid, {
                        automationId: post.automationId || 'tiktok-official',
                        automationName: `TikTok · ${post.title}`,
                        actionType: 'tiktok_dispatch',
                        outcome: 'succeeded',
                        summary: `Submitted "${post.title}" via official TikTok (${mode})`,
                        postId: post.id,
                      });
                      if (mode === 'direct_post') {
                        await updatePostStatus(user.uid, post.id, 'published', post.scheduledFor);
                      }
                      void sendAppNotification(
                        t.pwa.notifPublishedTitle,
                        post.title,
                        '/?section=auto-tiktok',
                      );
                      return { publishId: result.publishId };
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : 'TikTok publishing failed.';
                      await logAutomationRun(user.uid, {
                        automationId: post.automationId || 'tiktok-official',
                        automationName: `TikTok · ${post.title}`,
                        actionType: 'tiktok_dispatch',
                        outcome: 'failed',
                        summary: msg.slice(0, 380),
                        postId: post.id,
                      });
                      throw err;
                    }
                  }}
                  onDispatchTikTokPayload={async (webhookUrl, post, payload) => {
                    const response = await authorizedFetch('/api/webhooks/dispatch', {
                      method: 'POST',
                      body: JSON.stringify({ webhookUrl, payload }),
                    });
                    const data = await response.json();
                    await logAutomationRun(user.uid, {
                      automationId: post.automationId || 'tiktok-api',
                      automationName: `TikTok · ${post.title}`,
                      actionType: 'tiktok_dispatch',
                      outcome: response.ok && data.ok ? 'succeeded' : 'failed',
                      summary:
                        response.ok && data.ok
                          ? `TikTok relay delivered (HTTP ${data.statusCode})`
                          : `TikTok dispatch failed: ${data.error || data.statusCode}`,
                      postId: post.id,
                    });
                    if (!response.ok || !data.ok) {
                      throw new Error(data.error || `Relay returned HTTP ${data.statusCode}`);
                    }
                  }}
                  socialChannels={scopedSocialChannels}
                  activeProjectId={activeProjectId || undefined}
                  onCreateSocialChannel={(input) => createSocialChannel(user.uid, input)}
                  onToggleSocialChannel={(id, nextStatus) => updateSocialChannelStatus(user.uid, id, nextStatus)}
                  onDeleteSocialChannel={(id) => deleteSocialChannel(user.uid, id)}
                  onRelayToChannel={async (channel, post) => {
                    if (!channel.webhookUrl) throw new Error('Attach an HTTPS relay webhook to dispatch.');
                    const res = await authorizedFetch('/api/webhooks/dispatch', {
                      method: 'POST',
                      body: JSON.stringify({
                        webhookUrl: channel.webhookUrl,
                        payload: {
                          event: 'social.channel.dispatch',
                          platform: channel.platform,
                          accountName: channel.accountName,
                          handle: channel.handle,
                          postId: post.id,
                          title: post.title,
                          caption: channel.autoHashtags
                            ? `${post.caption} ${post.hashtags.join(' ')}`.trim()
                            : post.caption,
                        },
                      }),
                    });
                    const data = await res.json();
                    await logAutomationRun(user.uid, {
                      projectId: activeProjectId || undefined,
                      automationId: channel.id,
                      automationName: `${channel.accountName} (${channel.platform})`,
                      actionType: 'social_dispatch',
                      outcome: res.ok && data.ok ? 'succeeded' : 'failed',
                      summary:
                        res.ok && data.ok
                          ? `Relayed "${post.title}" (HTTP ${data.statusCode})`
                          : `Relay error: ${data.error || data.statusCode}`,
                      postId: post.id,
                    });
                    if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${data.statusCode}`);
                  }}
                />
              )}

              {section === 'auto-monitoring' && (
                <MonitoringView
                  language={language}
                  automations={scopedAutomations}
                  posts={scopedPosts}
                  replyRules={scopedReplyRules}
                  runs={scopedRuns}
                  preferredModel={profile?.preferredAiModel || 'auto'}
                  onAiCall={handleAiCallIncrement}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {showAutomationModal && (
        <AutomationModal
          language={language}
          initial={editingAutomation}
          defaultDurationSec={profile?.defaultDurationSec ?? 35}
          defaultHookStyle={profile?.defaultHookStyle || 'Visual Proof First'}
          defaultWebhookUrl={profile?.defaultWebhookUrl || ''}
          onClose={() => {
            setShowAutomationModal(false);
            setEditingAutomation(null);
          }}
          onSave={async (data) => {
            if (editingAutomation) {
              await updateAutomation(user.uid, editingAutomation.id, data);
            } else {
              await createAutomation(user.uid, { ...data, projectId: activeProjectId || undefined });
            }
          }}
        />
      )}

      {showGenerateModal && (
        <GenerateModal
          language={language}
          creatorHandle={profile?.handle}
          defaultDurationSec={profile?.defaultDurationSec ?? 35}
          defaultHookStyle={profile?.defaultHookStyle || 'Visual Proof First'}
          onClose={() => setShowGenerateModal(false)}
          onGenerated={async (draft, meta) => {
            const postId = await createPost(user.uid, {
              projectId: activeProjectId || undefined,
              title: draft.title,
              niche: meta.niche,
              hook: draft.hook,
              hookVariants: draft.hookVariants,
              scriptBody: draft.scriptBody,
              visualCues: draft.visualCues,
              caption: draft.caption,
              hashtags: draft.hashtags,
              audioDirection: draft.audioDirection,
              durationSec: draft.durationSec,
              scheduledFor: meta.scheduledFor,
              coverKey: meta.coverKey,
              status: meta.scheduledFor ? 'scheduled' : 'draft',
            });
            await logAutomationRun(user.uid, {
              automationId: 'studio-direct',
              automationName: language === 'id' ? 'Generator Naskah Langsung' : 'On-Demand Script Generator',
              actionType: 'ai_generate',
              outcome: 'succeeded',
              summary: `Generated "${draft.title}" (${draft.durationSec}s)`,
              postId,
            });
            setSection('auto-queue');
          }}
        />
      )}

      {inspectedPost && (
        <PostInspectorDrawer
          language={language}
          post={inspectedPost}
          automations={automations}
          creatorHandle={profile?.handle}
          onClose={() => setInspectedPost(null)}
          onSave={(postId, updates) => updatePost(user.uid, postId, updates)}
          onDelete={async (postId) => {
            await deletePost(user.uid, postId);
            setInspectedPost(null);
          }}
          onDispatchWebhook={handleDispatchWebhookForPost}
        />
      )}

      {showAccountModal && profile && (
        <AccountModal
          language={language}
          user={user}
          profile={profile}
          tiktokAuth={tiktokAuth}
          onConnectTikTok={handleConnectTikTok}
          onDisconnectTikTok={handleDisconnectTikTok}
          onClose={() => setShowAccountModal(false)}
          onSaveProfile={async (updates) => {
            await updateUserProfileSettings(user.uid, updates);
            setProfile({
              ...profile,
              displayName: updates.displayName,
              handle: updates.handle,
              defaultTimezone: updates.defaultTimezone,
              preferredLanguage: updates.preferredLanguage,
            });
            setLanguage(updates.preferredLanguage);
          }}
          onSwitchGoogleAccount={handleSignIn}
          onSignOut={handleSignOut}
        />
      )}
      <MobileBottomNav
        language={language}
        activeSection={section}
        runsCount={runs.length}
        queueCount={posts.length}
        replyCount={replyRules.length}
        menuOpen={mobileMenuOpen}
        onSelectSection={(next) => {
          setSection(next);
          setMobileMenuOpen(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenMenu={() => setMobileMenuOpen(true)}
      />

      <MobileMenuSheet
        open={mobileMenuOpen}
        language={language}
        user={user}
        profile={profile}
        activeSection={section}
        automationsCount={automations.length}
        postsCount={posts.length}
        scheduledCount={metrics.scheduledCount}
        replyRulesCount={replyRules.length}
        runsCount={runs.length}
        onClose={() => setMobileMenuOpen(false)}
        onSelectSection={(next) => {
          setSection(next);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onLanguageChange={(next) => void handleLanguageChange(next)}
        onOpenAccount={() => setShowAccountModal(true)}
        onSignOut={() => void handleSignOut()}
      />

      <OfflineIndicator language={language} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <WorkspaceApp />
      </MotionConfig>
    </ErrorBoundary>
  );
}
