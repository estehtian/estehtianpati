import type { Timestamp } from 'firebase/firestore';

export type AppLanguage = 'en' | 'id';
export type CoverKey = 'studio' | 'product' | 'workflow';
export type TriggerType = 'schedule' | 'trend_alert' | 'comment_keyword';
export type AutomationStatus = 'active' | 'paused' | 'draft';
export type PostStatus = 'draft' | 'scheduled' | 'published' | 'archived';
export type ReplyMatchMode = 'exact' | 'contains';
export type RunActionType =
  | 'ai_generate'
  | 'webhook_dispatch'
  | 'reply_draft'
  | 'tiktok_dispatch'
  | 'video_render'
  | 'scheduler_run'
  | 'social_dispatch'
  | 'intelligence_scan';
export type RunOutcome = 'succeeded' | 'failed';
export type TikTokPublishMode = 'direct_post' | 'inbox_draft' | 'webhook_relay';
export type TikTokPrivacyLevel = 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'SELF_ONLY';

export type AiModelRouteId =
  | 'auto'
  | 'gemini-4-hydrogen'
  | 'gemini-helium'
  | 'gemini-3.5-flash-lite';

export type SocialPlatform = 'tiktok' | 'youtube_shorts' | 'instagram_reels' | 'facebook_reels' | 'webhook';
export type SocialChannelStatus = 'connected' | 'pending' | 'paused' | 'error';
export type VideoJobStatus = 'queued' | 'storyboarding' | 'rendering' | 'ready' | 'failed';
export type SchedulerJobStatus = 'active' | 'paused' | 'running' | 'failed' | 'completed';
export type PlanTier = 'free' | 'pro' | 'agency';
export type TeamRole = 'owner' | 'admin' | 'editor' | 'viewer';
export type TeamMemberStatus = 'active' | 'invited' | 'paused';

// Blueprint boundary constants synced with firebase-blueprint.json & firestore.rules
export const LIMITS = {
  NAME_MAX: 120,
  TITLE_MAX: 140,
  NICHE_MAX: 80,
  CADENCE_MAX: 80,
  HOOK_MAX: 280,
  HOOK_STYLE_MAX: 80,
  CTA_MAX: 240,
  WEBHOOK_MAX: 512,
  SCRIPT_MAX: 4000,
  CAPTION_MAX: 1000,
  AUDIO_MAX: 200,
  KEYWORD_MAX: 64,
  PUBLIC_REPLY_MAX: 300,
  DM_FOLLOWUP_MAX: 1000,
  HANDLE_MAX: 64,
  TIMEZONE_MAX: 64,
  HOOK_VARIANTS_MAX: 5,
  VISUAL_CUES_MAX: 12,
  HASHTAGS_MAX: 15,
  DURATION_MIN: 5,
  DURATION_MAX: 600,
  EMAIL_MAX: 256,
  CRON_MAX: 80,
  NOTES_MAX: 600,
  SCENES_MAX: 12,
  SUMMARY_MAX: 400,
} as const;

export const COVER_ASSETS: Record<CoverKey, { label: string; src: string; alt: string }> = {
  studio: {
    label: 'Creator Desk Rig',
    src: '/src/assets/images/tiktok_frame_studio_1796111667646.jpg',
    alt: 'Creator filming a vertical short-form video at a sunlit minimalist desk studio',
  },
  product: {
    label: 'Product Showcase',
    src: '/src/assets/images/tiktok_frame_product_1796111668120.jpg',
    alt: 'Studio close-up of matte audio gear on a pale limestone surface',
  },
  workflow: {
    label: 'Editorial Loft',
    src: '/src/assets/images/tiktok_frame_workflow_1796111668459.jpg',
    alt: 'Creative director reviewing short-form video storyboards in a loft workspace',
  },
};

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  handle?: string;
  defaultTimezone: string;
  preferredLanguage?: AppLanguage;
  defaultDurationSec?: number;
  defaultHookStyle?: string;
  defaultWebhookUrl?: string;
  tiktokPublishMode?: TikTokPublishMode;
  tiktokPrivacyLevel?: TikTokPrivacyLevel;
  tiktokAllowDuet?: boolean;
  tiktokAllowStitch?: boolean;
  tiktokAllowComments?: boolean;
  planTier?: PlanTier;
  activeProjectId?: string;
  preferredAiModel?: AiModelRouteId;
  aiMonthlyCalls?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StudioProject {
  id: string;
  ownerId: string;
  name: string;
  handle: string;
  niche: string;
  defaultLanguage: AppLanguage;
  coverKey: CoverKey;
  accentColor: 'cyan' | 'rose' | 'emerald' | 'amber';
  status: 'active' | 'archived';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AutomationWorkflow {
  id: string;
  ownerId: string;
  projectId?: string;
  name: string;
  niche: string;
  triggerType: TriggerType;
  cadenceLabel: string;
  targetDurationSec: number;
  hookStyle: string;
  ctaTemplate: string;
  webhookUrl?: string;
  coverKey: CoverKey;
  status: AutomationStatus;
  runCount: number;
  lastRunAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TikTokPost {
  id: string;
  ownerId: string;
  projectId?: string;
  automationId?: string;
  title: string;
  niche: string;
  hook: string;
  hookVariants: string[];
  scriptBody: string;
  visualCues: string[];
  caption: string;
  hashtags: string[];
  audioDirection: string;
  durationSec: number;
  scheduledFor?: string;
  coverKey: CoverKey;
  status: PostStatus;
  viralScore?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ReplyRule {
  id: string;
  ownerId: string;
  projectId?: string;
  keyword: string;
  matchMode: ReplyMatchMode;
  publicReply: string;
  dmFollowUp: string;
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AutomationRun {
  id: string;
  ownerId: string;
  projectId?: string;
  automationId: string;
  automationName: string;
  actionType: RunActionType;
  outcome: RunOutcome;
  summary: string;
  postId?: string;
  createdAt: Timestamp;
}

export interface VideoSceneItem {
  index: number;
  startSec: number;
  endSec: number;
  headline: string;
  voiceover: string;
  visualPrompt: string;
  onScreenText: string;
}

export interface VideoProductionJob {
  id: string;
  ownerId: string;
  projectId?: string;
  postId?: string;
  title: string;
  aspectRatio: '9:16' | '1:1' | '16:9';
  coverKey: CoverKey;
  durationSec: number;
  stylePreset: string;
  status: VideoJobStatus;
  sceneCount: number;
  subtitleFormat: 'srt' | 'vtt';
  notes?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SocialChannel {
  id: string;
  ownerId: string;
  projectId?: string;
  platform: SocialPlatform;
  accountName: string;
  handle: string;
  webhookUrl?: string;
  defaultPrivacy: TikTokPrivacyLevel;
  autoHashtags: boolean;
  status: SocialChannelStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ScheduledJob {
  id: string;
  ownerId: string;
  projectId?: string;
  postId?: string;
  name: string;
  platform: SocialPlatform;
  cadenceExpr: string;
  intervalMinutes: number;
  timezone: string;
  webhookUrl?: string;
  maxRetries: number;
  retryCount: number;
  status: SchedulerJobStatus;
  lastOutcome?: string;
  nextRunAtIso?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TeamMember {
  id: string;
  ownerId: string;
  email: string;
  displayName: string;
  role: TeamRole;
  status: TeamMemberStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface GeneratedPostDraft {
  title: string;
  hook: string;
  hookVariants: string[];
  scriptBody: string;
  visualCues: string[];
  caption: string;
  hashtags: string[];
  audioDirection: string;
  durationSec: number;
}

export interface GeneratedIdeaConcept {
  title: string;
  formatAngle: string;
  hook: string;
  visualConcept: string;
  caption: string;
  hashtags: string[];
  durationSec: number;
}

export interface TikTokAuthStatus {
  configured: boolean;
  connected: boolean;
  profile: {
    displayName: string;
    username: string;
    avatarUrl: string;
    scopeCount: number;
    expiresAt: number;
  } | null;
}

export interface AiProviderStatus {
  id: string;
  label: string;
  configured: boolean;
  isDefault: boolean;
  models: string[];
  role: string;
}

export interface ContentIntelligenceResult {
  overallScore: number;
  scores: {
    hookStrength: number;
    retentionPacing: number;
    curiosityGap: number;
    ctaClarity: number;
    seoDiscovery: number;
  };
  sentiment: string;
  summary: string;
  strengths: string[];
  risks: string[];
  hashtagClusters: {
    broad: string[];
    niche: string[];
    longTail: string[];
  };
  improvedHooks: { angle: string; hook: string; reason: string }[];
  bestPostingSlots: string[];
  providerUsed?: string;
  latencyMs?: number;
}

export interface AnalyticsInsightsResult {
  executiveSummary: string;
  topOpportunities: string[];
  bestPostingWindows: string[];
  recommendedFormats: string[];
  riskAlerts: string[];
  providerUsed?: string;
  latencyMs?: number;
}
