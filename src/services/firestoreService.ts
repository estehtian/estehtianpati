import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  LIMITS,
  type AiModelRouteId,
  type AppLanguage,
  type AutomationRun,
  type AutomationStatus,
  type AutomationWorkflow,
  type CoverKey,
  type PlanTier,
  type PostStatus,
  type ReplyMatchMode,
  type ReplyRule,
  type RunActionType,
  type RunOutcome,
  type ScheduledJob,
  type SchedulerJobStatus,
  type SocialChannel,
  type SocialChannelStatus,
  type SocialPlatform,
  type StudioProject,
  type TeamMember,
  type TeamMemberStatus,
  type TeamRole,
  type TikTokPost,
  type TikTokPrivacyLevel,
  type TriggerType,
  type UserProfile,
  type VideoJobStatus,
  type VideoProductionJob,
} from '../types';

function clampString(val: unknown, max: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, max);
}

function clampMinMaxString(val: unknown, min: number, max: number, fallback: string): string {
  const cleaned = clampString(val, max, fallback);
  return cleaned.length >= min ? cleaned : fallback.slice(0, max);
}

function sanitizeHttpsUrl(val: unknown, max = 512): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim().slice(0, max);
  if (!trimmed) return '';
  return /^https:\/\/[^\s]+$/.test(trimmed) ? trimmed : '';
}

function sanitizeScheduleSlot(val: unknown): string {
  const cleaned = clampString(val, 40);
  if (!cleaned) return '';
  return /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/.test(cleaned) ? cleaned : '';
}

function sanitizeDocId(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim().slice(0, 128);
  if (!trimmed) return undefined;
  return /^[a-zA-Z0-9_\-]+$/.test(trimmed) ? trimmed : undefined;
}

function clampStringArray(val: unknown, maxItems: number, maxItemLen = 280): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim().slice(0, maxItemLen) : ''))
    .filter(Boolean)
    .slice(0, maxItems);
}

function sanitizeEmail(val: unknown, fallback: string): string {
  const cleaned = clampString(val, LIMITS.EMAIL_MAX, fallback);
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleaned) ? cleaned : fallback;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Los_Angeles';
    const safePhoto = sanitizeHttpsUrl(user.photoURL, 512);
    const payload = {
      uid: user.uid,
      email: sanitizeEmail(user.email, `${user.uid}@user.local`),
      displayName: clampMinMaxString(user.displayName || 'Creator', 1, LIMITS.NAME_MAX, 'Creator'),
      ...(safePhoto ? { photoURL: safePhoto } : {}),
      handle: `@${clampString((user.displayName || 'creator').toLowerCase().replace(/[^a-z0-9]/g, ''), 24) || 'creator'}`,
      defaultTimezone: clampMinMaxString(timezone, 1, LIMITS.TIMEZONE_MAX, 'UTC'),
      planTier: 'free' as PlanTier,
      preferredAiModel: 'auto' as AiModelRouteId,
      aiMonthlyCalls: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    const created = await getDoc(ref);
    return created.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileSettings(
  userId: string,
  updates: {
    displayName: string;
    handle: string;
    defaultTimezone: string;
    preferredLanguage?: AppLanguage;
    defaultDurationSec?: number;
    defaultHookStyle?: string;
    defaultWebhookUrl?: string;
    tiktokPublishMode?: 'direct_post' | 'inbox_draft' | 'webhook_relay';
    tiktokPrivacyLevel?: TikTokPrivacyLevel;
    tiktokAllowDuet?: boolean;
    tiktokAllowStitch?: boolean;
    tiktokAllowComments?: boolean;
    planTier?: PlanTier;
    activeProjectId?: string;
    preferredAiModel?: AiModelRouteId;
  },
): Promise<void> {
  const path = `users/${userId}`;
  const cleanActiveProj =
    updates.activeProjectId !== undefined
      ? updates.activeProjectId === ''
        ? ''
        : sanitizeDocId(updates.activeProjectId)
      : undefined;
  try {
    await updateDoc(doc(db, 'users', userId), {
      displayName: clampMinMaxString(updates.displayName, 1, LIMITS.NAME_MAX, 'Creator'),
      handle: clampString(updates.handle, LIMITS.HANDLE_MAX, '@creator'),
      defaultTimezone: clampMinMaxString(updates.defaultTimezone, 1, LIMITS.TIMEZONE_MAX, 'UTC'),
      ...(updates.preferredLanguage ? { preferredLanguage: updates.preferredLanguage } : {}),
      ...(updates.defaultDurationSec !== undefined
        ? {
            defaultDurationSec: Math.min(
              Math.max(Math.round(updates.defaultDurationSec), LIMITS.DURATION_MIN),
              LIMITS.DURATION_MAX,
            ),
          }
        : {}),
      ...(updates.defaultHookStyle !== undefined
        ? { defaultHookStyle: clampString(updates.defaultHookStyle, LIMITS.HOOK_STYLE_MAX) }
        : {}),
      ...(updates.defaultWebhookUrl !== undefined
        ? { defaultWebhookUrl: sanitizeHttpsUrl(updates.defaultWebhookUrl, LIMITS.WEBHOOK_MAX) }
        : {}),
      ...(updates.tiktokPublishMode ? { tiktokPublishMode: updates.tiktokPublishMode } : {}),
      ...(updates.tiktokPrivacyLevel ? { tiktokPrivacyLevel: updates.tiktokPrivacyLevel } : {}),
      ...(typeof updates.tiktokAllowDuet === 'boolean' ? { tiktokAllowDuet: updates.tiktokAllowDuet } : {}),
      ...(typeof updates.tiktokAllowStitch === 'boolean' ? { tiktokAllowStitch: updates.tiktokAllowStitch } : {}),
      ...(typeof updates.tiktokAllowComments === 'boolean' ? { tiktokAllowComments: updates.tiktokAllowComments } : {}),
      ...(updates.planTier ? { planTier: updates.planTier } : {}),
      ...(cleanActiveProj !== undefined ? { activeProjectId: cleanActiveProj } : {}),
      ...(updates.preferredAiModel ? { preferredAiModel: updates.preferredAiModel } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementUserAiUsage(userId: string): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      aiMonthlyCalls: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking usage meter
  }
}

// --- Subscriptions (all bounded with limit() for quota efficiency) ---
export function subscribeProjects(
  userId: string,
  onData: (items: StudioProject[]) => void,
): Unsubscribe {
  const path = `users/${userId}/projects`;
  const q = query(
    collection(db, 'users', userId, 'projects'),
    where('ownerId', '==', userId),
    orderBy('updatedAt', 'desc'),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudioProject, 'id'>) })));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeAutomations(
  userId: string,
  onData: (items: AutomationWorkflow[]) => void,
): Unsubscribe {
  const path = `users/${userId}/automations`;
  const q = query(
    collection(db, 'users', userId, 'automations'),
    where('ownerId', '==', userId),
    orderBy('updatedAt', 'desc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AutomationWorkflow, 'id'>) }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribePosts(
  userId: string,
  onData: (items: TikTokPost[]) => void,
): Unsubscribe {
  const path = `users/${userId}/posts`;
  const q = query(
    collection(db, 'users', userId, 'posts'),
    where('ownerId', '==', userId),
    orderBy('updatedAt', 'desc'),
    limit(150),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TikTokPost, 'id'>) }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeReplyRules(
  userId: string,
  onData: (items: ReplyRule[]) => void,
): Unsubscribe {
  const path = `users/${userId}/replyRules`;
  const q = query(
    collection(db, 'users', userId, 'replyRules'),
    where('ownerId', '==', userId),
    orderBy('updatedAt', 'desc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReplyRule, 'id'>) }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeRuns(
  userId: string,
  onData: (items: AutomationRun[]) => void,
): Unsubscribe {
  const path = `users/${userId}/runs`;
  const q = query(
    collection(db, 'users', userId, 'runs'),
    where('ownerId', '==', userId),
    orderBy('createdAt', 'desc'),
    limit(200),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AutomationRun, 'id'>) }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeVideoJobs(
  userId: string,
  onData: (items: VideoProductionJob[]) => void,
): Unsubscribe {
  const path = `users/${userId}/videoJobs`;
  const q = query(
    collection(db, 'users', userId, 'videoJobs'),
    where('ownerId', '==', userId),
    orderBy('updatedAt', 'desc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VideoProductionJob, 'id'>) })));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeSocialChannels(
  userId: string,
  onData: (items: SocialChannel[]) => void,
): Unsubscribe {
  const path = `users/${userId}/socialChannels`;
  const q = query(
    collection(db, 'users', userId, 'socialChannels'),
    where('ownerId', '==', userId),
    orderBy('updatedAt', 'desc'),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SocialChannel, 'id'>) })));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeScheduledJobs(
  userId: string,
  onData: (items: ScheduledJob[]) => void,
): Unsubscribe {
  const path = `users/${userId}/scheduledJobs`;
  const q = query(
    collection(db, 'users', userId, 'scheduledJobs'),
    where('ownerId', '==', userId),
    orderBy('updatedAt', 'desc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ScheduledJob, 'id'>) })));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeTeamMembers(
  userId: string,
  onData: (items: TeamMember[]) => void,
): Unsubscribe {
  const path = `users/${userId}/teamMembers`;
  const q = query(
    collection(db, 'users', userId, 'teamMembers'),
    where('ownerId', '==', userId),
    orderBy('updatedAt', 'desc'),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeamMember, 'id'>) })));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

// --- Studio Projects CRUD ---
export async function createProject(
  userId: string,
  input: {
    name: string;
    handle: string;
    niche: string;
    defaultLanguage: AppLanguage;
    coverKey: CoverKey;
    accentColor: 'cyan' | 'rose' | 'emerald' | 'amber';
  },
): Promise<string> {
  const ref = doc(collection(db, 'users', userId, 'projects'));
  const path = `users/${userId}/projects/${ref.id}`;
  try {
    await setDoc(ref, {
      ownerId: userId,
      name: clampMinMaxString(input.name, 2, LIMITS.NAME_MAX, 'Studio Project'),
      handle: clampString(input.handle, LIMITS.HANDLE_MAX, '@creator'),
      niche: clampMinMaxString(input.niche, 2, LIMITS.NICHE_MAX, 'General'),
      defaultLanguage: input.defaultLanguage,
      coverKey: input.coverKey,
      accentColor: input.accentColor,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProject(
  userId: string,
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
): Promise<void> {
  const path = `users/${userId}/projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'projects', projectId), {
      name: clampMinMaxString(input.name, 2, LIMITS.NAME_MAX, 'Studio Project'),
      handle: clampString(input.handle, LIMITS.HANDLE_MAX, '@creator'),
      niche: clampMinMaxString(input.niche, 2, LIMITS.NICHE_MAX, 'General'),
      defaultLanguage: input.defaultLanguage,
      coverKey: input.coverKey,
      accentColor: input.accentColor,
      status: input.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProject(userId: string, projectId: string): Promise<void> {
  const path = `users/${userId}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Automations CRUD ---
export async function createAutomation(
  userId: string,
  input: {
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
  },
): Promise<string> {
  const ref = doc(collection(db, 'users', userId, 'automations'));
  const path = `users/${userId}/automations/${ref.id}`;
  const cleanWebhook = sanitizeHttpsUrl(input.webhookUrl, LIMITS.WEBHOOK_MAX);
  const cleanProj = sanitizeDocId(input.projectId);
  try {
    await setDoc(ref, {
      ownerId: userId,
      ...(cleanProj ? { projectId: cleanProj } : {}),
      name: clampMinMaxString(input.name, 2, LIMITS.NAME_MAX, 'Pipeline'),
      niche: clampMinMaxString(input.niche, 2, LIMITS.NICHE_MAX, 'General'),
      triggerType: input.triggerType,
      cadenceLabel: clampMinMaxString(input.cadenceLabel, 1, LIMITS.CADENCE_MAX, 'On Demand'),
      targetDurationSec: Math.min(Math.max(Math.round(input.targetDurationSec), LIMITS.DURATION_MIN), LIMITS.DURATION_MAX),
      hookStyle: clampMinMaxString(input.hookStyle, 2, LIMITS.HOOK_STYLE_MAX, 'Visual Proof First'),
      ctaTemplate: clampString(input.ctaTemplate, LIMITS.CTA_MAX),
      ...(cleanWebhook ? { webhookUrl: cleanWebhook } : {}),
      coverKey: input.coverKey,
      status: input.status,
      runCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAutomation(
  userId: string,
  automationId: string,
  input: {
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
  },
): Promise<void> {
  const path = `users/${userId}/automations/${automationId}`;
  const cleanWebhook = sanitizeHttpsUrl(input.webhookUrl, LIMITS.WEBHOOK_MAX);
  try {
    await updateDoc(doc(db, 'users', userId, 'automations', automationId), {
      name: clampMinMaxString(input.name, 2, LIMITS.NAME_MAX, 'Pipeline'),
      niche: clampMinMaxString(input.niche, 2, LIMITS.NICHE_MAX, 'General'),
      triggerType: input.triggerType,
      cadenceLabel: clampMinMaxString(input.cadenceLabel, 1, LIMITS.CADENCE_MAX, 'On Demand'),
      targetDurationSec: Math.min(Math.max(Math.round(input.targetDurationSec), LIMITS.DURATION_MIN), LIMITS.DURATION_MAX),
      hookStyle: clampMinMaxString(input.hookStyle, 2, LIMITS.HOOK_STYLE_MAX, 'Visual Proof First'),
      ctaTemplate: clampString(input.ctaTemplate, LIMITS.CTA_MAX),
      webhookUrl: cleanWebhook,
      coverKey: input.coverKey,
      status: input.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleAutomationStatus(
  userId: string,
  automationId: string,
  nextStatus: AutomationStatus,
): Promise<void> {
  const path = `users/${userId}/automations/${automationId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'automations', automationId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordAutomationExecution(
  userId: string,
  automationId: string,
): Promise<void> {
  const path = `users/${userId}/automations/${automationId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'automations', automationId), {
      runCount: increment(1),
      lastRunAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAutomation(userId: string, automationId: string): Promise<void> {
  const path = `users/${userId}/automations/${automationId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'automations', automationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Posts CRUD ---
export async function createPost(
  userId: string,
  input: {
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
  },
): Promise<string> {
  const ref = doc(collection(db, 'users', userId, 'posts'));
  const path = `users/${userId}/posts/${ref.id}`;
  const cleanSchedule = sanitizeScheduleSlot(input.scheduledFor);
  const cleanProj = sanitizeDocId(input.projectId);
  const cleanAuto = sanitizeDocId(input.automationId);
  try {
    await setDoc(ref, {
      ownerId: userId,
      ...(cleanProj ? { projectId: cleanProj } : {}),
      ...(cleanAuto ? { automationId: cleanAuto } : {}),
      title: clampMinMaxString(input.title, 2, LIMITS.TITLE_MAX, 'Untitled Script'),
      niche: clampMinMaxString(input.niche, 2, LIMITS.NICHE_MAX, 'General'),
      hook: clampMinMaxString(input.hook, 2, LIMITS.HOOK_MAX, 'Opening hook'),
      hookVariants: clampStringArray(input.hookVariants, LIMITS.HOOK_VARIANTS_MAX, LIMITS.HOOK_MAX),
      scriptBody: clampMinMaxString(input.scriptBody, 5, LIMITS.SCRIPT_MAX, 'Script body'),
      visualCues: clampStringArray(input.visualCues, LIMITS.VISUAL_CUES_MAX, 280),
      caption: clampString(input.caption, LIMITS.CAPTION_MAX),
      hashtags: clampStringArray(input.hashtags, LIMITS.HASHTAGS_MAX, 60),
      audioDirection: clampString(input.audioDirection, LIMITS.AUDIO_MAX),
      durationSec: Math.min(Math.max(Math.round(input.durationSec), LIMITS.DURATION_MIN), LIMITS.DURATION_MAX),
      ...(cleanSchedule ? { scheduledFor: cleanSchedule } : {}),
      coverKey: input.coverKey,
      status: input.status,
      ...(typeof input.viralScore === 'number'
        ? { viralScore: Math.min(Math.max(Math.round(input.viralScore), 0), 100) }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePost(
  userId: string,
  postId: string,
  input: {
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
  },
): Promise<void> {
  const path = `users/${userId}/posts/${postId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'posts', postId), {
      title: clampMinMaxString(input.title, 2, LIMITS.TITLE_MAX, 'Untitled Script'),
      niche: clampMinMaxString(input.niche, 2, LIMITS.NICHE_MAX, 'General'),
      hook: clampMinMaxString(input.hook, 2, LIMITS.HOOK_MAX, 'Opening hook'),
      hookVariants: clampStringArray(input.hookVariants, LIMITS.HOOK_VARIANTS_MAX, LIMITS.HOOK_MAX),
      scriptBody: clampMinMaxString(input.scriptBody, 5, LIMITS.SCRIPT_MAX, 'Script body'),
      visualCues: clampStringArray(input.visualCues, LIMITS.VISUAL_CUES_MAX, 280),
      caption: clampString(input.caption, LIMITS.CAPTION_MAX),
      hashtags: clampStringArray(input.hashtags, LIMITS.HASHTAGS_MAX, 60),
      audioDirection: clampString(input.audioDirection, LIMITS.AUDIO_MAX),
      durationSec: Math.min(Math.max(Math.round(input.durationSec), LIMITS.DURATION_MIN), LIMITS.DURATION_MAX),
      scheduledFor: sanitizeScheduleSlot(input.scheduledFor),
      coverKey: input.coverKey,
      status: input.status,
      ...(typeof input.viralScore === 'number'
        ? { viralScore: Math.min(Math.max(Math.round(input.viralScore), 0), 100) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePostViralScore(
  userId: string,
  postId: string,
  viralScore: number,
): Promise<void> {
  const path = `users/${userId}/posts/${postId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'posts', postId), {
      viralScore: Math.min(Math.max(Math.round(viralScore), 0), 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePostStatus(
  userId: string,
  postId: string,
  status: PostStatus,
  scheduledFor?: string,
): Promise<void> {
  const path = `users/${userId}/posts/${postId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'posts', postId), {
      status,
      ...(scheduledFor !== undefined ? { scheduledFor: sanitizeScheduleSlot(scheduledFor) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePost(userId: string, postId: string): Promise<void> {
  const path = `users/${userId}/posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'posts', postId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Reply Rules CRUD ---
export async function createReplyRule(
  userId: string,
  input: {
    projectId?: string;
    keyword: string;
    matchMode: ReplyMatchMode;
    publicReply: string;
    dmFollowUp: string;
    isActive: boolean;
  },
): Promise<string> {
  const ref = doc(collection(db, 'users', userId, 'replyRules'));
  const path = `users/${userId}/replyRules/${ref.id}`;
  const cleanProj = sanitizeDocId(input.projectId);
  try {
    await setDoc(ref, {
      ownerId: userId,
      ...(cleanProj ? { projectId: cleanProj } : {}),
      keyword: clampMinMaxString(input.keyword, 1, LIMITS.KEYWORD_MAX, 'INFO'),
      matchMode: input.matchMode,
      publicReply: clampMinMaxString(input.publicReply, 1, LIMITS.PUBLIC_REPLY_MAX, 'Thanks!'),
      dmFollowUp: clampString(input.dmFollowUp, LIMITS.DM_FOLLOWUP_MAX),
      isActive: Boolean(input.isActive),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleReplyRule(
  userId: string,
  ruleId: string,
  isActive: boolean,
): Promise<void> {
  const path = `users/${userId}/replyRules/${ruleId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'replyRules', ruleId), {
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReplyRule(userId: string, ruleId: string): Promise<void> {
  const path = `users/${userId}/replyRules/${ruleId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'replyRules', ruleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Automation Run Logs ---
export async function logAutomationRun(
  userId: string,
  input: {
    projectId?: string;
    automationId: string;
    automationName: string;
    actionType: RunActionType;
    outcome: RunOutcome;
    summary: string;
    postId?: string;
  },
): Promise<void> {
  const ref = doc(collection(db, 'users', userId, 'runs'));
  const path = `users/${userId}/runs/${ref.id}`;
  const cleanProj = sanitizeDocId(input.projectId);
  const cleanPostId = sanitizeDocId(input.postId);
  const cleanAutoId = sanitizeDocId(input.automationId) || 'manual';
  try {
    await setDoc(ref, {
      ownerId: userId,
      ...(cleanProj ? { projectId: cleanProj } : {}),
      automationId: cleanAutoId,
      automationName: clampMinMaxString(input.automationName, 1, LIMITS.NAME_MAX, 'Studio Run'),
      actionType: input.actionType,
      outcome: input.outcome,
      summary: clampMinMaxString(input.summary, 1, LIMITS.SUMMARY_MAX, 'Completed'),
      ...(cleanPostId ? { postId: cleanPostId } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// --- Video Production Jobs CRUD ---
export async function createVideoJob(
  userId: string,
  input: {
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
  },
): Promise<string> {
  const ref = doc(collection(db, 'users', userId, 'videoJobs'));
  const path = `users/${userId}/videoJobs/${ref.id}`;
  const cleanProj = sanitizeDocId(input.projectId);
  const cleanPost = sanitizeDocId(input.postId);
  try {
    await setDoc(ref, {
      ownerId: userId,
      ...(cleanProj ? { projectId: cleanProj } : {}),
      ...(cleanPost ? { postId: cleanPost } : {}),
      title: clampMinMaxString(input.title, 2, LIMITS.TITLE_MAX, 'Video Render'),
      aspectRatio: input.aspectRatio,
      coverKey: input.coverKey,
      durationSec: Math.min(Math.max(Math.round(input.durationSec), LIMITS.DURATION_MIN), LIMITS.DURATION_MAX),
      stylePreset: clampMinMaxString(input.stylePreset, 2, 80, 'Neon Kinetic'),
      status: input.status,
      sceneCount: Math.min(Math.max(Math.round(input.sceneCount), 0), LIMITS.SCENES_MAX),
      subtitleFormat: input.subtitleFormat,
      ...(input.notes ? { notes: clampString(input.notes, LIMITS.NOTES_MAX) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVideoJobStatus(
  userId: string,
  jobId: string,
  status: VideoJobStatus,
  notes?: string,
): Promise<void> {
  const path = `users/${userId}/videoJobs/${jobId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'videoJobs', jobId), {
      status,
      ...(notes !== undefined ? { notes: clampString(notes, LIMITS.NOTES_MAX) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVideoJob(userId: string, jobId: string): Promise<void> {
  const path = `users/${userId}/videoJobs/${jobId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'videoJobs', jobId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Social Channels CRUD ---
export async function createSocialChannel(
  userId: string,
  input: {
    projectId?: string;
    platform: SocialPlatform;
    accountName: string;
    handle: string;
    webhookUrl?: string;
    defaultPrivacy: TikTokPrivacyLevel;
    autoHashtags: boolean;
    status: SocialChannelStatus;
  },
): Promise<string> {
  const ref = doc(collection(db, 'users', userId, 'socialChannels'));
  const path = `users/${userId}/socialChannels/${ref.id}`;
  const cleanProj = sanitizeDocId(input.projectId);
  const cleanWebhook = sanitizeHttpsUrl(input.webhookUrl, LIMITS.WEBHOOK_MAX);
  try {
    await setDoc(ref, {
      ownerId: userId,
      ...(cleanProj ? { projectId: cleanProj } : {}),
      platform: input.platform,
      accountName: clampMinMaxString(input.accountName, 2, LIMITS.NAME_MAX, 'Channel'),
      handle: clampString(input.handle, LIMITS.HANDLE_MAX, '@channel'),
      ...(cleanWebhook ? { webhookUrl: cleanWebhook } : {}),
      defaultPrivacy: input.defaultPrivacy,
      autoHashtags: Boolean(input.autoHashtags),
      status: input.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSocialChannelStatus(
  userId: string,
  channelId: string,
  status: SocialChannelStatus,
): Promise<void> {
  const path = `users/${userId}/socialChannels/${channelId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'socialChannels', channelId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSocialChannel(userId: string, channelId: string): Promise<void> {
  const path = `users/${userId}/socialChannels/${channelId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'socialChannels', channelId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Server-side Scheduled Jobs CRUD ---
export async function createScheduledJob(
  userId: string,
  input: {
    projectId?: string;
    postId?: string;
    name: string;
    platform: SocialPlatform;
    cadenceExpr: string;
    intervalMinutes: number;
    timezone: string;
    webhookUrl?: string;
    maxRetries: number;
    status: SchedulerJobStatus;
    nextRunAtIso?: string;
  },
): Promise<string> {
  const ref = doc(collection(db, 'users', userId, 'scheduledJobs'));
  const path = `users/${userId}/scheduledJobs/${ref.id}`;
  const cleanProj = sanitizeDocId(input.projectId);
  const cleanPost = sanitizeDocId(input.postId);
  const cleanWebhook = sanitizeHttpsUrl(input.webhookUrl, LIMITS.WEBHOOK_MAX);
  try {
    await setDoc(ref, {
      ownerId: userId,
      ...(cleanProj ? { projectId: cleanProj } : {}),
      ...(cleanPost ? { postId: cleanPost } : {}),
      name: clampMinMaxString(input.name, 2, LIMITS.NAME_MAX, 'Scheduled Publish'),
      platform: input.platform,
      cadenceExpr: clampMinMaxString(input.cadenceExpr, 1, LIMITS.CRON_MAX, 'Daily 09:00'),
      intervalMinutes: Math.min(Math.max(Math.round(input.intervalMinutes), 1), 43200),
      timezone: clampMinMaxString(input.timezone, 1, LIMITS.TIMEZONE_MAX, 'Asia/Jakarta'),
      ...(cleanWebhook ? { webhookUrl: cleanWebhook } : {}),
      maxRetries: Math.min(Math.max(Math.round(input.maxRetries), 0), 10),
      retryCount: 0,
      status: input.status,
      ...(input.nextRunAtIso ? { nextRunAtIso: clampString(input.nextRunAtIso, 40) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateScheduledJobState(
  userId: string,
  jobId: string,
  updates: {
    status: SchedulerJobStatus;
    retryCount: number;
    lastOutcome?: string;
    nextRunAtIso?: string;
  },
): Promise<void> {
  const path = `users/${userId}/scheduledJobs/${jobId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'scheduledJobs', jobId), {
      status: updates.status,
      retryCount: Math.min(Math.max(Math.round(updates.retryCount), 0), 100),
      ...(updates.lastOutcome !== undefined ? { lastOutcome: clampString(updates.lastOutcome, 400) } : {}),
      ...(updates.nextRunAtIso !== undefined ? { nextRunAtIso: clampString(updates.nextRunAtIso, 40) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteScheduledJob(userId: string, jobId: string): Promise<void> {
  const path = `users/${userId}/scheduledJobs/${jobId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'scheduledJobs', jobId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- SaaS Team Members CRUD ---
export async function createTeamMember(
  userId: string,
  input: {
    email: string;
    displayName: string;
    role: TeamRole;
    status: TeamMemberStatus;
  },
): Promise<string> {
  const ref = doc(collection(db, 'users', userId, 'teamMembers'));
  const path = `users/${userId}/teamMembers/${ref.id}`;
  try {
    await setDoc(ref, {
      ownerId: userId,
      email: sanitizeEmail(input.email, 'member@example.com'),
      displayName: clampMinMaxString(input.displayName, 1, LIMITS.NAME_MAX, 'Team Member'),
      role: input.role,
      status: input.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTeamMemberRole(
  userId: string,
  memberId: string,
  role: TeamRole,
  status: TeamMemberStatus,
): Promise<void> {
  const path = `users/${userId}/teamMembers/${memberId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'teamMembers', memberId), {
      role,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeamMember(userId: string, memberId: string): Promise<void> {
  const path = `users/${userId}/teamMembers/${memberId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'teamMembers', memberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Safe Owner-Scoped Workspace Cleanup (for Secure Account Management) ---
export async function clearUserSubcollection(
  userId: string,
  subcollection:
    | 'automations'
    | 'posts'
    | 'replyRules'
    | 'runs'
    | 'videoJobs'
    | 'scheduledJobs'
    | 'socialChannels',
): Promise<number> {
  const path = `users/${userId}/${subcollection}`;
  try {
    const q = query(
      collection(db, 'users', userId, subcollection),
      where('ownerId', '==', userId),
      limit(100),
    );
    const snap = await getDocs(q);
    if (snap.empty) return 0;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedStarterWorkspace(
  userId: string,
  language: AppLanguage = 'en',
  projectId?: string,
): Promise<void> {
  if (language === 'id') {
    await createAutomation(userId, {
      projectId,
      name: 'Bedah Produk Harian',
      niche: 'Perlengkapan Kreator & Teknologi',
      triggerType: 'schedule',
      cadenceLabel: 'Sen, Rab, Jum · 09:00',
      targetDurationSec: 35,
      hookStyle: 'Visual Proof First',
      ctaTemplate: 'Komentar RIG untuk daftar perlengkapan meja.',
      coverKey: 'product',
      status: 'active',
    });
    await createAutomation(userId, {
      projectId,
      name: 'Panduan Alur Studio',
      niche: 'Produksi Video Pendek',
      triggerType: 'schedule',
      cadenceLabel: 'Sel, Kam · 17:30',
      targetDurationSec: 45,
      hookStyle: '3-Step Framework',
      ctaTemplate: 'Simpan checklist pencahayaan ini sebelum syuting berikutnya.',
      coverKey: 'studio',
      status: 'active',
    });
    await createAutomation(userId, {
      projectId,
      name: 'Penjawab Komentar ke Naskah',
      niche: 'Tanya Jawab Audiens',
      triggerType: 'comment_keyword',
      cadenceLabel: 'Saat Kata Kunci Cocok',
      targetDurationSec: 25,
      hookStyle: 'Contrarian Question',
      ctaTemplate: 'Tulis kendala editing kamu di kolom komentar.',
      coverKey: 'workflow',
      status: 'paused',
    });
    await createReplyRule(userId, {
      projectId,
      keyword: 'RIG',
      matchMode: 'contains',
      publicReply: 'Daftar lengkap perlengkapan studio sudah kami kirim ke DM kamu.',
      dmFollowUp: 'Berikut rincian lampu, mikrofon, dan tripod vertikal yang dipakai di video hari ini.',
      isActive: true,
    });
    return;
  }

  await createAutomation(userId, {
    projectId,
    name: 'Daily Product Breakdown',
    niche: 'Creator Gear & Tech',
    triggerType: 'schedule',
    cadenceLabel: 'Mon, Wed, Fri · 09:00',
    targetDurationSec: 35,
    hookStyle: 'Visual Proof First',
    ctaTemplate: 'Comment RIG for the desk setup list.',
    coverKey: 'product',
    status: 'active',
  });
  await createAutomation(userId, {
    projectId,
    name: 'Studio Workflow Walkthrough',
    niche: 'Short-Form Production',
    triggerType: 'schedule',
    cadenceLabel: 'Tue, Thu · 17:30',
    targetDurationSec: 45,
    hookStyle: '3-Step Framework',
    ctaTemplate: 'Save this lighting checklist before your next shoot.',
    coverKey: 'studio',
    status: 'active',
  });
  await createAutomation(userId, {
    projectId,
    name: 'Comment-to-Script Responder',
    niche: 'Audience Q&A',
    triggerType: 'comment_keyword',
    cadenceLabel: 'On Keyword Match',
    targetDurationSec: 25,
    hookStyle: 'Contrarian Question',
    ctaTemplate: 'Drop your editing bottleneck below.',
    coverKey: 'workflow',
    status: 'paused',
  });
  await createReplyRule(userId, {
    projectId,
    keyword: 'RIG',
    matchMode: 'contains',
    publicReply: 'Sent the full studio desk gear breakdown to your messages.',
    dmFollowUp: 'Here is our exact lighting, mic, and vertical tripod rig list used in today’s reel.',
    isActive: true,
  });
}
