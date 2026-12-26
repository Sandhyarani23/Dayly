import type {
  MemoryCategory,
  MoodType,
  PersonalityType,
  ResponseLengthType,
  TtsVoice,
  WritingStyleType,
} from '../types';

export const ASSETS = {
  heroSanctuary: '/src/assets/images/hero_sanctuary_1797957371375.jpg',
  authBackdrop: '/src/assets/images/auth_backdrop_1797957369055.jpg',
  videoDiaryPoster: '/src/assets/images/video_diary_poster_1797957369729.jpg',
  memoriesCover: '/src/assets/images/memories_cover_1797957370526.jpg',
  companionEmblem: '/src/assets/images/companion_emblem_1797957371430.jpg',
} as const;

export const MOODS: Array<{
  value: MoodType;
  label: string;
  score: number;
  color: string;
  description: string;
}> = [
  { value: 'happy', label: 'Happy', score: 9, color: '#2F5D50', description: 'Light, joyful, energized' },
  { value: 'excited', label: 'Excited', score: 9, color: '#B45309', description: 'Eager, inspired, looking ahead' },
  { value: 'peaceful', label: 'Peaceful', score: 8, color: '#477B6C', description: 'Calm, settled, unhurried' },
  { value: 'grateful', label: 'Grateful', score: 8, color: '#3F6212', description: 'Warm, appreciative, grounded' },
  { value: 'neutral', label: 'Neutral', score: 5, color: '#6E6A63', description: 'Steady, quiet, even' },
  { value: 'confused', label: 'Confused', score: 4, color: '#6B7280', description: 'Uncertain, sorting thoughts' },
  { value: 'anxious', label: 'Anxious', score: 3, color: '#9A3412', description: 'Restless, worried, tense' },
  { value: 'stressed', label: 'Stressed', score: 3, color: '#9F1239', description: 'Overloaded, stretched thin' },
  { value: 'sad', label: 'Sad', score: 2, color: '#475569', description: 'Heavy, tender, reflective' },
  { value: 'angry', label: 'Angry', score: 2, color: '#881337', description: 'Frustrated, sharp, stirred up' },
];

export const MOOD_MAP = Object.fromEntries(MOODS.map((m) => [m.value, m])) as Record<
  MoodType,
  (typeof MOODS)[number]
>;

export const PERSONALITIES: Array<{ value: PersonalityType; desc: string }> = [
  { value: 'Supportive', desc: 'Warm empathy and steady encouragement' },
  { value: 'Friendly', desc: 'Natural, curious, and close-friend warmth' },
  { value: 'Calm', desc: 'Unhurried, grounding, gentle phrasing' },
  { value: 'Thoughtful', desc: 'Reflective questions and deeper perspective' },
  { value: 'Motivational', desc: 'Clarity, momentum, and practical encouragement' },
  { value: 'Direct', desc: 'Clear, concise, honest, and grounded' },
];

export const WRITING_STYLES: Array<{ value: WritingStyleType; desc: string }> = [
  { value: 'Conversational', desc: 'Natural everyday rhythm' },
  { value: 'Simple English', desc: 'Clear, easy-to-read phrasing' },
  { value: 'Detailed storytelling', desc: 'Vivid detail drawn from what you shared' },
  { value: 'Emotional', desc: 'Tender focus on inner feelings' },
  { value: 'Concise', desc: 'Brief and focused paragraphs' },
];

export const RESPONSE_LENGTHS: Array<{ value: ResponseLengthType; label: string; desc: string }> = [
  { value: 'balanced', label: 'Balanced', desc: 'Warm, natural medium-length replies' },
  { value: 'short', label: 'Short & concise', desc: 'Quick 2–4 sentence reflections' },
  { value: 'detailed', label: 'Detailed & deep', desc: 'Thorough, thoughtful exploration' },
  { value: 'structured', label: 'Structured', desc: 'Clear headings and bullet takeaways' },
];

export const TTS_VOICES: Array<{ value: TtsVoice; desc: string }> = [
  { value: 'Kore', desc: 'Warm and steady' },
  { value: 'Zephyr', desc: 'Soft and airy' },
  { value: 'Charon', desc: 'Calm and deep' },
  { value: 'Puck', desc: 'Bright and friendly' },
  { value: 'Fenrir', desc: 'Grounded and clear' },
];

export const VOICE_TONES: Array<{ value: string; desc: string }> = [
  { value: 'Warm and gentle', desc: 'Tender, unhurried, and comforting' },
  { value: 'Calm and grounded', desc: 'Quiet, steady, and soothing' },
  { value: 'Bright and friendly', desc: 'Light, encouraging, like a close friend' },
  { value: 'Thoughtful and reflective', desc: 'Curious, nuanced, and deep' },
  { value: 'Direct and clear', desc: 'Concise, practical, and honest' },
];

export const MEMORY_CATEGORIES: Array<{ value: MemoryCategory; label: string }> = [
  { value: 'preference', label: 'Preference' },
  { value: 'event', label: 'Important event' },
  { value: 'goal', label: 'Goal' },
  { value: 'topic', label: 'Recurring topic' },
  { value: 'relationship', label: 'Relationship' },
  { value: 'fact', label: 'Personal fact' },
  { value: 'summary', label: 'Summary' },
];

export const LANGUAGES = [
  'English',
  'Spanish',
  'French',
  'German',
  'Portuguese',
  'Italian',
  'Hindi',
  'Telugu',
  'Tamil',
  'Japanese',
  'Korean',
];

export const DEFAULT_REFLECTION_PROMPTS = [
  'What small moment today deserves to be remembered a year from now?',
  'Where did your energy feel most calm and steady today?',
  'What is one conversation or thought that stayed with you since morning?',
  'If you set down one quiet worry tonight, what would it be?',
  'What felt unexpectedly lighter or kinder than you anticipated today?',
];

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateLong(dateStr: string): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function greetingByTime(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 5) return 'Quiet night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 21) return 'Good evening';
  return 'Good night';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}
