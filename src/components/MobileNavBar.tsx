import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  Calendar,
  ChevronRight,
  Clapperboard,
  Cpu,
  Crown,
  Film,
  FolderKanban,
  Globe,
  History,
  Home,
  LogOut,
  Menu,
  MessageSquareText,
  Pencil,
  Plus,
  Share2,
  Sparkles,
  Workflow,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { getTranslations } from '../i18n';
import type { PlatformSection } from './CoreDashboardView';
import type { AppLanguage, UserProfile } from '../types';

interface MobileBottomNavProps {
  language: AppLanguage;
  activeSection: PlatformSection;
  runsCount: number;
  queueCount: number;
  replyCount: number;
  menuOpen: boolean;
  onSelectSection: (section: PlatformSection) => void;
  onOpenMenu: () => void;
}

export function MobileBottomNav({
  language,
  activeSection,
  queueCount,
  replyCount,
  menuOpen,
  onSelectSection,
  onOpenMenu,
}: MobileBottomNavProps) {
  const isId = language === 'id';

  const tabs: {
    id: 'home' | 'queue' | 'create' | 'inbox' | 'menu';
    label: string;
    section?: PlatformSection;
    icon: typeof Home;
    badge?: number;
  }[] = [
    {
      id: 'home',
      label: isId ? 'Beranda' : 'Home',
      section: 'core-dashboard',
      icon: Home,
    },
    {
      id: 'queue',
      label: isId ? 'Antrean' : 'Queue',
      section: 'auto-queue',
      icon: Film,
      badge: queueCount,
    },
    {
      id: 'create',
      label: '',
      section: 'ai-studio',
      icon: Plus,
    },
    {
      id: 'inbox',
      label: isId ? 'Balas' : 'Replies',
      section: 'auto-replies',
      icon: MessageSquareText,
      badge: replyCount,
    },
    {
      id: 'menu',
      label: isId ? 'Menu' : 'Menu',
      icon: Menu,
    },
  ];

  const isMenuActive =
    menuOpen ||
    activeSection === 'core-projects' ||
    activeSection === 'core-saas' ||
    activeSection === 'core-system' ||
    activeSection === 'core-logs' ||
    activeSection === 'video-studio' ||
    activeSection === 'auto-pipelines' ||
    activeSection === 'auto-calendar' ||
    activeSection === 'auto-tiktok' ||
    activeSection === 'auto-monitoring';

  return (
    <nav
      aria-label={isId ? 'Navigasi utama mobile' : 'Mobile primary navigation'}
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#05070e]/95 backdrop-blur-lg border-t border-white/10 pb-[max(0.4rem,env(safe-area-inset-bottom,0px))]"
    >
      <div className="grid grid-cols-5 items-center h-[56px] max-w-full px-1">
        {tabs.map((tab) => {
          if (tab.id === 'create') {
            const createActive = activeSection === 'ai-studio';
            return (
              <div key={tab.id} className="flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => onSelectSection('ai-studio')}
                  aria-label={isId ? 'Buat konten di AI Studio' : 'Create content in AI Studio'}
                  className="relative inline-flex items-center justify-center w-[48px] h-[32px] active:scale-95 transition-transform cursor-pointer"
                >
                  {/* Signature TikTok dual cyan/rose offset button */}
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 -translate-x-[3px] rounded-[9px] bg-[#25F4EE]"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 translate-x-[3px] rounded-[9px] bg-[#FE2C55]"
                  />
                  <span
                    className={`relative w-full h-full rounded-[9px] flex items-center justify-center ${
                      createActive ? 'bg-[#04060d] text-white border border-white/80' : 'bg-white text-[#04060d]'
                    }`}
                  >
                    <Plus className="w-5 h-5 stroke-[2.75]" />
                  </span>
                </button>
              </div>
            );
          }

          const Icon = tab.icon;
          const active = tab.id === 'menu' ? isMenuActive : activeSection === tab.section;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'menu') {
                  onOpenMenu();
                } else if (tab.section) {
                  onSelectSection(tab.section);
                }
              }}
              className="relative flex flex-col items-center justify-center min-h-[44px] h-full gap-0.5 active:scale-95 transition-transform cursor-pointer"
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon
                  className={`w-[21px] h-[21px] transition-colors ${
                    active ? 'text-white stroke-[2.4]' : 'text-slate-400 stroke-[1.9]'
                  }`}
                />
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[15px] px-1 rounded-full bg-[#FE2C55] text-white text-[9px] font-bold font-mono tabular-nums flex items-center justify-center leading-none">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </span>
              <span
                className={`text-[10px] leading-tight tracking-tight whitespace-nowrap ${
                  active ? 'text-white font-semibold' : 'text-slate-400 font-medium'
                }`}
              >
                {tab.label}
              </span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 w-6 h-[2px] rounded-full bg-gradient-to-r from-[#25F4EE] via-white to-[#FE2C55]"
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

interface MobileMenuSheetProps {
  open: boolean;
  language: AppLanguage;
  user: User;
  profile: UserProfile | null;
  activeSection: PlatformSection;
  automationsCount: number;
  postsCount: number;
  scheduledCount: number;
  replyRulesCount: number;
  runsCount: number;
  onClose: () => void;
  onSelectSection: (section: PlatformSection) => void;
  onLanguageChange: (lang: AppLanguage) => void;
  onOpenAccount: () => void;
  onSignOut: () => void;
}

export function MobileMenuSheet({
  open,
  language,
  user,
  profile,
  activeSection,
  automationsCount,
  postsCount,
  scheduledCount,
  replyRulesCount,
  runsCount,
  onClose,
  onSelectSection,
  onLanguageChange,
  onOpenAccount,
  onSignOut,
}: MobileMenuSheetProps) {
  const t = getTranslations(language);

  const groups: {
    label: string;
    items: { id: PlatformSection; label: string; icon: typeof Home; count?: number }[];
  }[] = [
    {
      label: t.groups.core,
      items: [
        { id: 'core-dashboard', label: t.nav.coreDashboard, icon: Home },
        { id: 'core-projects', label: t.nav.coreProjects, icon: FolderKanban },
        { id: 'core-saas', label: t.nav.coreSaas, icon: Crown },
        { id: 'core-system', label: t.nav.coreSystem, icon: Cpu },
        { id: 'core-logs', label: t.nav.coreLogs, icon: History, count: runsCount },
      ],
    },
    {
      label: t.groups.aiStudio,
      items: [
        { id: 'ai-studio', label: t.nav.aiStudio, icon: Sparkles },
        { id: 'video-studio', label: t.nav.videoStudio, icon: Clapperboard },
      ],
    },
    {
      label: t.groups.automation,
      items: [
        { id: 'auto-pipelines', label: t.nav.automations, icon: Workflow, count: automationsCount },
        { id: 'auto-queue', label: t.nav.queue, icon: Film, count: postsCount },
        { id: 'auto-calendar', label: t.nav.calendar, icon: Calendar, count: scheduledCount },
        { id: 'auto-replies', label: t.nav.replies, icon: MessageSquareText, count: replyRulesCount },
        { id: 'auto-tiktok', label: t.nav.tiktok, icon: Share2 },
        { id: 'auto-monitoring', label: t.nav.monitoring, icon: BarChart3 },
      ],
    },
  ];

  return (
    <AnimatePresence>
      {open && (
        <div className="lg:hidden fixed inset-0 z-50 flex items-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
          />

          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label={language === 'id' ? 'Menu studio' : 'Studio menu'}
            className="relative w-full max-h-[85dvh] flex flex-col bg-[#080c18] border-t border-cyan-500/35 rounded-t-3xl overflow-hidden pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]"
          >
            {/* Drag Handle */}
            <div className="pt-2.5 pb-2 flex items-center justify-center shrink-0">
              <div className="w-10 h-1 rounded-full bg-slate-600" />
            </div>

            {/* Sheet Header: User Profile */}
            <div className="px-4 pb-3 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAccount();
                }}
                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Creator avatar'}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-cyan-400/50 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-slate-800 border border-cyan-400/40 flex items-center justify-center text-sm font-semibold neon-text-gradient shrink-0">
                    {(user.displayName || 'C')[0]}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {profile?.displayName || user.displayName || 'Creator'}
                  </p>
                  <p className="text-xs font-mono text-cyan-300 truncate">
                    {profile?.handle || '@creator'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label={t.common.dismiss}
                className="w-10 h-10 rounded-full bg-slate-900 border border-white/15 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Navigation Rows */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
              {groups.map((group) => (
                <div key={group.label} className="space-y-1">
                  <p className="px-2 pb-1 text-[11px] font-semibold tracking-wider uppercase text-slate-400">
                    {group.label}
                  </p>
                  <div className="rounded-2xl bg-slate-900/60 border border-white/10 divide-y divide-white/5 overflow-hidden">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = activeSection === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onSelectSection(item.id);
                            onClose();
                          }}
                          className={`w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                            active ? 'bg-cyan-500/12 text-white' : 'text-slate-200 hover:bg-slate-800/60'
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <Icon
                              className={`w-5 h-5 shrink-0 ${
                                active ? 'text-[#25F4EE]' : 'text-slate-400'
                              }`}
                            />
                            <span className="text-sm font-medium truncate">{item.label}</span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            {typeof item.count === 'number' && (
                              <span className="text-xs font-mono tabular-nums text-cyan-300">
                                {item.count}
                              </span>
                            )}
                            <ChevronRight className="w-4 h-4 text-slate-500" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Language & Account Actions */}
              <div className="pt-1 space-y-2.5">
                <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl bg-slate-900/60 border border-white/10">
                  <span className="inline-flex items-center gap-2 text-sm text-slate-200">
                    <Globe className="w-4 h-4 text-cyan-300" />
                    <span>{t.languageLabel}</span>
                  </span>
                  <div className="inline-flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-white/10">
                    <button
                      type="button"
                      onClick={() => onLanguageChange('en')}
                      className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                        language === 'en' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400'
                      }`}
                    >
                      EN
                    </button>
                    <button
                      type="button"
                      onClick={() => onLanguageChange('id')}
                      className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                        language === 'id' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400'
                      }`}
                    >
                      ID
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAccount();
                    }}
                    className="min-h-[46px] rounded-xl bg-slate-900 border border-white/15 inline-flex items-center justify-center gap-2 text-xs font-semibold text-cyan-200 cursor-pointer"
                  >
                    <Pencil className="w-4 h-4 text-cyan-300" />
                    <span>{t.account.menuLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSignOut();
                    }}
                    className="min-h-[46px] rounded-xl bg-[#FE2C55]/15 border border-[#FE2C55]/40 inline-flex items-center justify-center gap-2 text-xs font-semibold text-rose-200 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 text-[#FE2C55]" />
                    <span>{t.common.signOut}</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
