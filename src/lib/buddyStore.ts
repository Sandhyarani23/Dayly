import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { BuddyMessage, BuddyPrefs, BuddyStateDoc } from '../types';

export const DEFAULT_BUDDY_PREFS: BuddyPrefs = {
  enabled: true,
  position: 'bottom-right',
  themePreset: 'pastel',
  autoSpeak: false,
  includeMemories: true,
};

const MAX_STORED_MESSAGES = 40;
const MAX_RECENT_SEARCHES = 10;

function cacheKey(uid: string): string {
  return `solis_ai_buddy_v1_${uid}`;
}

export interface BuddyLocalSnapshot {
  messages: BuddyMessage[];
  recentSearches: string[];
  prefs: BuddyPrefs;
}

export function loadBuddyCache(uid: string): BuddyLocalSnapshot | null {
  try {
    const raw = localStorage.getItem(cacheKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BuddyLocalSnapshot>;
    return {
      messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-MAX_STORED_MESSAGES) : [],
      recentSearches: Array.isArray(parsed.recentSearches)
        ? parsed.recentSearches.slice(0, MAX_RECENT_SEARCHES)
        : [],
      prefs: { ...DEFAULT_BUDDY_PREFS, ...(parsed.prefs || {}) },
    };
  } catch {
    return null;
  }
}

export function saveBuddyCache(uid: string, snapshot: BuddyLocalSnapshot): void {
  try {
    localStorage.setItem(
      cacheKey(uid),
      JSON.stringify({
        messages: snapshot.messages.slice(-MAX_STORED_MESSAGES),
        recentSearches: snapshot.recentSearches.slice(0, MAX_RECENT_SEARCHES),
        prefs: snapshot.prefs,
      })
    );
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export async function loadBuddyState(uid: string): Promise<BuddyLocalSnapshot> {
  const cached = loadBuddyCache(uid);
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'buddy', 'main'));
    if (snap.exists()) {
      const data = snap.data() as Omit<BuddyStateDoc, 'id'>;
      let parsedMessages: BuddyMessage[] = [];
      try {
        const arr = JSON.parse(data.messagesJson || '[]');
        if (Array.isArray(arr)) parsedMessages = arr.slice(-MAX_STORED_MESSAGES);
      } catch {
        parsedMessages = [];
      }
      const result: BuddyLocalSnapshot = {
        messages: parsedMessages,
        recentSearches: Array.isArray(data.recentSearches)
          ? data.recentSearches.slice(0, MAX_RECENT_SEARCHES)
          : [],
        prefs: { ...DEFAULT_BUDDY_PREFS, ...(data.prefs || {}) },
      };
      saveBuddyCache(uid, result);
      return result;
    }
  } catch {
    // Fall back to local cache seamlessly if offline or rule propagation pending
  }
  return (
    cached || {
      messages: [],
      recentSearches: [],
      prefs: { ...DEFAULT_BUDDY_PREFS },
    }
  );
}

export async function persistBuddyState(uid: string, snapshot: BuddyLocalSnapshot): Promise<void> {
  const trimmed: BuddyLocalSnapshot = {
    messages: snapshot.messages.slice(-MAX_STORED_MESSAGES),
    recentSearches: snapshot.recentSearches.slice(0, MAX_RECENT_SEARCHES),
    prefs: snapshot.prefs,
  };
  saveBuddyCache(uid, trimmed);

  let messagesJson = JSON.stringify(trimmed.messages);
  // Keep well under Firestore 180 KB rule bound
  let safeMessages = trimmed.messages;
  while (messagesJson.length > 165_000 && safeMessages.length > 2) {
    safeMessages = safeMessages.slice(1);
    messagesJson = JSON.stringify(safeMessages);
  }

  const ref = doc(db, 'users', uid, 'buddy', 'main');
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await setDoc(
        ref,
        {
          ownerId: uid,
          messagesJson,
          recentSearches: trimmed.recentSearches,
          prefs: trimmed.prefs,
          createdAt: existing.data().createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await setDoc(ref, {
        ownerId: uid,
        messagesJson,
        recentSearches: trimmed.recentSearches,
        prefs: trimmed.prefs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Local cache preserves history even if Firestore write momentarily fails
  }
}
