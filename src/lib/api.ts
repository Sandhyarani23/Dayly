import { auth } from './firebase';
import type {
  AvatarCapability,
  MoodType,
  WeeklyInsightResult,
} from '../types';

async function authHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to continue.');
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = await authHeaders();
  const res = await fetch(path, {
    ...init,
    headers: {
      ...headers,
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) msg = json.error;
    } catch {
      // keep default
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export async function streamCompanionChat(params: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  context: {
    displayName?: string;
    personality?: string;
    writingStyle?: string;
    responseLength?: string;
    customInstructions?: string;
    language?: string;
    appName?: string;
    memories?: Array<{ category: string; content: string }>;
    recentJournals?: Array<{ date: string; title: string; mood?: string; summary?: string }>;
    recentMoods?: Array<{ date: string; mood: string; intensity: number }>;
  };
  attachment?: File;
  onDelta: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const headers = await authHeaders();
  let res: Response;

  if (params.attachment) {
    const form = new FormData();
    form.append('file', params.attachment, params.attachment.name);
    form.append('messages', JSON.stringify(params.messages));
    form.append('context', JSON.stringify(params.context));
    res = await fetch('/api/ai/chat-with-attachment', {
      method: 'POST',
      headers,
      body: form,
      signal: params.signal,
    });
  } else {
    res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: params.messages,
        context: params.context,
      }),
      signal: params.signal,
    });
  }

  if (!res.ok || !res.body) {
    let msg = `Chat error (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) msg = json.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr) continue;
      const payload = JSON.parse(jsonStr) as {
        type: 'delta' | 'done' | 'error';
        text?: string;
        error?: string;
      };
      if (payload.type === 'error') {
        throw new Error(payload.error || 'Companion response interrupted.');
      }
      if (payload.type === 'delta' && payload.text) {
        fullText += payload.text;
        params.onDelta(payload.text);
      }
      if (payload.type === 'done' && payload.text && !fullText) {
        fullText = payload.text;
      }
    }
  }
  return fullText;
}

export async function generateJournalFromChat(params: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  writingStyle?: string;
  language?: string;
  date?: string;
}): Promise<{
  title: string;
  content: string;
  summary: string;
  mood: MoodType;
  moodIntensity: number;
  tags: string[];
  date: string;
}> {
  return apiFetch('/api/ai/generate-journal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

export async function extractMemoriesFromChat(params: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  existingMemories?: string[];
}): Promise<{ suggestions: Array<{ category: string; content: string }> }> {
  return apiFetch('/api/ai/extract-memories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

export async function suggestMoodFromText(text: string): Promise<{
  mood: MoodType;
  intensity: number;
  note: string;
}> {
  return apiFetch('/api/ai/suggest-mood', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
}

export async function fetchReflectionPrompt(params: {
  recentMoods?: string[];
  recentTopics?: string[];
  timeOfDay?: string;
}): Promise<{ prompt: string }> {
  return apiFetch('/api/ai/reflection-prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

export async function analyzeVideoFile(file: Blob, fileName: string): Promise<{
  transcript: string;
  summary: string;
  events: string[];
  emotionalThemes: string[];
  suggestedMood: MoodType;
  suggestedTags: string[];
  journalDraft: string;
}> {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const extMap: Record<string, string> = {
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    mkv: 'video/x-matroska',
    ogg: 'video/ogg',
    ogv: 'video/ogg',
    '3gp': 'video/3gpp',
  };
  const rawMime = (file.type || '').split(';')[0].trim().toLowerCase();
  const normalizedMime = rawMime.startsWith('video/') ? rawMime : extMap[ext] || 'video/mp4';
  const safeBlob =
    file.type !== normalizedMime ? new Blob([file], { type: normalizedMime }) : file;
  const form = new FormData();
  form.append('video', safeBlob, fileName);
  return apiFetch('/api/ai/analyze-video', {
    method: 'POST',
    body: form,
  });
}

export async function transcribeAudioBlob(blob: Blob, fileName = 'voice.webm'): Promise<{ transcript: string }> {
  const form = new FormData();
  form.append('audio', blob, fileName);
  return apiFetch('/api/ai/transcribe', {
    method: 'POST',
    body: form,
  });
}

export async function synthesizeSpeech(text: string, voice = 'Kore'): Promise<{ audioBase64: string; mimeType: string }> {
  return apiFetch('/api/ai/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice }),
  });
}

export async function fetchLiveVoiceInfo(): Promise<{
  model: string;
  configured: boolean;
  voices: Array<{ name: string; label: string; desc: string; tone: string; category: 'core' | 'extended' }>;
}> {
  return apiFetch('/api/voice/voices');
}

export async function generateWeeklyInsights(payload: {
  periodLabel: string;
  journals: Array<{ date: string; title: string; mood?: string; tags?: string[]; excerpt: string }>;
  moods: Array<{ date: string; mood: string; intensity: number }>;
  goals?: Array<{ title: string; status: string; progress: number }>;
}): Promise<WeeklyInsightResult> {
  return apiFetch('/api/ai/weekly-insights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function generateMonthlyRecap(payload: {
  monthLabel: string;
  journals: Array<{ date: string; title: string; mood?: string; excerpt: string }>;
  moods: Array<{ date: string; mood: string; intensity: number }>;
  events?: Array<{ date: string; title: string; description?: string }>;
  mediaTitles?: string[];
}): Promise<{
  title: string;
  story: string;
  events: string[];
  highlights: string[];
  achievements: string[];
  moodSummary: string;
  reflectionPrompt: string;
}> {
  return apiFetch('/api/ai/monthly-recap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export interface MemoryReelSlide {
  mediaId: string;
  caption: string;
  dateLabel: string;
  motion: 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right';
  filter: 'natural' | 'warm' | 'soft-film' | 'golden';
}

export interface MemoryReelPlan {
  title: string;
  subtitle: string;
  theme: 'warm-film' | 'botanical' | 'golden-hour' | 'midnight';
  musicVibe: 'calm-piano' | 'warm-ambient' | 'lofi-breeze';
  narrationScript: string;
  slides: MemoryReelSlide[];
}

export async function generateMemoryReel(payload: {
  monthLabel: string;
  items: Array<{ id: string; title: string; date: string; description?: string; url?: string }>;
  journals?: Array<{ date: string; title: string; mood?: string; excerpt: string }>;
  moods?: Array<{ date: string; mood: string; intensity: number }>;
}): Promise<MemoryReelPlan> {
  return apiFetch('/api/ai/memory-reel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function generateChatTitle(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
): Promise<{ title: string }> {
  return apiFetch('/api/ai/generate-title', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages }),
  });
}

export async function updateJournalFromChat(payload: {
  existingJournal: {
    title: string;
    content: string;
    summary?: string;
    mood: MoodType;
    moodIntensity?: number;
    tags?: string[];
  };
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  writingStyle?: string;
  language?: string;
}): Promise<{
  title: string;
  content: string;
  summary: string;
  mood: MoodType;
  moodIntensity: number;
  tags: string[];
  changeSummary: string;
}> {
  return apiFetch('/api/ai/update-journal-from-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function suggestMemoriesAndConnections(payload: {
  journals: Array<{ id: string; date: string; title: string; mood?: string; excerpt: string }>;
  conversations?: Array<{ id: string; date?: string; title: string; preview: string }>;
  mediaTitles?: Array<{ id: string; date: string; title: string; type: string }>;
  existingMemories?: string[];
}): Promise<{
  suggestions: Array<{
    category: 'preference' | 'event' | 'goal' | 'topic' | 'relationship' | 'fact' | 'summary';
    content: string;
    date: string;
    sourceType: 'chat' | 'journal' | 'video' | 'photo' | 'ai';
    sourceId?: string;
  }>;
  connections: Array<{ title: string; description: string; dates: string[] }>;
}> {
  return apiFetch('/api/ai/suggest-memories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function generatePeriodRecap(payload: {
  periodType: 'daily' | 'weekly' | 'monthly' | 'yearly';
  periodLabel: string;
  journals: Array<{ date: string; title: string; mood?: string; excerpt: string }>;
  moods: Array<{ date: string; mood: string; intensity: number }>;
  events?: Array<{ date: string; title: string; description?: string }>;
  mediaTitles?: string[];
  chatSummaries?: Array<{ title: string; preview: string }>;
}): Promise<{
  title: string;
  story: string;
  events: string[];
  highlights: string[];
  achievements: string[];
  moodSummary: string;
  reflectionPrompt: string;
}> {
  return apiFetch('/api/ai/generate-recap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function getAvatarCapability(): Promise<AvatarCapability> {
  return apiFetch('/api/ai/avatar-capability');
}

export interface MediaStorageStatus {
  configured: boolean;
  provider: 'cloudinary';
  missingKeys: string[];
  warnings?: string[];
}

export interface CloudinarySignedUpload {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  fullPublicId: string;
  resourceType: 'image' | 'video' | 'raw';
  overwrite: string;
  uploadUrl: string;
}

export async function getMediaStorageStatus(): Promise<MediaStorageStatus> {
  return apiFetch('/api/media/status');
}

export async function requestCloudinaryUploadSignature(params: {
  mediaId: string;
  mediaType: 'photo' | 'video' | 'audio' | 'vault';
}): Promise<CloudinarySignedUpload> {
  return apiFetch('/api/media/sign-upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

export async function deleteCloudinaryMedia(params: {
  publicId: string;
  resourceType: 'image' | 'video' | 'raw';
}): Promise<{ ok: boolean; result: string }> {
  return apiFetch('/api/media/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

// ---------- Community AI Helpers ----------
export async function sanitizeJournalForPublic(payload: {
  title: string;
  content: string;
}): Promise<{
  safeTitle: string;
  safeContent: string;
  summary: string;
  category: string;
  tags: string[];
  redactionsMade: string[];
}> {
  return apiFetch('/api/ai/sanitize-journal-public', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function generateCommunityMeta(payload: {
  text: string;
  kind?: 'story' | 'journal' | 'group_post';
}): Promise<{
  caption: string;
  summary: string;
  category: string;
  tags: string[];
}> {
  return apiFetch('/api/ai/community-meta', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function discoverCommunityByInterests(payload: {
  interests: string[];
  availableGroups: Array<{ id: string; name: string; category: string; description: string }>;
  availableJournals: Array<{ id: string; title: string; category: string; summary: string }>;
}): Promise<{
  recommendedGroupIds: string[];
  recommendedJournalIds: string[];
  reasoning: string;
}> {
  return apiFetch('/api/ai/community-discover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function summarizeGroupDiscussion(payload: {
  groupName: string;
  posts: Array<{ authorName: string; content: string }>;
}): Promise<{
  summary: string;
  keyTakeaways: string[];
  tone: string;
}> {
  return apiFetch('/api/ai/summarize-discussion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function generateCommunityHighlights(payload: {
  journals: Array<{ title: string; category: string; summary: string; likeCount: number }>;
  groupPosts?: Array<{ groupName: string; content: string }>;
}): Promise<{
  headline: string;
  overview: string;
  featuredThemes: string[];
  highlights: string[];
}> {
  return apiFetch('/api/ai/community-highlights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

// ---------- Solis AI Buddy ----------
export interface BuddyApiResponse {
  confidence: 'verified' | 'partial' | 'not_found' | 'guidance';
  verifiedAnswer: string;
  aiReflection?: string;
  speechReply: string;
  citedRecordIds: string[];
  followUpSuggestions?: string[];
  proposedActions: Array<{
    type:
      | 'navigate'
      | 'open_conversation'
      | 'open_journal'
      | 'open_voice'
      | 'open_video'
      | 'open_date'
      | 'open_theme_studio'
      | 'create_journal_draft'
      | 'create_reminder'
      | 'save_memory';
    label: string;
    description: string;
    requiresConfirmation: boolean;
    route?: string;
    conversationId?: string;
    journalId?: string;
    date?: string;
    time?: string;
    monthKey?: string;
    title?: string;
    content?: string;
    mood?: string;
    category?: string;
    prompt?: string;
  }>;
}

export async function askSolisBuddy(payload: {
  query: string;
  currentRoute: string;
  routeRegistry: string;
  displayName?: string;
  personality?: string;
  language?: string;
  todayDate?: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  evidence: Array<{
    id: string;
    kind: string;
    title: string;
    date: string;
    timestampLabel?: string;
    excerpt: string;
    conversationId?: string;
    journalId?: string;
    monthKey?: string;
  }>;
  asksForEarliest?: boolean;
  vaultIncludedByUser?: boolean;
}): Promise<BuddyApiResponse> {
  return apiFetch('/api/ai/buddy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}


