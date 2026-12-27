import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { clampList, clampStr, LIMITS, safeId } from './validation';
import type {
  ChatMessage,
  Conversation,
  GoalItem,
  JournalEntry,
  JournalRevision,
  LifeEvent,
  MediaItem,
  MemoryCollection,
  MemoryItem,
  MoodRecord,
  RecapItem,
  ReminderItem,
  UserProfile,
  UserSettings,
} from '../types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{ providerId?: string | null; email?: string | null }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: rawMessage,
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));

  if (rawMessage.toLowerCase().includes('quota exceeded')) {
    throw new Error(
      'Daily Firestore free-tier quota was exceeded. Quota resets at midnight Pacific time.'
    );
  }
  throw new Error(JSON.stringify(errInfo));
}

export function getUserFriendlyError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as FirestoreErrorInfo;
      const lower = (parsed.error || '').toLowerCase();
      if (lower.includes('permission') || lower.includes('insufficient')) {
        if (parsed.authInfo?.emailVerified === false) {
          return 'Please verify your email address before accessing your private data.';
        }
        const op = parsed.operationType ? `${parsed.operationType} ` : '';
        const target = parsed.path ? ` (${op}${parsed.path})` : '';
        return `Permission denied while accessing your private data${target}. Please refresh and sign in again.`;
      }
      if (lower.includes('quota')) {
        return 'Daily database quota exceeded. It resets at midnight Pacific time.';
      }
      return parsed.error || 'Could not save to the database.';
    } catch {
      return raw;
    }
  }
  return raw;
}

// ---------- Profile & Settings ----------
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<UserProfile, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function ensureUserProfileAndSettings(params: {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
}): Promise<{ profile: UserProfile; settings: UserSettings }> {
  const { uid } = params;
  const profileRef = doc(db, 'users', uid);
  const settingsRef = doc(db, 'users', uid, 'settings', 'preferences');

  let currentOp: OperationType = OperationType.GET;
  let currentPath = `users/${uid}`;

  try {
    const [pSnap, sSnap] = await Promise.all([getDoc(profileRef), getDoc(settingsRef)]);

    let profile: UserProfile;
    if (!pSnap.exists()) {
      currentOp = OperationType.CREATE;
      currentPath = `users/${uid}`;
      const payload = {
        ownerId: uid,
        displayName: clampStr(params.displayName || 'Friend', LIMITS.displayName) || 'Friend',
        email: clampStr(params.email || '', LIMITS.email),
        photoURL: clampStr(params.photoURL || '', LIMITS.photoURL),
        bio: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(profileRef, payload);
      profile = { id: uid, ...payload };
    } else {
      profile = { id: pSnap.id, ...(pSnap.data() as Omit<UserProfile, 'id'>) };
    }

    let settings: UserSettings;
    if (!sSnap.exists()) {
      currentOp = OperationType.CREATE;
      currentPath = `users/${uid}/settings/preferences`;
      const payload = {
        ownerId: uid,
        appName: 'Solis',
        theme: 'light' as const,
        personality: 'Supportive' as const,
        writingStyle: 'Conversational' as const,
        responseLength: 'balanced' as const,
        customInstructions: '',
        language: 'English',
        ttsVoice: 'Kore' as const,
        voiceAccessConsent: 'unset' as const,
        autoSpeakReplies: false,
        notificationsEnabled: false,
        memoryEnabled: true,
        journalContextEnabled: true,
        seasonMode: 'auto' as const,
        manualSeason: 'spring' as const,
        hemisphere: 'north' as const,
        accentColor: '',
        bgTint: 'default' as const,
        fontStyle: 'serif' as const,
        autoMemorySuggestions: true,
        autoRecapGeneration: true,
        askBeforeSavingMemory: true,
        memoryFrequency: 'weekly' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(settingsRef, payload);
      settings = payload;
    } else {
      settings = sSnap.data() as UserSettings;
    }

    return { profile, settings };
  } catch (err) {
    handleFirestoreError(err, currentOp, currentPath);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'bio' | 'photoURL'>>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) {
      data.displayName = clampStr(updates.displayName, LIMITS.displayName) || 'Friend';
    }
    if (updates.bio !== undefined) data.bio = clampStr(updates.bio, LIMITS.bio);
    if (updates.photoURL !== undefined) data.photoURL = clampStr(updates.photoURL, LIMITS.photoURL);
    await updateDoc(doc(db, 'users', uid), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserSettings(
  uid: string,
  updates: Partial<Omit<UserSettings, 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `users/${uid}/settings/preferences`;
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.appName !== undefined) {
      data.appName = clampStr(updates.appName, LIMITS.appName) || 'Solis';
    }
    if (updates.theme !== undefined) data.theme = updates.theme;
    if (updates.personality !== undefined) data.personality = updates.personality;
    if (updates.writingStyle !== undefined) data.writingStyle = updates.writingStyle;
    if (updates.responseLength !== undefined) data.responseLength = updates.responseLength;
    if (updates.customInstructions !== undefined) {
      data.customInstructions = clampStr(updates.customInstructions, 1000);
    }
    if (updates.language !== undefined) data.language = clampStr(updates.language, LIMITS.language) || 'English';
    if (updates.ttsVoice !== undefined) data.ttsVoice = updates.ttsVoice;
    if (updates.voiceSpeed !== undefined) {
      data.voiceSpeed = Math.max(0.75, Math.min(1.25, Number(updates.voiceSpeed) || 1.0));
    }
    if (updates.voiceTone !== undefined) data.voiceTone = clampStr(updates.voiceTone, 80);
    if (updates.voiceAutoRecord !== undefined) data.voiceAutoRecord = Boolean(updates.voiceAutoRecord);
    if (updates.voiceAccessConsent !== undefined) data.voiceAccessConsent = updates.voiceAccessConsent;
    if (updates.autoSpeakReplies !== undefined) data.autoSpeakReplies = Boolean(updates.autoSpeakReplies);
    if (updates.notificationsEnabled !== undefined) data.notificationsEnabled = Boolean(updates.notificationsEnabled);
    if (updates.memoryEnabled !== undefined) data.memoryEnabled = Boolean(updates.memoryEnabled);
    if (updates.journalContextEnabled !== undefined) data.journalContextEnabled = Boolean(updates.journalContextEnabled);
    if (updates.seasonMode !== undefined) data.seasonMode = updates.seasonMode;
    if (updates.manualSeason !== undefined) data.manualSeason = updates.manualSeason;
    if (updates.hemisphere !== undefined) data.hemisphere = updates.hemisphere;
    if (updates.accentColor !== undefined) data.accentColor = clampStr(updates.accentColor, 20);
    if (updates.bgTint !== undefined) data.bgTint = updates.bgTint;
    if (updates.fontStyle !== undefined) data.fontStyle = updates.fontStyle;
    if (updates.customPaletteJson !== undefined) {
      data.customPaletteJson = clampStr(updates.customPaletteJson, 8000);
    }
    if (updates.autoMemorySuggestions !== undefined) data.autoMemorySuggestions = Boolean(updates.autoMemorySuggestions);
    if (updates.autoRecapGeneration !== undefined) data.autoRecapGeneration = Boolean(updates.autoRecapGeneration);
    if (updates.askBeforeSavingMemory !== undefined) data.askBeforeSavingMemory = Boolean(updates.askBeforeSavingMemory);
    if (updates.memoryFrequency !== undefined) data.memoryFrequency = updates.memoryFrequency;
    await updateDoc(doc(db, 'users', uid, 'settings', 'preferences'), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------- Generic bounded list helper ----------
function toSortableValue(value: unknown): number | string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'object') {
    if ('toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
      return (value as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in value && typeof (value as { seconds?: unknown }).seconds === 'number') {
      return (value as { seconds: number }).seconds * 1000;
    }
  }
  return String(value);
}

function sortByField<T>(items: T[], field: string, direction: 'asc' | 'desc'): T[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    const va = toSortableValue((a as Record<string, unknown>)[field]);
    const vb = toSortableValue((b as Record<string, unknown>)[field]);
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === 'number' && typeof vb === 'number') {
      return (va - vb) * factor;
    }
    return String(va).localeCompare(String(vb)) * factor;
  });
}

// Single-field where('ownerId', '==', uid) satisfies Firestore list rules statically
// without requiring undeployed composite indexes for each sort field.
async function listUserSub<T extends { id: string }>(
  uid: string,
  sub: string,
  orderField: string,
  direction: 'asc' | 'desc' = 'desc',
  maxItems = 120
): Promise<T[]> {
  const path = `users/${uid}/${sub}`;
  try {
    const q = query(
      collection(db, 'users', uid, sub),
      where('ownerId', '==', uid),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
    return sortByField(items, orderField, direction);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ---------- Journals ----------
export async function listJournals(uid: string, maxItems = 150): Promise<JournalEntry[]> {
  return listUserSub<JournalEntry>(uid, 'journals', 'date', 'desc', maxItems);
}

export async function saveJournal(
  uid: string,
  entry: Omit<JournalEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || safeId('jnl');
  const path = `users/${uid}/journals/${id}`;
  const cleanTitle = clampStr(entry.title, LIMITS.journalTitle) || 'Untitled Reflection';
  const cleanContent = clampStr(entry.content, LIMITS.journalContent);
  const words = cleanContent ? cleanContent.split(/\s+/).length : 0;

  try {
    if (existingId) {
      await updateDoc(doc(db, 'users', uid, 'journals', id), {
        title: cleanTitle,
        content: cleanContent,
        summary: clampStr(entry.summary, LIMITS.journalSummary),
        date: entry.date,
        mood: entry.mood,
        moodIntensity: Math.max(1, Math.min(10, Math.round(entry.moodIntensity || 5))),
        tags: clampList(entry.tags, LIMITS.tagsMax, 40),
        mediaIds: clampList(entry.mediaIds, LIMITS.mediaIdsMax, 128),
        sourceConversationId: clampStr(entry.sourceConversationId, LIMITS.id),
        isDraft: Boolean(entry.isDraft),
        isFavorite: Boolean(entry.isFavorite),
        ...(entry.isMemory !== undefined ? { isMemory: Boolean(entry.isMemory) } : {}),
        wordCount: words,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'journals', id), {
        ownerId: uid,
        title: cleanTitle,
        content: cleanContent,
        summary: clampStr(entry.summary, LIMITS.journalSummary),
        date: entry.date,
        mood: entry.mood,
        moodIntensity: Math.max(1, Math.min(10, Math.round(entry.moodIntensity || 5))),
        tags: clampList(entry.tags, LIMITS.tagsMax, 40),
        mediaIds: clampList(entry.mediaIds, LIMITS.mediaIdsMax, 128),
        sourceConversationId: clampStr(entry.sourceConversationId, LIMITS.id),
        isDraft: Boolean(entry.isDraft),
        isFavorite: Boolean(entry.isFavorite),
        isMemory: Boolean(entry.isMemory),
        wordCount: words,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleJournalFavorite(uid: string, id: string, isFavorite: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'journals', id), {
      isFavorite,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/journals/${id}`);
  }
}

export async function updateJournalMedia(uid: string, id: string, mediaIds: string[]): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'journals', id), {
      mediaIds: clampList(mediaIds, LIMITS.mediaIdsMax, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/journals/${id}`);
  }
}

export async function updateJournalFlags(
  uid: string,
  id: string,
  flags: Partial<Pick<JournalEntry, 'isFavorite' | 'isMemory' | 'sourceConversationId'>>
): Promise<void> {
  const path = `users/${uid}/journals/${id}`;
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (flags.isFavorite !== undefined) data.isFavorite = Boolean(flags.isFavorite);
    if (flags.isMemory !== undefined) data.isMemory = Boolean(flags.isMemory);
    if (flags.sourceConversationId !== undefined) {
      data.sourceConversationId = clampStr(flags.sourceConversationId, LIMITS.id);
    }
    await updateDoc(doc(db, 'users', uid, 'journals', id), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listJournalRevisions(
  uid: string,
  journalId: string,
  maxItems = 30
): Promise<JournalRevision[]> {
  const path = `users/${uid}/journals/${journalId}/revisions`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(maxItems));
    const snap = await getDocs(q);
    const items = snap.docs.map(
      (d) => ({ id: d.id, ...(d.data() as Omit<JournalRevision, 'id'>) }) as JournalRevision
    );
    return sortByField(items, 'createdAt', 'desc');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveJournalRevision(
  uid: string,
  journalId: string,
  snap: Omit<JournalRevision, 'id' | 'ownerId' | 'createdAt'>
): Promise<string> {
  const id = safeId('rev');
  const path = `users/${uid}/journals/${journalId}/revisions/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'journals', journalId, 'revisions', id), {
      ownerId: uid,
      title: clampStr(snap.title, LIMITS.journalTitle) || 'Untitled Reflection',
      content: clampStr(snap.content, LIMITS.journalContent),
      summary: clampStr(snap.summary, LIMITS.journalSummary),
      mood: snap.mood,
      moodIntensity: Math.max(1, Math.min(10, Math.round(snap.moodIntensity || 5))),
      note: clampStr(snap.note, 300),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteJournalRevision(
  uid: string,
  journalId: string,
  revisionId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'journals', journalId, 'revisions', revisionId));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `users/${uid}/journals/${journalId}/revisions/${revisionId}`
    );
  }
}

export async function deleteJournal(uid: string, id: string): Promise<void> {
  try {
    // Cascade-delete any saved revisions so no orphaned subcollection docs remain
    const revs = await listJournalRevisions(uid, id, 100).catch(() => [] as JournalRevision[]);
    const batch = writeBatch(db);
    for (const r of revs) {
      batch.delete(doc(db, 'users', uid, 'journals', id, 'revisions', r.id));
    }
    batch.delete(doc(db, 'users', uid, 'journals', id));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/journals/${id}`);
  }
}

// ---------- Conversations & Messages ----------
export async function listConversations(uid: string, maxItems = 80): Promise<Conversation[]> {
  return listUserSub<Conversation>(uid, 'conversations', 'updatedAt', 'desc', maxItems);
}

export async function createConversation(
  uid: string,
  title = 'New reflection',
  extra?: Partial<
    Pick<
      Conversation,
      | 'journalId'
      | 'dateKey'
      | 'chatThemeJson'
      | 'sessionMode'
      | 'voiceStartedAt'
      | 'voiceEndedAt'
      | 'voiceDurationSec'
      | 'voiceName'
    >
  >
): Promise<string> {
  const id = safeId('conv');
  const today = new Date();
  const defaultDateKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      title: clampStr(title, LIMITS.conversationTitle) || 'New reflection',
      lastMessagePreview: '',
      messageCount: 0,
      pinned: false,
      archived: false,
      isMemory: false,
      dateKey: clampStr(extra?.dateKey || defaultDateKey, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (extra?.journalId) payload.journalId = clampStr(extra.journalId, LIMITS.id);
    if (extra?.chatThemeJson) payload.chatThemeJson = clampStr(extra.chatThemeJson, 3500);
    if (extra?.sessionMode) payload.sessionMode = extra.sessionMode;
    if (extra?.voiceStartedAt) payload.voiceStartedAt = clampStr(extra.voiceStartedAt, 40);
    if (extra?.voiceEndedAt) payload.voiceEndedAt = clampStr(extra.voiceEndedAt, 40);
    if (typeof extra?.voiceDurationSec === 'number' && Number.isFinite(extra.voiceDurationSec)) {
      payload.voiceDurationSec = Math.max(0, Math.min(86400, Math.round(extra.voiceDurationSec)));
    }
    if (extra?.voiceName) payload.voiceName = clampStr(extra.voiceName, 64);
    await setDoc(doc(db, 'users', uid, 'conversations', id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/conversations/${id}`);
  }
}

export async function updateConversationMeta(
  uid: string,
  conversationId: string,
  updates: Partial<
    Pick<
      Conversation,
      | 'title'
      | 'lastMessagePreview'
      | 'messageCount'
      | 'pinned'
      | 'archived'
      | 'isMemory'
      | 'journalId'
      | 'dateKey'
      | 'chatThemeJson'
      | 'sessionMode'
      | 'voiceStartedAt'
      | 'voiceEndedAt'
      | 'voiceDurationSec'
      | 'voiceName'
    >
  >
): Promise<void> {
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.title !== undefined) data.title = clampStr(updates.title, LIMITS.conversationTitle) || 'Reflection';
    if (updates.lastMessagePreview !== undefined) {
      data.lastMessagePreview = clampStr(updates.lastMessagePreview, LIMITS.messagePreview);
    }
    if (updates.messageCount !== undefined) {
      data.messageCount = Math.max(0, Math.round(updates.messageCount));
    }
    if (updates.pinned !== undefined) data.pinned = Boolean(updates.pinned);
    if (updates.archived !== undefined) data.archived = Boolean(updates.archived);
    if (updates.isMemory !== undefined) data.isMemory = Boolean(updates.isMemory);
    if (updates.journalId !== undefined) data.journalId = clampStr(updates.journalId, LIMITS.id);
    if (updates.dateKey !== undefined) data.dateKey = clampStr(updates.dateKey, 10);
    if (updates.chatThemeJson !== undefined) data.chatThemeJson = clampStr(updates.chatThemeJson, 3500);
    if (updates.sessionMode !== undefined) data.sessionMode = updates.sessionMode;
    if (updates.voiceStartedAt !== undefined) data.voiceStartedAt = clampStr(updates.voiceStartedAt, 40);
    if (updates.voiceEndedAt !== undefined) data.voiceEndedAt = clampStr(updates.voiceEndedAt, 40);
    if (updates.voiceDurationSec !== undefined) {
      data.voiceDurationSec = Math.max(0, Math.min(86400, Math.round(updates.voiceDurationSec)));
    }
    if (updates.voiceName !== undefined) data.voiceName = clampStr(updates.voiceName, 64);
    await updateDoc(doc(db, 'users', uid, 'conversations', conversationId), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/conversations/${conversationId}`);
  }
}

export async function applyThemeToAllConversations(
  uid: string,
  chatThemeJson: string,
  conversationIds: string[]
): Promise<void> {
  const clamped = clampStr(chatThemeJson, 3500);
  try {
    const batch = writeBatch(db);
    for (const cid of conversationIds.slice(0, 200)) {
      batch.update(doc(db, 'users', uid, 'conversations', cid), {
        chatThemeJson: clamped,
        updatedAt: serverTimestamp(),
      });
    }
    if (conversationIds.length > 0) await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/conversations`);
  }
}

export async function deleteConversation(uid: string, conversationId: string): Promise<void> {
  try {
    const msgs = await listMessages(uid, conversationId, 200);
    const batch = writeBatch(db);
    for (const m of msgs) {
      batch.delete(doc(db, 'users', uid, 'conversations', conversationId, 'messages', m.id));
    }
    batch.delete(doc(db, 'users', uid, 'conversations', conversationId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/conversations/${conversationId}`);
  }
}

export async function listMessages(uid: string, conversationId: string, maxItems = 200): Promise<ChatMessage[]> {
  const path = `users/${uid}/conversations/${conversationId}/messages`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(maxItems));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }));
    return sortByField(items, 'createdAt', 'asc');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addMessage(
  uid: string,
  conversationId: string,
  role: 'user' | 'assistant',
  content: string,
  isVoice = false,
  attachment?: {
    name: string;
    mimeType: string;
    kind: 'image' | 'video' | 'document';
    url?: string;
    sizeBytes?: number;
  }
): Promise<string> {
  const id = safeId('msg');
  const path = `users/${uid}/conversations/${conversationId}/messages/${id}`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      role,
      content: clampStr(content, LIMITS.messageContent) || '...',
      isVoice: Boolean(isVoice),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (attachment) {
      payload.attachmentName = clampStr(attachment.name, 180) || 'Attachment';
      payload.attachmentMimeType = clampStr(attachment.mimeType, 120) || 'application/octet-stream';
      payload.attachmentKind = attachment.kind;
      if (attachment.url && attachment.url.startsWith('https://')) {
        payload.attachmentUrl = clampStr(attachment.url, 2000);
      }
      if (typeof attachment.sizeBytes === 'number' && Number.isFinite(attachment.sizeBytes) && attachment.sizeBytes >= 0) {
        payload.attachmentSizeBytes = Math.min(104857600, Math.round(attachment.sizeBytes));
      }
    }
    await setDoc(doc(db, 'users', uid, 'conversations', conversationId, 'messages', id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMessageContent(
  uid: string,
  conversationId: string,
  messageId: string,
  content: string
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', conversationId, 'messages', messageId), {
      content: clampStr(content, LIMITS.messageContent),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMessage(uid: string, conversationId: string, messageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'conversations', conversationId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `users/${uid}/conversations/${conversationId}/messages/${messageId}`
    );
  }
}

// ---------- Memories ----------
export async function listMemories(uid: string, maxItems = 100): Promise<MemoryItem[]> {
  return listUserSub<MemoryItem>(uid, 'memories', 'updatedAt', 'desc', maxItems);
}

export async function saveMemory(
  uid: string,
  item: Omit<MemoryItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || safeId('mem');
  try {
    const optional: Record<string, unknown> = {};
    if (item.sourceType !== undefined) optional.sourceType = item.sourceType;
    if (item.sourceId !== undefined) optional.sourceId = clampStr(item.sourceId, LIMITS.id);
    if (item.date !== undefined) optional.date = clampStr(item.date, 10);
    if (item.collectionName !== undefined) optional.collectionName = clampStr(item.collectionName, 80);
    if (item.isFavorite !== undefined) optional.isFavorite = Boolean(item.isFavorite);

    if (existingId) {
      await updateDoc(doc(db, 'users', uid, 'memories', id), {
        category: item.category,
        content: clampStr(item.content, LIMITS.memoryContent),
        approved: Boolean(item.approved),
        ...optional,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'memories', id), {
        ownerId: uid,
        category: item.category,
        content: clampStr(item.content, LIMITS.memoryContent),
        approved: Boolean(item.approved),
        source: item.source,
        ...optional,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}/memories/${id}`);
  }
}

export async function updateMemoryFields(
  uid: string,
  id: string,
  updates: Partial<
    Pick<MemoryItem, 'approved' | 'isFavorite' | 'collectionName' | 'content' | 'category' | 'date'>
  >
): Promise<void> {
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.approved !== undefined) data.approved = Boolean(updates.approved);
    if (updates.isFavorite !== undefined) data.isFavorite = Boolean(updates.isFavorite);
    if (updates.collectionName !== undefined) data.collectionName = clampStr(updates.collectionName, 80);
    if (updates.content !== undefined) data.content = clampStr(updates.content, LIMITS.memoryContent);
    if (updates.category !== undefined) data.category = updates.category;
    if (updates.date !== undefined) data.date = clampStr(updates.date, 10);
    await updateDoc(doc(db, 'users', uid, 'memories', id), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/memories/${id}`);
  }
}

export async function deleteMemory(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'memories', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/memories/${id}`);
  }
}

// ---------- Moods ----------
export async function listMoods(uid: string, maxItems = 200): Promise<MoodRecord[]> {
  return listUserSub<MoodRecord>(uid, 'moods', 'date', 'desc', maxItems);
}

export async function saveMoodRecord(
  uid: string,
  record: Omit<MoodRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || safeId('mood');
  try {
    if (existingId) {
      await updateDoc(doc(db, 'users', uid, 'moods', id), {
        date: record.date,
        mood: record.mood,
        intensity: Math.max(1, Math.min(10, Math.round(record.intensity))),
        note: clampStr(record.note, LIMITS.moodNote),
        isAiSuggested: Boolean(record.isAiSuggested),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'moods', id), {
        ownerId: uid,
        date: record.date,
        mood: record.mood,
        intensity: Math.max(1, Math.min(10, Math.round(record.intensity))),
        note: clampStr(record.note, LIMITS.moodNote),
        isAiSuggested: Boolean(record.isAiSuggested),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}/moods/${id}`);
  }
}

export async function deleteMoodRecord(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'moods', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/moods/${id}`);
  }
}

// ---------- Media ----------
export async function listMedia(uid: string, maxItems = 150): Promise<MediaItem[]> {
  return listUserSub<MediaItem>(uid, 'media', 'date', 'desc', maxItems);
}

function buildMediaOptionalFields(
  item: Omit<MediaItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
) {
  const rawDuration =
    typeof item.durationSeconds === 'number' && Number.isFinite(item.durationSeconds)
      ? Math.max(0, Math.min(86400, item.durationSeconds))
      : 0;
  const base: Record<string, unknown> = {
    description: clampStr(item.description, LIMITS.mediaDescription),
    storageUrl: clampStr(item.storageUrl, 2000),
    storagePath: clampStr(item.storagePath, 500),
    durationSeconds: rawDuration,
    transcript: clampStr(item.transcript, LIMITS.transcript),
    aiSummary: clampStr(item.aiSummary, LIMITS.aiSummary),
    aiEvents: clampList(item.aiEvents, LIMITS.aiEventsMax, 180),
    aiThemes: clampList(item.aiThemes, LIMITS.aiThemesMax, 120),
    aiSuggestedMood: clampStr(item.aiSuggestedMood, 30),
    aiSuggestedTags: clampList(item.aiSuggestedTags, LIMITS.aiTagsMax, 40),
    aiDraft: clampStr(item.aiDraft, LIMITS.aiDraft),
    processingError: clampStr(item.processingError, 500),
    journalId: clampStr(item.journalId, LIMITS.id),
  };
  if (item.storageProvider === 'cloudinary') {
    base.storageProvider = 'cloudinary';
  }
  if (item.cloudinaryAssetId !== undefined) {
    base.cloudinaryAssetId = clampStr(item.cloudinaryAssetId, 128);
  }
  if (item.cloudinaryPublicId !== undefined) {
    base.cloudinaryPublicId = clampStr(item.cloudinaryPublicId, 300);
  }
  if (
    item.cloudinaryResourceType === 'image' ||
    item.cloudinaryResourceType === 'video' ||
    item.cloudinaryResourceType === 'raw'
  ) {
    base.cloudinaryResourceType = item.cloudinaryResourceType;
  }
  if (item.cloudinaryFormat !== undefined) {
    base.cloudinaryFormat = clampStr(item.cloudinaryFormat, 32);
  }
  if (item.isMemory !== undefined) base.isMemory = Boolean(item.isMemory);
  if (item.inGallery !== undefined) base.inGallery = Boolean(item.inGallery);
  if (item.collectionName !== undefined) base.collectionName = clampStr(item.collectionName, 80);
  return base;
}

/**
 * Idempotent media metadata writer for callers that pre-generate a mediaId
 * (so the Storage path and Firestore doc ID match). Checks whether the doc
 * already exists: creates with setDoc when new, updates with updateDoc on retry.
 */
export async function upsertMediaItem(
  uid: string,
  mediaId: string,
  item: Omit<MediaItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const docRef = doc(db, 'users', uid, 'media', mediaId);
  const path = `users/${uid}/media/${mediaId}`;
  const cleanOptional = buildMediaOptionalFields(item);
  let op: OperationType = OperationType.GET;

  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      op = OperationType.UPDATE;
      await updateDoc(docRef, {
        title: clampStr(item.title, LIMITS.mediaTitle) || 'Untitled memory',
        date: item.date,
        monthKey: item.monthKey,
        year: Math.round(item.year),
        isFavorite: Boolean(item.isFavorite),
        processingStatus: item.processingStatus,
        ...cleanOptional,
        updatedAt: serverTimestamp(),
      });
    } else {
      op = OperationType.CREATE;
      await setDoc(docRef, {
        ownerId: uid,
        type: item.type,
        title: clampStr(item.title, LIMITS.mediaTitle) || 'Untitled memory',
        mimeType: clampStr(item.mimeType, 120) || 'application/octet-stream',
        sizeBytes: Math.max(0, Math.round(item.sizeBytes)),
        date: item.date,
        monthKey: item.monthKey,
        year: Math.round(item.year),
        isFavorite: Boolean(item.isFavorite),
        processingStatus: item.processingStatus,
        ...cleanOptional,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return mediaId;
  } catch (err) {
    handleFirestoreError(err, op, path);
  }
}

export async function saveMediaItem(
  uid: string,
  item: Omit<MediaItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || safeId('med');
  if (existingId) {
    return upsertMediaItem(uid, id, item);
  }
  const cleanOptional = buildMediaOptionalFields(item);
  try {
    await setDoc(doc(db, 'users', uid, 'media', id), {
      ownerId: uid,
      type: item.type,
      title: clampStr(item.title, LIMITS.mediaTitle) || 'Untitled memory',
      mimeType: clampStr(item.mimeType, 120) || 'application/octet-stream',
      sizeBytes: Math.max(0, Math.round(item.sizeBytes)),
      date: item.date,
      monthKey: item.monthKey,
      year: Math.round(item.year),
      isFavorite: Boolean(item.isFavorite),
      processingStatus: item.processingStatus,
      ...cleanOptional,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/media/${id}`);
  }
}

export async function updateMediaItemFields(
  uid: string,
  id: string,
  updates: Partial<
    Pick<
      MediaItem,
      | 'title'
      | 'description'
      | 'isFavorite'
      | 'storageUrl'
      | 'storagePath'
      | 'storageProvider'
      | 'cloudinaryAssetId'
      | 'cloudinaryPublicId'
      | 'cloudinaryResourceType'
      | 'cloudinaryFormat'
      | 'transcript'
      | 'aiSummary'
      | 'aiEvents'
      | 'aiThemes'
      | 'aiSuggestedMood'
      | 'aiSuggestedTags'
      | 'aiDraft'
      | 'processingStatus'
      | 'processingError'
      | 'journalId'
      | 'isMemory'
      | 'inGallery'
      | 'collectionName'
      | 'date'
      | 'monthKey'
      | 'year'
    >
  >
): Promise<void> {
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.title !== undefined) data.title = clampStr(updates.title, LIMITS.mediaTitle) || 'Untitled';
    if (updates.description !== undefined) data.description = clampStr(updates.description, LIMITS.mediaDescription);
    if (updates.isFavorite !== undefined) data.isFavorite = Boolean(updates.isFavorite);
    if (updates.storageUrl !== undefined) data.storageUrl = clampStr(updates.storageUrl, 2000);
    if (updates.storagePath !== undefined) data.storagePath = clampStr(updates.storagePath, 500);
    if (updates.storageProvider === 'cloudinary') data.storageProvider = 'cloudinary';
    if (updates.cloudinaryAssetId !== undefined) {
      data.cloudinaryAssetId = clampStr(updates.cloudinaryAssetId, 128);
    }
    if (updates.cloudinaryPublicId !== undefined) {
      data.cloudinaryPublicId = clampStr(updates.cloudinaryPublicId, 300);
    }
    if (
      updates.cloudinaryResourceType === 'image' ||
      updates.cloudinaryResourceType === 'video' ||
      updates.cloudinaryResourceType === 'raw'
    ) {
      data.cloudinaryResourceType = updates.cloudinaryResourceType;
    }
    if (updates.cloudinaryFormat !== undefined) {
      data.cloudinaryFormat = clampStr(updates.cloudinaryFormat, 32);
    }
    if (updates.transcript !== undefined) data.transcript = clampStr(updates.transcript, LIMITS.transcript);
    if (updates.aiSummary !== undefined) data.aiSummary = clampStr(updates.aiSummary, LIMITS.aiSummary);
    if (updates.aiEvents !== undefined) data.aiEvents = clampList(updates.aiEvents, LIMITS.aiEventsMax, 180);
    if (updates.aiThemes !== undefined) data.aiThemes = clampList(updates.aiThemes, LIMITS.aiThemesMax, 120);
    if (updates.aiSuggestedMood !== undefined) data.aiSuggestedMood = clampStr(updates.aiSuggestedMood, 30);
    if (updates.aiSuggestedTags !== undefined) {
      data.aiSuggestedTags = clampList(updates.aiSuggestedTags, LIMITS.aiTagsMax, 40);
    }
    if (updates.aiDraft !== undefined) data.aiDraft = clampStr(updates.aiDraft, LIMITS.aiDraft);
    if (updates.processingStatus !== undefined) data.processingStatus = updates.processingStatus;
    if (updates.processingError !== undefined) data.processingError = clampStr(updates.processingError, 500);
    if (updates.journalId !== undefined) data.journalId = clampStr(updates.journalId, LIMITS.id);
    if (updates.isMemory !== undefined) data.isMemory = Boolean(updates.isMemory);
    if (updates.inGallery !== undefined) data.inGallery = Boolean(updates.inGallery);
    if (updates.collectionName !== undefined) data.collectionName = clampStr(updates.collectionName, 80);
    if (updates.date !== undefined) data.date = updates.date;
    if (updates.monthKey !== undefined) data.monthKey = updates.monthKey;
    if (updates.year !== undefined) data.year = Math.round(updates.year);
    await updateDoc(doc(db, 'users', uid, 'media', id), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/media/${id}`);
  }
}

export async function deleteMediaRecord(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'media', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/media/${id}`);
  }
}

// ---------- Reminders ----------
export async function listReminders(uid: string, maxItems = 100): Promise<ReminderItem[]> {
  return listUserSub<ReminderItem>(uid, 'reminders', 'date', 'asc', maxItems);
}

export async function saveReminder(
  uid: string,
  item: Omit<ReminderItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || safeId('rem');
  try {
    const payload = {
      title: clampStr(item.title, LIMITS.reminderTitle) || 'Reminder',
      type: item.type,
      date: item.date,
      time: item.time,
      repeat: item.repeat,
      completed: Boolean(item.completed),
      note: clampStr(item.note, LIMITS.reminderNote),
    };
    if (existingId) {
      await updateDoc(doc(db, 'users', uid, 'reminders', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'reminders', id), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}/reminders/${id}`);
  }
}

export async function deleteReminder(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'reminders', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/reminders/${id}`);
  }
}

// ---------- Goals ----------
export async function listGoals(uid: string, maxItems = 60): Promise<GoalItem[]> {
  return listUserSub<GoalItem>(uid, 'goals', 'updatedAt', 'desc', maxItems);
}

export async function saveGoal(
  uid: string,
  item: Omit<GoalItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || safeId('goal');
  try {
    const payload = {
      title: clampStr(item.title, LIMITS.goalTitle) || 'Goal',
      description: clampStr(item.description, LIMITS.goalDescription),
      status: item.status,
      progress: Math.max(0, Math.min(100, Math.round(item.progress))),
      targetDate: clampStr(item.targetDate, 10),
    };
    if (existingId) {
      await updateDoc(doc(db, 'users', uid, 'goals', id), { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(doc(db, 'users', uid, 'goals', id), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}/goals/${id}`);
  }
}

export async function deleteGoal(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'goals', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/goals/${id}`);
  }
}

// ---------- Recaps ----------
export async function listRecaps(uid: string, maxItems = 40): Promise<RecapItem[]> {
  return listUserSub<RecapItem>(uid, 'recaps', 'periodKey', 'desc', maxItems);
}

export async function saveRecap(
  uid: string,
  item: Omit<RecapItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || safeId('rec');
  try {
    const shared: Record<string, unknown> = {
      title: clampStr(item.title, LIMITS.recapTitle) || 'Recap',
      story: clampStr(item.story, LIMITS.recapStory),
      events: clampList(item.events, 20, 180),
      highlights: clampList(item.highlights, 20, 180),
      achievements: clampList(item.achievements, 20, 180),
      moodSummary: clampStr(item.moodSummary, 1200),
      reflectionPrompt: clampStr(item.reflectionPrompt, 600),
      mediaIds: clampList(item.mediaIds, 30, 128),
    };
    if (item.isFavorite !== undefined) shared.isFavorite = Boolean(item.isFavorite);
    if (existingId) {
      await updateDoc(doc(db, 'users', uid, 'recaps', id), { ...shared, updatedAt: serverTimestamp() });
    } else {
      await setDoc(doc(db, 'users', uid, 'recaps', id), {
        ownerId: uid,
        periodType: item.periodType,
        periodKey: clampStr(item.periodKey, 16),
        ...shared,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}/recaps/${id}`);
  }
}

export async function toggleRecapFavorite(uid: string, id: string, isFavorite: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'recaps', id), {
      isFavorite: Boolean(isFavorite),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/recaps/${id}`);
  }
}

export async function deleteRecap(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'recaps', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/recaps/${id}`);
  }
}

// ---------- Life Events ----------
export async function listEvents(uid: string, maxItems = 100): Promise<LifeEvent[]> {
  return listUserSub<LifeEvent>(uid, 'events', 'date', 'desc', maxItems);
}

export async function saveEvent(
  uid: string,
  item: Omit<LifeEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || safeId('evt');
  try {
    const payload = {
      title: clampStr(item.title, LIMITS.eventTitle) || 'Milestone',
      date: item.date,
      description: clampStr(item.description, LIMITS.eventDescription),
      isImportant: Boolean(item.isImportant),
    };
    if (existingId) {
      await updateDoc(doc(db, 'users', uid, 'events', id), { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(doc(db, 'users', uid, 'events', id), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}/events/${id}`);
  }
}

export async function deleteEvent(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'events', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/events/${id}`);
  }
}

// ---------- Memory Collections / Albums ----------
export async function listCollections(uid: string, maxItems = 60): Promise<MemoryCollection[]> {
  return listUserSub<MemoryCollection>(uid, 'collections', 'updatedAt', 'desc', maxItems);
}

export async function saveCollection(
  uid: string,
  item: Omit<MemoryCollection, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || safeId('col');
  try {
    const payload = {
      name: clampStr(item.name, 80) || 'Untitled Collection',
      description: clampStr(item.description, 400),
      journalIds: clampList(item.journalIds, 60, 128),
      conversationIds: clampList(item.conversationIds, 60, 128),
      mediaIds: clampList(item.mediaIds, 80, 128),
      memoryIds: clampList(item.memoryIds, 80, 128),
    };
    if (existingId) {
      await updateDoc(doc(db, 'users', uid, 'collections', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'collections', id), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(
      err,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      `users/${uid}/collections/${id}`
    );
  }
}

export async function deleteCollection(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'collections', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/collections/${id}`);
  }
}

// ---------- Export All User Data ----------
export async function exportAllUserData(uid: string): Promise<Record<string, unknown>> {
  const [
    profile,
    journals,
    conversations,
    memories,
    moods,
    media,
    reminders,
    goals,
    recaps,
    events,
    collections,
  ] = await Promise.all([
    getUserProfile(uid),
    listJournals(uid, 500),
    listConversations(uid, 200),
    listMemories(uid, 300),
    listMoods(uid, 500),
    listMedia(uid, 300),
    listReminders(uid, 200),
    listGoals(uid, 100),
    listRecaps(uid, 100),
    listEvents(uid, 200),
    listCollections(uid, 100),
  ]);

  const conversationsWithMessages = await Promise.all(
    conversations.map(async (conv) => ({
      ...conv,
      messages: await listMessages(uid, conv.id, 300),
    }))
  );

  return {
    exportedAt: new Date().toISOString(),
    profile,
    journals,
    conversations: conversationsWithMessages,
    memories,
    moods,
    media,
    reminders,
    goals,
    recaps,
    events,
    collections,
  };
}

// ---------- Delete All User Firestore Data (client-side cascade) ----------
export async function deleteAllUserData(uid: string): Promise<void> {
  const subcollections = [
    'memories',
    'moods',
    'media',
    'reminders',
    'goals',
    'recaps',
    'events',
    'collections',
    'settings',
  ];

  // Delete conversations & nested messages
  const convs = await listConversations(uid, 300);
  for (const conv of convs) {
    await deleteConversation(uid, conv.id);
  }

  // Delete journals & nested revisions
  const journals = await listJournals(uid, 500);
  for (const j of journals) {
    await deleteJournal(uid, j.id);
  }

  for (const sub of subcollections) {
    const snap = await getDocs(
      query(collection(db, 'users', uid, sub), where('ownerId', '==', uid), limit(300))
    );
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    if (!snap.empty) await batch.commit();
  }

  await deleteDoc(doc(db, 'users', uid));
}
