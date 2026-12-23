export type MoodType =
  | 'happy'
  | 'excited'
  | 'peaceful'
  | 'grateful'
  | 'neutral'
  | 'sad'
  | 'anxious'
  | 'stressed'
  | 'angry'
  | 'confused';

export type PersonalityType =
  | 'Friendly'
  | 'Supportive'
  | 'Calm'
  | 'Motivational'
  | 'Thoughtful'
  | 'Direct';

export type WritingStyleType =
  | 'Conversational'
  | 'Simple English'
  | 'Detailed storytelling'
  | 'Emotional'
  | 'Concise';

export type ResponseLengthType = 'balanced' | 'short' | 'detailed' | 'structured';

export type VoiceAccessConsent = 'unset' | 'granted' | 'denied';

export type TtsVoice = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type MemoryCategory =
  | 'preference'
  | 'event'
  | 'goal'
  | 'topic'
  | 'relationship'
  | 'fact'
  | 'summary';

export type NavSection =
  | 'dashboard'
  | 'companion'
  | 'journal'
  | 'video-diary'
  | 'gallery'
  | 'moods'
  | 'memories'
  | 'insights'
  | 'reminders'
  | 'search'
  | 'settings';

export interface UserProfile {
  id: string;
  ownerId: string;
  displayName: string;
  email: string;
  photoURL?: string;
  bio?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserSettings {
  ownerId: string;
  appName: string;
  theme: 'light' | 'dark' | 'system';
  personality: PersonalityType;
  writingStyle: WritingStyleType;
  responseLength?: ResponseLengthType;
  customInstructions?: string;
  language: string;
  ttsVoice?: TtsVoice;
  voiceAccessConsent?: VoiceAccessConsent;
  autoSpeakReplies?: boolean;
  notificationsEnabled: boolean;
  memoryEnabled: boolean;
  journalContextEnabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JournalEntry {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  summary?: string;
  date: string; // YYYY-MM-DD
  mood: MoodType;
  moodIntensity?: number;
  tags?: string[];
  mediaIds?: string[];
  sourceConversationId?: string;
  isDraft: boolean;
  isFavorite: boolean;
  wordCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Conversation {
  id: string;
  ownerId: string;
  title: string;
  lastMessagePreview: string;
  messageCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ChatAttachmentKind = 'image' | 'video' | 'document';

export interface ChatMessage {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  isVoice?: boolean;
  attachmentName?: string;
  attachmentMimeType?: string;
  attachmentKind?: ChatAttachmentKind;
  attachmentUrl?: string;
  attachmentSizeBytes?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MemoryItem {
  id: string;
  ownerId: string;
  category: MemoryCategory;
  content: string;
  approved: boolean;
  source: 'manual' | 'ai_suggested';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MoodRecord {
  id: string;
  ownerId: string;
  date: string;
  mood: MoodType;
  intensity: number;
  note?: string;
  isAiSuggested: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MediaItem {
  id: string;
  ownerId: string;
  type: 'photo' | 'video' | 'audio';
  title: string;
  description?: string;
  mimeType: string;
  sizeBytes: number;
  storageUrl?: string;
  storagePath?: string;
  storageProvider?: 'cloudinary';
  cloudinaryAssetId?: string;
  cloudinaryPublicId?: string;
  cloudinaryResourceType?: 'image' | 'video' | 'raw';
  cloudinaryFormat?: string;
  date: string;
  monthKey: string;
  year: number;
  isFavorite: boolean;
  durationSeconds?: number;
  transcript?: string;
  aiSummary?: string;
  aiEvents?: string[];
  aiThemes?: string[];
  aiSuggestedMood?: string;
  aiSuggestedTags?: string[];
  aiDraft?: string;
  processingStatus: 'none' | 'processing' | 'completed' | 'error';
  processingError?: string;
  journalId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReminderItem {
  id: string;
  ownerId: string;
  title: string;
  type: 'journal' | 'video' | 'mood' | 'custom';
  date: string;
  time: string;
  repeat: 'none' | 'daily' | 'weekly' | 'monthly';
  completed: boolean;
  note?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GoalItem {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  status: 'active' | 'completed' | 'paused';
  progress: number;
  targetDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RecapItem {
  id: string;
  ownerId: string;
  periodType: 'weekly' | 'monthly';
  periodKey: string;
  title: string;
  story: string;
  events?: string[];
  highlights?: string[];
  achievements?: string[];
  moodSummary?: string;
  reflectionPrompt?: string;
  mediaIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LifeEvent {
  id: string;
  ownerId: string;
  title: string;
  date: string;
  description?: string;
  isImportant: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AvatarCapability {
  configured: boolean;
  provider: string | null;
  capabilities: {
    animatedExpressions: boolean;
    voiceInteraction: boolean;
    lipSync: boolean;
    facialMovement: boolean;
    naturalGestures: boolean;
  };
  notes: string;
}

export interface WeeklyInsightResult {
  summary: string;
  recurringThemes: string[];
  moodObservation: string;
  achievements: string[];
  gentleSuggestions: string[];
  reflectionQuestion: string;
}
