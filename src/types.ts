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

export type SeasonType = 'winter' | 'spring' | 'summer' | 'autumn';
export type SeasonMode = 'auto' | 'manual' | 'off';
export type BgTintType = 'default' | 'paper' | 'soft' | 'crisp';
export type FontStyleType = 'serif' | 'sans' | 'editorial';
export type MemoryFrequencyType = 'daily' | 'weekly' | 'monthly';

export type TtsVoice = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type MemoryCategory =
  | 'preference'
  | 'event'
  | 'goal'
  | 'topic'
  | 'relationship'
  | 'fact'
  | 'summary';

export interface ChatThemeConfig {
  presetId: string;
  bgType: 'solid' | 'gradient' | 'image';
  bgColor: string;
  bgColor2?: string;
  bgGradientAngle?: number;
  bgImageUrl?: string;
  bgOpacity?: number; // 0.1 - 1
  bgBlur?: number; // 0 - 16
  userBubbleColor: string;
  userTextColor: string;
  aiBubbleColor: string;
  aiTextColor: string;
  accentColor?: string;
  customPalette?: string[];
}

export type NavSection =
  | 'dashboard'
  | 'companion'
  | 'journal'
  | 'video-diary'
  | 'gallery'
  | 'community'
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
  voiceSpeed?: number; // 0.75 - 1.25
  voiceTone?: string;
  voiceAutoRecord?: boolean;
  voiceAccessConsent?: VoiceAccessConsent;
  autoSpeakReplies?: boolean;
  notificationsEnabled: boolean;
  memoryEnabled: boolean;
  journalContextEnabled: boolean;
  // Seasonal & Theme customization
  seasonMode?: SeasonMode;
  manualSeason?: SeasonType;
  hemisphere?: 'north' | 'south';
  accentColor?: string;
  bgTint?: BgTintType;
  fontStyle?: FontStyleType;
  customPaletteJson?: string;
  // AI-initiated Memories & Recaps controls
  autoMemorySuggestions?: boolean;
  autoRecapGeneration?: boolean;
  askBeforeSavingMemory?: boolean;
  memoryFrequency?: MemoryFrequencyType;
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
  isMemory?: boolean;
  wordCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JournalRevision {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  summary?: string;
  mood: MoodType;
  moodIntensity?: number;
  note?: string;
  createdAt?: unknown;
}

export interface Conversation {
  id: string;
  ownerId: string;
  title: string;
  lastMessagePreview: string;
  messageCount: number;
  pinned?: boolean;
  archived?: boolean;
  isMemory?: boolean;
  journalId?: string;
  dateKey?: string;
  chatThemeJson?: string;
  sessionMode?: 'text' | 'voice' | 'mixed';
  voiceStartedAt?: string;
  voiceEndedAt?: string;
  voiceDurationSec?: number;
  voiceName?: string;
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
  sourceType?: 'chat' | 'journal' | 'video' | 'photo' | 'manual' | 'ai';
  sourceId?: string;
  date?: string;
  collectionName?: string;
  isFavorite?: boolean;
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
  isMemory?: boolean;
  inGallery?: boolean;
  collectionName?: string;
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
  periodType: 'daily' | 'weekly' | 'monthly' | 'yearly';
  periodKey: string;
  title: string;
  story: string;
  events?: string[];
  highlights?: string[];
  achievements?: string[];
  moodSummary?: string;
  reflectionPrompt?: string;
  mediaIds?: string[];
  isFavorite?: boolean;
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

export interface MemoryCollection {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  journalIds?: string[];
  conversationIds?: string[];
  mediaIds?: string[];
  memoryIds?: string[];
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

// ---------- Global Color Palette Customization ----------
export interface CustomColorPalette {
  id?: string;
  name?: string;
  bg?: string;
  surface?: string;
  inset?: string;
  border?: string;
  ink?: string;
  muted?: string;
  accent?: string;
  sidebarBg?: string;
  navActiveBg?: string;
  iconColor?: string;
  buttonBg?: string;
  buttonText?: string;
  calendarHighlight?: string;
  gradientEnabled?: boolean;
  gradientFrom?: string;
  gradientTo?: string;
  savedPalettes?: Array<{
    id: string;
    name: string;
    colors: {
      bg: string;
      surface: string;
      inset: string;
      border: string;
      ink: string;
      muted: string;
      accent: string;
      sidebarBg?: string;
      navActiveBg?: string;
      iconColor?: string;
      buttonBg?: string;
      buttonText?: string;
      calendarHighlight?: string;
      gradientEnabled?: boolean;
      gradientFrom?: string;
      gradientTo?: string;
    };
  }>;
}

// ---------- Community & Social Types ----------
export const COMMUNITY_CATEGORIES = [
  'Reflection',
  'Mindfulness',
  'Gratitude',
  'Growth',
  'Creativity',
  'Relationships',
  'Wellness',
  'Travel & Moments',
  'Daily Life',
] as const;

export type CommunityCategory = (typeof COMMUNITY_CATEGORIES)[number];

export interface PublicProfile {
  id: string; // uid
  ownerId: string;
  displayName: string;
  photoURL?: string;
  bio?: string;
  interests?: string[];
  isDiscoverable: boolean;
  allowFriendRequests: boolean;
  showActivityToFriends: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicJournalPost {
  id: string;
  authorId: string;
  authorName: string;
  authorPhoto?: string;
  title: string;
  content: string;
  summary?: string;
  category: string;
  tags?: string[];
  mood?: MoodType;
  mediaUrls?: string[];
  likeCount: number;
  commentCount: number;
  bookmarkCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicComment {
  id: string;
  authorId: string;
  authorName: string;
  authorPhoto?: string;
  content: string;
  createdAt?: unknown;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  fromName: string;
  fromPhoto?: string;
  fromPhotoURL?: string;
  toUid: string;
  toName: string;
  toPhoto?: string;
  toPhotoURL?: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Friendship {
  id: string; // sorted `${uidA}_${uidB}`
  members: string[];
  memberNames: Record<string, string>;
  memberPhotos?: Record<string, string>;
  createdAt?: unknown;
}

export interface FollowRecord {
  id: string; // `${followerId}_${targetId}`
  followerId: string;
  targetId: string;
  createdAt?: unknown;
}

export interface CommunityGroup {
  id: string;
  name: string;
  description: string;
  category: string;
  visibility: 'public' | 'private';
  coverUrl?: string;
  creatorId: string;
  adminIds: string[];
  moderatorIds: string[];
  tags?: string[];
  memberCount: number;
  postCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroupMember {
  id: string; // uid
  uid?: string;
  userId: string;
  displayName: string;
  photoURL?: string;
  role: 'admin' | 'moderator' | 'member';
  status: 'active' | 'invited';
  joinedAt?: unknown;
}

export interface GroupPost {
  id: string;
  groupId: string;
  authorId: string;
  authorName: string;
  authorPhoto?: string;
  title?: string;
  content: string;
  mediaUrl?: string;
  pinned: boolean;
  reactionCount: number;
  commentCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StoryAudience = 'public' | 'friends' | 'selected' | 'private';

export interface StoryItem {
  id: string;
  authorId: string;
  authorName: string;
  authorPhoto?: string;
  kind: 'photo' | 'video' | 'text' | 'journal';
  mediaUrl?: string;
  caption?: string;
  textContent?: string;
  sticker?: string;
  backgroundColor?: string;
  bgGradient?: string;
  audience: StoryAudience;
  allowedUserIds?: string[];
  archived: boolean;
  isHighlight: boolean;
  highlightTitle?: string;
  reactionCount: number;
  expiresAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoryReply {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  createdAt?: unknown;
}

export interface JournalBookmark {
  id: string; // postId
  ownerId: string;
  postId: string;
  title: string;
  authorName: string;
  category: string;
  createdAt?: unknown;
}

export interface BlockedUser {
  id: string; // blockedUid
  ownerId: string;
  blockedUid: string;
  blockedName: string;
  createdAt?: unknown;
}

export interface ModerationReport {
  id: string;
  reporterId: string;
  targetType: 'journal' | 'comment' | 'user' | 'group' | 'group_post' | 'story';
  targetId: string;
  targetAuthorId?: string;
  reason: string;
  details?: string;
  status: 'open' | 'reviewed';
  createdAt?: unknown;
}
