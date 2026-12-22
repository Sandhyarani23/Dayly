// Client-side validation constraints mirroring firebase-blueprint.json & firestore.rules verbatim.
export const LIMITS = {
  id: 128,
  displayName: 120,
  email: 200,
  photoURL: 1000,
  bio: 500,
  appName: 40,
  language: 40,
  journalTitle: 180,
  journalContent: 50000,
  journalSummary: 800,
  tagsMax: 12,
  mediaIdsMax: 20,
  conversationTitle: 160,
  messagePreview: 300,
  messageContent: 20000,
  memoryContent: 600,
  moodNote: 1200,
  mediaTitle: 180,
  mediaDescription: 1000,
  transcript: 30000,
  aiSummary: 3000,
  aiDraft: 20000,
  aiEventsMax: 15,
  aiThemesMax: 12,
  aiTagsMax: 12,
  reminderTitle: 160,
  reminderNote: 500,
  goalTitle: 160,
  goalDescription: 1000,
  recapTitle: 180,
  recapStory: 20000,
  eventTitle: 160,
  eventDescription: 1200,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_PATTERN = /^\d{4}-\d{2}$/;
export const TIME_PATTERN = /^\d{2}:\d{2}$/;

export function clampStr(value: string | undefined | null, max: number): string {
  const s = (value ?? '').trim();
  return s.length > max ? s.slice(0, max) : s;
}

export function clampList(items: string[] | undefined, maxItems: number, maxLen = 60): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => String(item).trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function safeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, LIMITS.id);
}

export function isSafeHttpUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'blob:';
  } catch {
    return false;
  }
}
