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
  | 'vault'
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

// ---------- Solis Private Vault (Client-Side Encrypted) ----------
export type VaultItemKind =
  | 'photo'
  | 'video'
  | 'video-diary'
  | 'chat'
  | 'journal'
  | 'memory'
  | 'note'
  | 'document';

export interface VaultWrappedKey {
  salt: string; // base64 random 16-byte salt
  iv: string; // base64 random 12-byte GCM IV
  ciphertext: string; // base64 AES-256-GCM wrapped DEK
  iterations: number; // PBKDF2-SHA256 iteration count
  algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
}

export interface VaultPasskeyMeta {
  credentialId: string; // base64url
  label: string;
  prfSupported: boolean;
  wrappedDek?: VaultWrappedKey; // Only populated when WebAuthn PRF derives a real local key
  createdAtIso: string;
}

export interface VaultConfigDoc {
  id: string; // 'main'
  ownerId: string;
  version: number;
  wrappedDekByPassword: VaultWrappedKey;
  wrappedDekByRecovery: VaultWrappedKey;
  wrappedDekByPin?: VaultWrappedKey;
  pinEnabled: boolean;
  autoLockMinutes: number; // 0 = manual only, else 1 | 5 | 15 | 30 | 60
  lockOnTabHidden: boolean;
  hideSensitivePreviews: boolean;
  passkey?: VaultPasskeyMeta;
  failedAttempts?: number;
  recoveryKeyHint?: string; // Last 4 chars only, for identifying backup
  createdAt?: unknown;
  updatedAt?: unknown;
}

/**
 * Non-sensitive structural record stored in Firestore under users/{uid}/vaultItems/{itemId}.
 * All titles, bodies, tags, folders, MIME types, filenames, chat messages, journal revisions,
 * and relationship IDs live strictly inside the AES-256-GCM encrypted payloadCiphertext.
 */
export interface VaultItemDoc {
  id: string;
  ownerId: string;
  kind: VaultItemKind;
  date: string; // YYYY-MM-DD (used for date filtering without exposing content)
  isFavorite: boolean;
  hasMedia: boolean;
  sizeBytes: number;
  cloudinaryPublicId?: string;
  cloudinaryResourceType?: 'raw';
  storageUrl?: string;
  payloadIv: string; // base64 12-byte IV
  payloadCiphertext: string; // base64 AES-256-GCM ciphertext of VaultDecryptedPayload
  schemaVersion: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VaultDecryptedPayload {
  title: string;
  body?: string; // Note text, journal content, summary, or description
  category?: string;
  folder?: string;
  tags?: string[];
  mood?: MoodType;
  moodIntensity?: number;
  summary?: string;
  originalId?: string;
  originalSection?: 'journal' | 'conversation' | 'gallery' | 'video-diary' | 'memory' | 'vault';
  mimeType?: string;
  fileName?: string;
  durationSeconds?: number;
  mediaIv?: string; // base64 12-byte IV used to encrypt the raw Cloudinary blob
  mediaAuthTagLength?: number;
  mediaFormat?: string;
  // Preserved snapshots for lossless move/restore of complex Solis records
  journalSnapshot?: {
    title: string;
    content: string;
    summary?: string;
    date: string;
    mood: MoodType;
    moodIntensity?: number;
    tags?: string[];
    mediaIds?: string[];
    sourceConversationId?: string;
    isDraft: boolean;
    isFavorite: boolean;
    isMemory?: boolean;
    wordCount?: number;
    revisions?: Array<{
      title: string;
      content: string;
      summary?: string;
      mood: MoodType;
      moodIntensity?: number;
      note?: string;
    }>;
  };
  conversationSnapshot?: {
    title: string;
    lastMessagePreview: string;
    messageCount: number;
    pinned?: boolean;
    archived?: boolean;
    isMemory?: boolean;
    journalId?: string;
    dateKey?: string;
    sessionMode?: 'text' | 'voice' | 'mixed';
    voiceName?: string;
    voiceDurationSec?: number;
    messages: Array<{
      role: 'user' | 'assistant';
      content: string;
      isVoice?: boolean;
      attachmentName?: string;
      attachmentMimeType?: string;
      attachmentKind?: ChatAttachmentKind;
      attachmentUrl?: string;
      attachmentSizeBytes?: number;
      createdAtIso?: string;
    }>;
  };
  mediaSnapshot?: {
    type: 'photo' | 'video' | 'audio';
    title: string;
    description?: string;
    mimeType: string;
    sizeBytes: number;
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
    journalId?: string;
    isMemory?: boolean;
    inGallery?: boolean;
    collectionName?: string;
  };
  memorySnapshot?: {
    category: MemoryCategory;
    content: string;
    approved: boolean;
    source: 'manual' | 'ai_suggested';
    sourceType?: 'chat' | 'journal' | 'video' | 'photo' | 'manual' | 'ai';
    sourceId?: string;
    date?: string;
    collectionName?: string;
    isFavorite?: boolean;
  };
}

export interface VaultItemDecrypted {
  meta: VaultItemDoc;
  payload: VaultDecryptedPayload;
}

// ---------- Solis AI Buddy (Global Floating Personal Assistant) ----------
export type BuddyPosition = 'bottom-right' | 'bottom-left';
export type BuddyExpression = 'idle' | 'listening' | 'thinking' | 'speaking' | 'happy';
export type BuddyThemePreset = 'pastel' | 'match-theme' | 'cream';

export interface BuddyRecordCard {
  id: string;
  kind: 'conversation' | 'journal' | 'memory' | 'event' | 'video-diary' | 'goal' | 'reminder' | 'vault';
  title: string;
  date: string;
  timestampLabel?: string;
  excerpt: string;
  score: number;
  conversationId?: string;
  journalId?: string;
  monthKey?: string;
  verified: boolean;
}

export type BuddyActionType =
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

export interface BuddyActionProposal {
  id: string;
  type: BuddyActionType;
  label: string;
  description: string;
  requiresConfirmation: boolean;
  executed?: boolean;
  dismissed?: boolean;
  params: {
    route?: NavSection;
    conversationId?: string;
    journalId?: string;
    date?: string;
    time?: string;
    monthKey?: string;
    title?: string;
    content?: string;
    mood?: MoodType;
    category?: MemoryCategory;
    prompt?: string;
  };
}

export interface BuddyMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  aiReflection?: string;
  confidence?: 'verified' | 'partial' | 'not_found' | 'guidance';
  createdAtIso: string;
  records?: BuddyRecordCard[];
  actions?: BuddyActionProposal[];
  followUpSuggestions?: string[];
  spoken?: boolean;
}

export interface BuddyPrefs {
  enabled: boolean;
  position: BuddyPosition;
  themePreset: BuddyThemePreset;
  autoSpeak: boolean;
  includeMemories: boolean;
}

export interface BuddyStateDoc {
  id: string; // 'main'
  ownerId: string;
  messagesJson: string;
  recentSearches: string[];
  prefs: BuddyPrefs;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ---------- Solis Admin Dashboard Types ----------
export type AdminTab =
  | 'overview'
  | 'users'
  | 'moderation'
  | 'reports'
  | 'ai'
  | 'media'
  | 'system'
  | 'logs';

export interface AdminAccessCheck {
  isAdmin: boolean;
  configured: boolean;
  uid: string | null;
  emailVerified: boolean;
  role: 'admin' | 'user';
}

export interface AdminHourlyBucket {
  hourLabel: string;
  hourKey: string;
  apiRequests: number;
  apiErrors: number;
  aiCalls: number;
  aiErrors: number;
  mediaEvents: number;
}

export interface AdminErrorEntry {
  id: string;
  timestampIso: string;
  source: 'api' | 'gemini' | 'cloudinary' | 'client';
  code: string;
  message: string;
  route: string;
  status?: number;
}

export interface AdminOverviewMetrics {
  startedAtIso: string;
  uptimeSeconds: number;
  services: {
    geminiConfigured: boolean;
    cloudinaryConfigured: boolean;
    cloudinaryWarnings: string[];
    firebaseProjectId: string | null;
    sparkPlanMode: boolean;
  };
  http: {
    totalRequests: number;
    status2xx: number;
    status3xx: number;
    status4xx: number;
    status5xx: number;
    avgLatencyMs: number;
  };
  ai: {
    totalCalls: number;
    successCalls: number;
    errorCalls: number;
    errorRatePercent: number;
    avgLatencyMs: number;
    estimatedCostUsd: number;
    costIsEstimate: boolean;
  };
  media: {
    signUploadOk: number;
    signUploadError: number;
    deleteOk: number;
    deleteError: number;
    byType: Record<string, number>;
  };
  timeline: AdminHourlyBucket[];
  privacyGuarantees: {
    privateJournalsHidden: boolean;
    privateConversationsHidden: boolean;
    privateVaultEncryptedAndHidden: boolean;
    sparkPlanMode: boolean;
  };
}

export interface AdminAiMetrics {
  geminiConfigured: boolean;
  startedAtIso: string;
  uptimeSeconds: number;
  totalCalls: number;
  successCalls: number;
  errorCalls: number;
  errorRatePercent: number;
  avgLatencyMs: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostUsd: number;
  costIsEstimate: boolean;
  endpoints: Array<{
    endpoint: string;
    model: string;
    calls: number;
    successes: number;
    errors: number;
    avgLatencyMs: number;
    maxLatencyMs: number;
    estimatedInputTokens: number;
    estimatedOutputTokens: number;
    estimatedCostUsd: number;
    lastCallIso: string | null;
  }>;
  recentErrors: AdminErrorEntry[];
  timeline: AdminHourlyBucket[];
  note: string;
}

export interface AdminMediaMetrics {
  cloudinaryConfigured: boolean;
  cloudinaryWarnings: string[];
  startedAtIso: string;
  uptimeSeconds: number;
  events: {
    signUploadOk: number;
    signUploadError: number;
    deleteOk: number;
    deleteError: number;
    statusChecks: number;
    byType: Record<string, number>;
    recentErrors: AdminErrorEntry[];
  };
  timeline: AdminHourlyBucket[];
  usage: {
    available: boolean;
    reason?: string;
    plan?: string;
    lastUpdated?: string;
    creditsUsage?: number;
    creditsLimit?: number;
    creditsUsedPercent?: number;
    storageBytes?: number;
    storageLimitBytes?: number;
    bandwidthBytes?: number;
    bandwidthLimitBytes?: number;
    transformations?: number;
    objects?: number;
    resources?: number;
    derivedResources?: number;
  };
}

export interface AdminSystemHealth {
  status: 'healthy' | 'degraded';
  startedAtIso: string;
  uptimeSeconds: number;
  nodeVersion: string;
  memory: {
    rssBytes: number;
    heapUsedBytes: number;
    heapTotalBytes: number;
    externalBytes: number;
  };
  services: {
    geminiConfigured: boolean;
    cloudinaryConfigured: boolean;
    cloudinaryWarnings: string[];
    firebaseProjectId: string | null;
    sparkPlanMode: boolean;
  };
  http: {
    totalRequests: number;
    status2xx: number;
    status3xx: number;
    status4xx: number;
    status5xx: number;
    avgLatencyMs: number;
  };
  routes: Array<{
    route: string;
    calls: number;
    errors: number;
    avgLatencyMs: number;
    lastStatus: number;
    lastSeenIso: string;
  }>;
  timeline: AdminHourlyBucket[];
  recentApiFailures: AdminErrorEntry[];
  recentErrors: AdminErrorEntry[];
  firestoreNote: string;
}

export interface AccountControlDoc {
  id: string;
  uid: string;
  status: 'active' | 'suspended';
  reason?: string;
  updatedBy: string;
  updatedByEmail?: string;
  updatedAt?: unknown;
}

export interface AdminAuditLogDoc {
  id: string;
  adminUid: string;
  adminEmail?: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: string;
  createdAt?: unknown;
}

export interface AdminReportDoc {
  id: string;
  reporterId: string;
  targetType: 'journal' | 'comment' | 'user' | 'group' | 'group_post' | 'story';
  targetId: string;
  targetAuthorId?: string;
  reason: string;
  details?: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  adminNote?: string;
  resolutionAction?: string;
  reviewedBy?: string;
  reviewedAt?: unknown;
  createdAt?: unknown;
}

// ---------- Solis AI Video Conference (100% Free MIT Stack) ----------
export type AvatarEngineMode = 'procedural' | 'talkinghead-glb';

export type AvatarEmotion =
  | 'neutral'
  | 'greeting'
  | 'happy'
  | 'warm'
  | 'excited'
  | 'thoughtful'
  | 'empathetic'
  | 'sad'
  | 'curious'
  | 'calm'
  | 'surprised';

export type AvatarGesture =
  | 'idle'
  | 'wave'
  | 'greet'
  | 'explain'
  | 'nod'
  | 'shake_head'
  | 'think'
  | 'heart_warm'
  | 'shrug'
  | 'celebrate'
  | 'listen_lean';

export type AvatarHairStyle =
  | 'soft-bob'
  | 'wavy-long'
  | 'short-textured'
  | 'high-bun'
  | 'curly-crown';

export type AvatarOutfitStyle = 'sweater' | 'blazer' | 'hoodie' | 'scarf';

export type AvatarAccessory = 'none' | 'glasses' | 'round-glasses' | 'headphones' | 'earrings';

export interface VideoBackgroundPreset {
  id: string;
  label: string;
  description: string;
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  wallColor: string;
  accentColor: string;
  keyColor: string;
  keyIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  swatchCss: string;
  dark: boolean;
}

export interface AvatarAppearanceConfig {
  presetId: string;
  engine: AvatarEngineMode;
  displayName: string;
  skinTone: string;
  hairStyle: AvatarHairStyle;
  hairColor: string;
  eyeColor: string;
  outfitStyle: AvatarOutfitStyle;
  outfitColor: string;
  accessory: AvatarAccessory;
  backgroundId: string;
  showSubtitles: boolean;
  autoGestures: boolean;
  cameraMirror: boolean;
  customGlbUrl?: string;
  customAnimationUrl?: string;
}

export interface OculusVisemeState {
  open: number; // 0..1 jaw openness
  wide: number; // 0..1 lip spread (E/I)
  round: number; // 0..1 lip roundness (O/U)
  closed: number; // 0..1 bilabial press (PP/M/B)
  energy: number; // 0..1 overall speech energy
  source: 'headaudio' | 'analyser' | 'idle';
  raw: Record<string, number>;
}

