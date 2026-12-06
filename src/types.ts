import type { Timestamp } from 'firebase/firestore';

export type AppLanguage = 'en' | 'id';
export type CoverKey = 'studio' | 'product' | 'workflow';
export type TriggerType = 'schedule' | 'trend_alert' | 'comment_keyword';
export type AutomationStatus = 'active' | 'paused' | 'draft';
export type PostStatus = 'draft' | 'scheduled' | 'published' | 'archived';
export type ReplyMatchMode = 'exact' | 'contains';
export type RunActionType = 'ai_generate' | 'webhook_dispatch' | 'reply_draft' | 'tiktok_dispatch';
export type RunOutcome = 'succeeded' | 'failed';
export type TikTokPublishMode = 'direct_post' | 'inbox_draft' | 'webhook_relay';
export type TikTokPrivacyLevel = 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'SELF_ONLY';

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
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AutomationWorkflow {
  id: string;
  ownerId: string;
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
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ReplyRule {
  id: string;
  ownerId: string;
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
  automationId: string;
  automationName: string;
  actionType: RunActionType;
  outcome: RunOutcome;
  summary: string;
  postId?: string;
  createdAt: Timestamp;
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

