import { listMessages } from './firestore';
import { detectMonthKeyInQuery } from './solisNavRegistry';
import type {
  BuddyRecordCard,
  ChatMessage,
  Conversation,
  GoalItem,
  JournalEntry,
  LifeEvent,
  MediaItem,
  MemoryItem,
  MoodRecord,
  ReminderItem,
  VaultItemDecrypted,
} from '../types';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'when', 'where', 'which', 'who',
  'did', 'does', 'have', 'has', 'had', 'was', 'were', 'are', 'is', 'be', 'been', 'being',
  'about', 'into', 'your', 'mine', 'my', 'me', 'i', 'we', 'our', 'you', 'to', 'of', 'in', 'on',
  'at', 'by', 'as', 'an', 'a', 'it', 'or', 'can', 'could', 'would', 'should', 'please', 'tell',
  'show', 'find', 'open', 'give', 'list', 'get', 'any', 'some', 'all', 'last', 'week', 'month',
  'year', 'day', 'days', 'time', 'first', 'start', 'started', 'begin', 'began', 'remember',
  'discussed', 'discuss', 'talk', 'talked', 'write', 'wrote', 'saved', 'save', 'set', 'make',
  'help', 'how', 'go', 'view', 'see', 'take', 'page', 'section',
]);

// Session-only cache of fetched conversation messages so Spark reads stay minimal.
const messageCache = new Map<string, { messageCount: number; messages: ChatMessage[] }>();

export function clearBuddyMessageCache(): void {
  messageCache.clear();
}

function toIsoDate(raw: unknown, fallback?: string): string {
  if (typeof fallback === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fallback)) {
    return fallback;
  }
  if (!raw) return '';
  let d: Date | null = null;
  if (typeof raw === 'string' || typeof raw === 'number') {
    d = new Date(raw);
  } else if (typeof raw === 'object') {
    if ('toDate' in raw && typeof (raw as { toDate?: unknown }).toDate === 'function') {
      d = (raw as { toDate: () => Date }).toDate();
    } else if ('seconds' in raw && typeof (raw as { seconds?: unknown }).seconds === 'number') {
      d = new Date((raw as { seconds: number }).seconds * 1000);
    }
  }
  if (!d || Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toTimestampLabel(raw: unknown): string | undefined {
  if (!raw) return undefined;
  let d: Date | null = null;
  if (typeof raw === 'string' || typeof raw === 'number') d = new Date(raw);
  else if (typeof raw === 'object') {
    if ('toDate' in raw && typeof (raw as { toDate?: unknown }).toDate === 'function') {
      d = (raw as { toDate: () => Date }).toDate();
    } else if ('seconds' in raw && typeof (raw as { seconds?: unknown }).seconds === 'number') {
      d = new Date((raw as { seconds: number }).seconds * 1000);
    }
  }
  if (!d || Number.isNaN(d.getTime())) return undefined;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function extractTokens(query: string): string[] {
  const cleaned = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return Array.from(new Set(cleaned));
}

function extractDateRange(query: string): { from?: string; to?: string; exactDate?: string } {
  const lower = query.toLowerCase();
  const isoMatch = lower.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) return { exactDate: isoMatch[1], from: isoMatch[1], to: isoMatch[1] };

  const now = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (/\btoday\b/.test(lower)) {
    const t = fmt(now);
    return { exactDate: t, from: t, to: t };
  }
  if (/\byesterday\b/.test(lower)) {
    const y = new Date(now.getTime() - 86_400_000);
    const s = fmt(y);
    return { exactDate: s, from: s, to: s };
  }
  if (/\blast week\b|\bpast week\b|\bthis week\b/.test(lower)) {
    const from = new Date(now.getTime() - 7 * 86_400_000);
    return { from: fmt(from), to: fmt(now) };
  }
  if (/\blast month\b/.test(lower)) {
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: fmt(first), to: fmt(last) };
  }
  if (/\bthis month\b/.test(lower)) {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: fmt(first), to: fmt(now) };
  }
  const monthKey = detectMonthKeyInQuery(query);
  if (monthKey) {
    const [y, m] = monthKey.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const last = new Date(y, m, 0);
    return { from: fmt(first), to: fmt(last) };
  }
  return {};
}

function buildExcerpt(text: string, tokens: string[], maxLen = 220): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const lower = clean.toLowerCase();
  let matchIdx = -1;
  for (const t of tokens) {
    const idx = lower.indexOf(t);
    if (idx >= 0) {
      matchIdx = idx;
      break;
    }
  }
  if (matchIdx <= 0) return `${clean.slice(0, maxLen).trim()}…`;
  const start = Math.max(0, matchIdx - 60);
  const end = Math.min(clean.length, start + maxLen);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end).trim()}${end < clean.length ? '…' : ''}`;
}

function scoreText(text: string, tokens: string[], rawQueryLower: string): number {
  const lower = (text || '').toLowerCase();
  if (!lower) return 0;
  let score = 0;
  if (rawQueryLower.length >= 4 && lower.includes(rawQueryLower)) score += 10;
  for (const tok of tokens) {
    const wordRe = new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (wordRe.test(lower)) score += 6;
    else if (lower.includes(tok)) score += 3;
    else if (tok.length >= 4 && lower.includes(tok.slice(0, tok.length - 1))) score += 1.5;
  }
  return score;
}

function inDateRange(date: string, range: { from?: string; to?: string; exactDate?: string }): boolean {
  if (!date) return false;
  if (range.exactDate) return date === range.exactDate;
  if (range.from && date < range.from) return false;
  if (range.to && date > range.to) return false;
  return true;
}

export interface SearchCorpusInput {
  uid: string;
  query: string;
  journals: JournalEntry[];
  conversations: Conversation[];
  memories: MemoryItem[];
  events: LifeEvent[];
  media: MediaItem[];
  goals: GoalItem[];
  reminders: ReminderItem[];
  moods: MoodRecord[];
  memoryEnabled: boolean;
  journalContextEnabled: boolean;
  // Vault items are strictly ONLY passed when vault is unlocked AND user explicitly opted in!
  unlockedVaultItems?: VaultItemDecrypted[];
  maxResults?: number;
}

export interface BuddySearchResult {
  records: BuddyRecordCard[];
  tokens: string[];
  asksForEarliest: boolean;
  dateRange: { from?: string; to?: string; exactDate?: string };
  searchedVault: boolean;
  totalScanned: {
    journals: number;
    conversations: number;
    messagesScanned: number;
    memories: number;
    events: number;
    videos: number;
    vault: number;
  };
}

export async function searchPersonalRecords(input: SearchCorpusInput): Promise<BuddySearchResult> {
  const {
    uid,
    query,
    journals,
    conversations,
    memories,
    events,
    media,
    goals,
    reminders,
    memoryEnabled,
    journalContextEnabled,
    unlockedVaultItems,
    maxResults = 8,
  } = input;

  const rawLower = query.trim().toLowerCase();
  const tokens = extractTokens(query);
  const dateRange = extractDateRange(query);
  const hasDateFilter = Boolean(dateRange.from || dateRange.to || dateRange.exactDate);
  const asksForEarliest = /\b(first|start|started|begin|began|earliest|originally|initial)\b/i.test(rawLower);

  const candidates: BuddyRecordCard[] = [];
  let messagesScanned = 0;

  // Map conversationId -> linked journalId for rich cross-linking
  const convToJournal = new Map<string, string>();
  for (const j of journals) {
    if (j.sourceConversationId) convToJournal.set(j.sourceConversationId, j.id);
  }

  // 1. Journal Entries
  if (journalContextEnabled) {
    for (const j of journals) {
      const dateMatch = hasDateFilter && inDateRange(j.date, dateRange);
      const text = `${j.title} ${j.content} ${j.summary || ''} ${(j.tags || []).join(' ')} ${j.mood}`;
      let score = scoreText(text, tokens, rawLower);
      if (dateMatch) score += tokens.length === 0 ? 8 : 5;
      if (score > 0) {
        candidates.push({
          id: `journal:${j.id}`,
          kind: 'journal',
          title: j.title,
          date: j.date,
          timestampLabel: toTimestampLabel(j.updatedAt || j.createdAt),
          excerpt: buildExcerpt(j.content || j.summary || j.title, tokens),
          score,
          journalId: j.id,
          conversationId: j.sourceConversationId || undefined,
          monthKey: j.date.slice(0, 7),
          verified: true,
        });
      }
    }
  }

  // 2. Approved Memories (respect memoryEnabled!)
  if (memoryEnabled) {
    for (const m of memories) {
      if (!m.approved) continue;
      const mDate = toIsoDate(m.createdAt, m.date);
      const dateMatch = hasDateFilter && mDate && inDateRange(mDate, dateRange);
      let score = scoreText(`${m.category} ${m.content} ${m.collectionName || ''}`, tokens, rawLower);
      if (dateMatch) score += tokens.length === 0 ? 7 : 4;
      if (score > 0) {
        candidates.push({
          id: `memory:${m.id}`,
          kind: 'memory',
          title: `Saved Memory · ${m.category}`,
          date: mDate || 'Saved',
          timestampLabel: toTimestampLabel(m.createdAt),
          excerpt: buildExcerpt(m.content, tokens),
          score,
          conversationId: m.sourceType === 'chat' ? m.sourceId : undefined,
          journalId: m.sourceType === 'journal' ? m.sourceId : undefined,
          verified: true,
        });
      }
    }
  }

  // 3. Calendar Events
  for (const ev of events) {
    const dateMatch = hasDateFilter && inDateRange(ev.date, dateRange);
    let score = scoreText(`${ev.title} ${ev.description || ''}`, tokens, rawLower);
    if (dateMatch) score += tokens.length === 0 ? 8 : 5;
    if (score > 0) {
      candidates.push({
        id: `event:${ev.id}`,
        kind: 'event',
        title: ev.title,
        date: ev.date,
        timestampLabel: toTimestampLabel(ev.createdAt),
        excerpt: buildExcerpt(ev.description || ev.title, tokens),
        score,
        monthKey: ev.date.slice(0, 7),
        verified: true,
      });
    }
  }

  // 4. Goals & Reminders
  for (const g of goals) {
    const gDate = toIsoDate(g.createdAt, g.targetDate);
    const dateMatch = hasDateFilter && gDate && inDateRange(gDate, dateRange);
    let score = scoreText(`${g.title} ${g.description || ''} ${g.status}`, tokens, rawLower);
    if (dateMatch) score += tokens.length === 0 ? 6 : 3;
    if (/\bgoal|goals|plan|plans|unfinished\b/i.test(rawLower)) score += 3;
    if (score > 0) {
      candidates.push({
        id: `goal:${g.id}`,
        kind: 'goal',
        title: `Goal: ${g.title} (${g.progress}%)`,
        date: gDate || 'Active',
        excerpt: buildExcerpt(g.description || `Status: ${g.status} · ${g.progress}% complete`, tokens),
        score,
        verified: true,
      });
    }
  }

  for (const rem of reminders) {
    const dateMatch = hasDateFilter && inDateRange(rem.date, dateRange);
    let score = scoreText(`${rem.title} ${rem.note || ''} ${rem.type}`, tokens, rawLower);
    if (dateMatch) score += tokens.length === 0 ? 6 : 3;
    if (/\breminder|reminders|upcoming|schedule\b/i.test(rawLower)) score += 3;
    if (score > 0) {
      candidates.push({
        id: `reminder:${rem.id}`,
        kind: 'reminder',
        title: rem.title,
        date: rem.date,
        timestampLabel: `${rem.date} at ${rem.time}`,
        excerpt: buildExcerpt(rem.note || `${rem.type} reminder · ${rem.time} (${rem.repeat})`, tokens),
        score,
        verified: true,
      });
    }
  }

  // 5. Video Diary Transcripts & Media Summaries
  for (const med of media) {
    const dateMatch = hasDateFilter && inDateRange(med.date, dateRange);
    const text = `${med.title} ${med.description || ''} ${med.transcript || ''} ${med.aiSummary || ''} ${(med.aiThemes || []).join(' ')} ${(med.aiSuggestedTags || []).join(' ')}`;
    let score = scoreText(text, tokens, rawLower);
    if (dateMatch) score += tokens.length === 0 ? 6 : 4;
    if (score > 0 && (med.transcript || med.aiSummary || tokens.length > 0)) {
      candidates.push({
        id: `media:${med.id}`,
        kind: 'video-diary',
        title: med.title,
        date: med.date,
        timestampLabel: toTimestampLabel(med.createdAt),
        excerpt: buildExcerpt(med.transcript || med.aiSummary || med.description || med.title, tokens),
        score,
        journalId: med.journalId || undefined,
        monthKey: med.monthKey,
        verified: true,
      });
    }
  }

  // 6. Conversations & Chat Messages (fetch messages smartly & cache per session)
  const convScoreMap = new Map<string, number>();
  for (const c of conversations) {
    const cDate = toIsoDate(c.createdAt || c.updatedAt, c.dateKey);
    const dateMatch = hasDateFilter && cDate && inDateRange(cDate, dateRange);
    let score = scoreText(`${c.title} ${c.lastMessagePreview || ''}`, tokens, rawLower);
    if (dateMatch) score += tokens.length === 0 ? 7 : 4;
    convScoreMap.set(c.id, score);
  }

  // Prioritize conversations that match title/preview/date, plus a small recent set for deep message keyword search
  const orderedConvs = [...conversations].sort((a, b) => {
    const sa = convScoreMap.get(a.id) || 0;
    const sb = convScoreMap.get(b.id) || 0;
    if (sb !== sa) return sb - sa;
    const da = toIsoDate(a.updatedAt || a.createdAt, a.dateKey);
    const db = toIsoDate(b.updatedAt || b.createdAt, b.dateKey);
    return asksForEarliest ? da.localeCompare(db) : db.localeCompare(da);
  });

  // Scan up to 18 candidate conversations to keep Spark plan reads low while still answering topic queries accurately
  const toScan = tokens.length > 0 || hasDateFilter ? orderedConvs.slice(0, 18) : orderedConvs.slice(0, 8);
  await Promise.all(
    toScan.map(async (conv) => {
      const cDate = toIsoDate(conv.createdAt || conv.updatedAt, conv.dateKey);
      let msgs: ChatMessage[] = [];
      const cached = messageCache.get(`${uid}:${conv.id}`);
      if (cached && cached.messageCount === conv.messageCount) {
        msgs = cached.messages;
      } else if (conv.messageCount > 0) {
        try {
          msgs = await listMessages(uid, conv.id, 120);
          messageCache.set(`${uid}:${conv.id}`, { messageCount: conv.messageCount, messages: msgs });
        } catch {
          msgs = [];
        }
      }
      messagesScanned += msgs.length;

      let bestScore = convScoreMap.get(conv.id) || 0;
      let bestMsg: ChatMessage | null = null;
      let earliestMatchMsg: ChatMessage | null = null;
      for (const m of msgs) {
        const ms = scoreText(m.content, tokens, rawLower);
        if (ms > 0) {
          if (!earliestMatchMsg) earliestMatchMsg = m;
          if (ms >= bestScore) {
            bestScore = ms + 2; // Message-level match boosts relevance
            bestMsg = m;
          }
        }
      }

      const chosenMsg = asksForEarliest && earliestMatchMsg ? earliestMatchMsg : bestMsg;
      if (bestScore > 0) {
        const msgDate = chosenMsg ? toIsoDate(chosenMsg.createdAt, cDate) : cDate;
        candidates.push({
          id: `conversation:${conv.id}`,
          kind: 'conversation',
          title: conv.title,
          date: msgDate || cDate || 'Unknown date',
          timestampLabel: toTimestampLabel(chosenMsg?.createdAt || conv.createdAt),
          excerpt: buildExcerpt(chosenMsg?.content || conv.lastMessagePreview || conv.title, tokens),
          score: bestScore,
          conversationId: conv.id,
          journalId: conv.journalId || convToJournal.get(conv.id) || undefined,
          monthKey: (msgDate || cDate || '').slice(0, 7) || undefined,
          verified: true,
        });
      }
    })
  );

  // 7. Explicitly authorized unlocked Private Vault items ONLY (never passed while locked!)
  const searchedVault = Boolean(unlockedVaultItems && unlockedVaultItems.length > 0);
  if (unlockedVaultItems && unlockedVaultItems.length > 0) {
    for (const v of unlockedVaultItems) {
      const dateMatch = hasDateFilter && inDateRange(v.meta.date, dateRange);
      const text = `${v.payload.title} ${v.payload.body || ''} ${v.payload.summary || ''} ${(v.payload.tags || []).join(' ')}`;
      let score = scoreText(text, tokens, rawLower);
      if (dateMatch) score += tokens.length === 0 ? 6 : 4;
      if (score > 0) {
        candidates.push({
          id: `vault:${v.meta.id}`,
          kind: 'vault',
          title: `[Vault] ${v.payload.title}`,
          date: v.meta.date,
          excerpt: buildExcerpt(v.payload.body || v.payload.summary || v.payload.title, tokens),
          score,
          verified: true,
        });
      }
    }
  }

  // Sort: if asking "when did I first/start...", prioritize earliest matching date among strong hits
  candidates.sort((a, b) => {
    if (asksForEarliest && tokens.length > 0) {
      const strongA = a.score >= 4 ? 1 : 0;
      const strongB = b.score >= 4 ? 1 : 0;
      if (strongB !== strongA) return strongB - strongA;
      const da = /^\d{4}-\d{2}-\d{2}$/.test(a.date) ? a.date : '9999-99-99';
      const db = /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : '9999-99-99';
      if (da !== db) return da.localeCompare(db);
    }
    if (b.score !== a.score) return b.score - a.score;
    return (b.date || '').localeCompare(a.date || '');
  });

  // Deduplicate by id
  const unique: BuddyRecordCard[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    unique.push(c);
    if (unique.length >= maxResults) break;
  }

  return {
    records: unique,
    tokens,
    asksForEarliest,
    dateRange,
    searchedVault,
    totalScanned: {
      journals: journals.length,
      conversations: conversations.length,
      messagesScanned,
      memories: memories.filter((m) => m.approved).length,
      events: events.length,
      videos: media.length,
      vault: unlockedVaultItems?.length || 0,
    },
  };
}
