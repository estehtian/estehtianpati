import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  LIMITS,
  type AppLanguage,
  type AutomationRun,
  type AutomationStatus,
  type AutomationWorkflow,
  type CoverKey,
  type PostStatus,
  type ReplyMatchMode,
  type ReplyRule,
  type RunActionType,
  type RunOutcome,
  type TikTokPost,
  type TriggerType,
  type UserProfile,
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

function clampStringArray(val: unknown, maxItems: number, maxItemLen = 280): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim().slice(0, maxItemLen) : ''))
    .filter(Boolean)
    .slice(0, maxItems);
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
      email: clampMinMaxString(user.email || `${user.uid}@user.local`, 3, 256, `${user.uid}@user.local`),
      displayName: clampMinMaxString(user.displayName || 'Creator', 1, LIMITS.NAME_MAX, 'Creator'),
      ...(safePhoto ? { photoURL: safePhoto } : {}),
      handle: `@${clampString((user.displayName || 'creator').toLowerCase().replace(/[^a-z0-9]/g, ''), 24) || 'creator'}`,
      defaultTimezone: clampMinMaxString(timezone, 1, LIMITS.TIMEZONE_MAX, 'UTC'),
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
    tiktokPrivacyLevel?: 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'SELF_ONLY';
    tiktokAllowDuet?: boolean;
    tiktokAllowStitch?: boolean;
    tiktokAllowComments?: boolean;
  },
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      displayName: clampString(updates.displayName, LIMITS.NAME_MAX, 'Creator'),
      handle: clampString(updates.handle, LIMITS.HANDLE_MAX, '@creator'),
      defaultTimezone: clampString(updates.defaultTimezone, LIMITS.TIMEZONE_MAX, 'UTC'),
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
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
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

export async function createAutomation(
  userId: string,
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
): Promise<string> {
  const ref = doc(collection(db, 'users', userId, 'automations'));
  const path = `users/${userId}/automations/${ref.id}`;
  const cleanWebhook = sanitizeHttpsUrl(input.webhookUrl, LIMITS.WEBHOOK_MAX);
  try {
    await setDoc(ref, {
      ownerId: userId,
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

export async function createPost(
  userId: string,
  input: {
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
  },
): Promise<string> {
  const ref = doc(collection(db, 'users', userId, 'posts'));
  const path = `users/${userId}/posts/${ref.id}`;
  const cleanSchedule = sanitizeScheduleSlot(input.scheduledFor);
  try {
    await setDoc(ref, {
      ownerId: userId,
      ...(input.automationId ? { automationId: clampString(input.automationId, 128) } : {}),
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

export async function createReplyRule(
  userId: string,
  input: {
    keyword: string;
    matchMode: ReplyMatchMode;
    publicReply: string;
    dmFollowUp: string;
    isActive: boolean;
  },
): Promise<string> {
  const ref = doc(collection(db, 'users', userId, 'replyRules'));
  const path = `users/${userId}/replyRules/${ref.id}`;
  try {
    await setDoc(ref, {
      ownerId: userId,
      keyword: clampString(input.keyword, LIMITS.KEYWORD_MAX),
      matchMode: input.matchMode,
      publicReply: clampString(input.publicReply, LIMITS.PUBLIC_REPLY_MAX),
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

export async function logAutomationRun(
  userId: string,
  input: {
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
  try {
    await setDoc(ref, {
      ownerId: userId,
      automationId: clampString(input.automationId, 128, 'manual'),
      automationName: clampString(input.automationName, LIMITS.NAME_MAX, 'Studio Run'),
      actionType: input.actionType,
      outcome: input.outcome,
      summary: clampString(input.summary, 400, 'Completed'),
      ...(input.postId ? { postId: clampString(input.postId, 128) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function seedStarterWorkspace(
  userId: string,
  language: AppLanguage = 'en',
): Promise<void> {
  if (language === 'id') {
    await createAutomation(userId, {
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
      keyword: 'RIG',
      matchMode: 'contains',
      publicReply: 'Daftar lengkap perlengkapan studio sudah kami kirim ke DM kamu.',
      dmFollowUp: 'Berikut rincian lampu, mikrofon, dan tripod vertikal yang dipakai di video hari ini.',
      isActive: true,
    });
    return;
  }

  await createAutomation(userId, {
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
    keyword: 'RIG',
    matchMode: 'contains',
    publicReply: 'Sent the full studio desk gear breakdown to your messages.',
    dmFollowUp: 'Here is our exact lighting, mic, and vertical tripod rig list used in today’s reel.',
    isActive: true,
  });
}
