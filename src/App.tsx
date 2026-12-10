import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  BarChart3,
  Calendar,
  Cpu,
  Film,
  Globe,
  History,
  LayoutDashboard,
  Loader2,
  LogOut,
  MessageSquareText,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Share2,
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
import { MonitoringView } from './components/MonitoringView';
import { NeonMarquee } from './components/NeonMarquee';
import { NotificationButton } from './components/NotificationButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PostInspectorDrawer } from './components/PostInspectorDrawer';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReplyAutomationView } from './components/ReplyAutomationView';
import { RunHistoryView } from './components/RunHistoryView';
import { TikTokIntegrationView } from './components/TikTokIntegrationView';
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
  createAutomation,
  createPost,
  createReplyRule,
  deleteAutomation,
  deletePost,
  deleteReplyRule,
  ensureUserProfile,
  logAutomationRun,
  recordAutomationExecution,
  seedStarterWorkspace,
  subscribeAutomations,
  subscribePosts,
  subscribeReplyRules,
  subscribeRuns,
  toggleAutomationStatus,
  toggleReplyRule,
  updateAutomation,
  updatePost,
  updatePostStatus,
  updateUserProfileSettings,
} from './services/firestoreService';
import {
  COVER_ASSETS,
  type AppLanguage,
  type AutomationRun,
  type AutomationWorkflow,
  type GeneratedPostDraft,
  type PostStatus,
  type ReplyRule,
  type TikTokAuthStatus,
  type TikTokPost,
  type UserProfile,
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
  'core-system',
  'core-logs',
  'ai-studio',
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
  const [automations, setAutomations] = useState<AutomationWorkflow[]>([]);
  const [posts, setPosts] = useState<TikTokPost[]>([]);
  const [replyRules, setReplyRules] = useState<ReplyRule[]>([]);
  const [runs, setRuns] = useState<AutomationRun[]>([]);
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

    getTikTokAuthStatus()
      .then(setTiktokAuth)
      .catch(() => setTiktokAuth(null));

    return () => {
      unsubAutomations();
      unsubPosts();
      unsubRules();
      unsubRuns();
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
      await seedStarterWorkspace(user.uid, language);
    } finally {
      setSeeding(false);
    }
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

  const filteredPosts = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return posts.filter((post) => {
      if (queueFilter !== 'all' && post.status !== queueFilter) return false;
      if (!q) return true;
      return (
        post.title.toLowerCase().includes(q) ||
        post.niche.toLowerCase().includes(q) ||
        post.hook.toLowerCase().includes(q)
      );
    });
  }, [posts, queueFilter, queueSearch]);

  const metrics = useMemo(() => {
    const activeCount = automations.filter((a) => a.status === 'active').length;
    const draftCount = posts.filter((p) => p.status === 'draft').length;
    const scheduledCount = posts.filter((p) => p.status === 'scheduled').length;
    const publishedCount = posts.filter((p) => p.status === 'published').length;
    return { activeCount, draftCount, scheduledCount, publishedCount };
  }, [automations, posts]);

  const workspaceMarqueeItems = useMemo(() => {
    const liveItems: string[] = [
      'AUTOTIKTOK Estehtian PATI',
      `${t.brand} · ${profile?.handle || '@creator'}`,
      `${t.dashboard.activePipelines}: ${metrics.activeCount}`,
      `${t.coreDashboard.kpiQueue}: ${posts.length}`,
      `${t.dashboard.scheduledDrops}: ${metrics.scheduledCount}`,
    ];
    for (const auto of automations.slice(0, 3)) {
      liveItems.push(`${auto.name} (${auto.cadenceLabel})`);
    }
    if (liveItems.length <= 4) {
      return [...liveItems, ...t.auth.marqueeItems.slice(1)];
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
        { id: 'core-system', label: t.nav.coreSystem, icon: Cpu },
        { id: 'core-logs', label: t.nav.coreLogs, icon: History, count: runs.length },
      ],
    },
    {
      groupLabel: t.groups.aiStudio,
      items: [{ id: 'ai-studio', label: t.nav.aiStudio, icon: Sparkles }],
    },
    {
      groupLabel: t.groups.automation,
      items: [
        { id: 'auto-pipelines', label: t.nav.automations, icon: Workflow, count: automations.length },
        { id: 'auto-queue', label: t.nav.queue, icon: Film, count: posts.length },
        { id: 'auto-calendar', label: t.nav.calendar, icon: Calendar, count: metrics.scheduledCount },
        { id: 'auto-replies', label: t.nav.replies, icon: MessageSquareText, count: replyRules.length },
        { id: 'auto-tiktok', label: t.nav.tiktok, icon: Share2 },
        { id: 'auto-monitoring', label: t.nav.monitoring, icon: BarChart3 },
      ],
    },
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);

  return (
    <div className="relative app-shell-dvh android-safe-bottom bg-[#04060d] text-slate-100 flex flex-col lg:flex-row overflow-x-hidden">
      <div className="pointer-events-none fixed inset-0 futuristic-grid opacity-75" />
      <div className="pointer-events-none fixed -top-32 right-0 w-[640px] h-[360px] rounded-full bg-cyan-500/12 blur-[130px]" />
      <div className="pointer-events-none fixed bottom-0 left-40 w-[500px] h-[340px] rounded-full bg-sky-500/10 blur-[140px]" />

      {/* Sidebar */}
      <aside className="relative z-20 w-full lg:w-68 shrink-0 bg-[#070b18]/95 backdrop-blur-md border-b lg:border-b-0 lg:border-r border-cyan-500/30 flex flex-col justify-between">
        <div>
          <div className="h-16 px-6 border-b border-cyan-500/25 flex items-center justify-between gap-2">
            <span className="text-lg font-bold tracking-tight neon-text-gradient whitespace-nowrap">
              {t.brand}
            </span>
            <span className="text-[10px] font-mono tracking-widest neon-text-gradient uppercase">
              OS v2
            </span>
          </div>

          {/* Mobile Horizontal Nav */}
          <nav className="lg:hidden p-3 flex gap-1.5 overflow-x-auto">
            {allNavItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'neon-btn-primary' : 'neon-btn-muted'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0 text-cyan-300" />
                  <span className="neon-text-gradient">{item.label}</span>
                  {typeof item.count === 'number' && (
                    <span className="font-mono tabular-nums text-[11px] neon-text-gradient">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Desktop 3-Group AUTOTIKTOK Nav */}
          <nav className="hidden lg:block p-3.5 space-y-5">
            {navGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-1.5">
                <p className="px-3 pb-1 text-[10px] font-mono font-semibold tracking-wider uppercase neon-text-gradient">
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
      <div className={`relative z-10 flex-1 min-w-0 flex flex-col ${isEdgeSidePanel ? 'max-w-[480px] mx-auto' : ''}`}>
        <header
          className={`h-16 bg-[#070b18]/90 backdrop-blur-md border-b border-cyan-500/25 flex items-center justify-between gap-4 ${
            wcoVisible ? 'wco-titlebar' : 'px-6 lg:px-8'
          }`}
        >
          <div className="min-w-0">
            <h1 className="text-base font-semibold neon-text-gradient truncate">
              {t.sections[section].title}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0 wco-no-drag">
            <NotificationButton language={language} onStatusNotice={setBannerError} />
            <PWAInstallButton language={language} />
            {section === 'auto-pipelines' ? (
              <button
                type="button"
                onClick={() => {
                  setEditingAutomation(null);
                  setShowAutomationModal(true);
                }}
                className="neon-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-cyan-300" />
                <span className="neon-text-gradient">{t.common.newAutomation}</span>
              </button>
            ) : section === 'ai-studio' ? (
              <button
                type="button"
                onClick={() => setSection('auto-queue')}
                className="neon-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Film className="w-4 h-4 text-cyan-300" />
                <span className="neon-text-gradient">{t.common.openQueue}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSection('ai-studio')}
                className="neon-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-cyan-300" />
                <span className="neon-text-gradient">{t.common.generateScript}</span>
              </button>
            )}
          </div>
        </header>

        <NeonMarquee items={workspaceMarqueeItems} />

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          <div className="lg:hidden flex items-center justify-between gap-4">
            <div className="neon-frame inline-flex items-center gap-1 p-1 rounded-md">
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
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAccountModal(true)}
                className="neon-btn px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer"
              >
                <span className="neon-text-gradient">
                  {t.account.menuLabel} ({profile?.handle || '@creator'})
                </span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="neon-btn-danger px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer"
              >
                <span className="neon-text-gradient">{t.common.signOut}</span>
              </button>
            </div>
          </div>

          {bannerError && (
            <div className="neon-frame p-3.5 rounded-xl text-sm text-red-200 flex items-center justify-between gap-4">
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="neon-btn px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
              >
                <span className="neon-text-gradient">{t.common.dismiss}</span>
              </button>
            </div>
          )}

          {bannerNotice && (
            <div className="neon-frame p-3.5 rounded-xl text-sm text-emerald-200 flex items-center justify-between gap-4">
              <span>{bannerNotice}</span>
              <button
                type="button"
                onClick={() => setSection('auto-queue')}
                className="neon-btn px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer"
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
                  automations={automations}
                  posts={posts}
                  replyRules={replyRules}
                  runs={runs}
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
                />
              )}

              {section === 'core-logs' && <RunHistoryView language={language} runs={runs} />}

              {/* B. AUTOTIKTOK AI STUDIO */}
              {section === 'ai-studio' && (
                <AiStudioView
                  language={language}
                  creatorHandle={profile?.handle}
                  defaultDurationSec={profile?.defaultDurationSec ?? 35}
                  defaultHookStyle={profile?.defaultHookStyle || 'Visual Proof First'}
                  onSaveDraftToQueue={async (draft, meta) => {
                    const postId = await createPost(user.uid, {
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
                  ) : automations.length === 0 ? (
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
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                      {automations.map((auto, idx) => {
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
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="neon-frame flex items-center gap-1.5 p-1.5 rounded-xl w-fit overflow-x-auto">
                      {(['all', 'draft', 'scheduled', 'published', 'archived'] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setQueueFilter(tab)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
                            queueFilter === tab ? 'neon-btn-primary' : 'neon-btn-muted'
                          }`}
                        >
                          <span className="neon-text-gradient">{t.common.postStatuses[tab]}</span>
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2.5 w-full sm:w-auto">
                      <div className="relative flex-1 sm:w-72">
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
                        className="neon-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-cyan-300" />
                        <span className="neon-text-gradient">{t.queue.generateFirst}</span>
                      </button>
                    </div>
                  </div>

                  <div className="futuristic-panel rounded-xl overflow-hidden">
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
                                        <p className="font-medium text-slate-100 truncate max-w-xs">
                                          {post.title}
                                        </p>
                                        <p className="text-xs text-slate-400 truncate max-w-sm">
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
                  posts={posts}
                  onInspectPost={(post) => setInspectedPost(post)}
                  onStatusChange={async (postId, nextStatus, scheduledFor) => {
                    await updatePostStatus(user.uid, postId, nextStatus, scheduledFor);
                  }}
                  onOpenGenerator={() => setShowGenerateModal(true)}
                />
              )}

              {section === 'auto-replies' && (
                <ReplyAutomationView
                  language={language}
                  rules={replyRules}
                  onCreateRule={async (input) => {
                    await createReplyRule(user.uid, input);
                  }}
                  onToggleRule={(ruleId, nextActive) => toggleReplyRule(user.uid, ruleId, nextActive)}
                  onDeleteRule={(ruleId) => deleteReplyRule(user.uid, ruleId)}
                />
              )}

              {section === 'auto-tiktok' && profile && (
                <TikTokIntegrationView
                  language={language}
                  profile={profile}
                  posts={posts}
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
                />
              )}

              {section === 'auto-monitoring' && (
                <MonitoringView
                  language={language}
                  automations={automations}
                  posts={posts}
                  replyRules={replyRules}
                  runs={runs}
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
              await createAutomation(user.uid, data);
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
