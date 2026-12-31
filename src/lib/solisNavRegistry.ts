import type { NavSection } from '../types';

export interface SolisRouteInfo {
  id: NavSection;
  label: string;
  description: string;
  features: string[];
  actions: string[];
  keywords: string[];
  suggestions: string[];
}

export const SOLIS_NAV_REGISTRY: SolisRouteInfo[] = [
  {
    id: 'dashboard',
    label: 'Home',
    description: 'Overview of your day, interactive Month/Year calendar, quick Talk to Companion shortcut, and recent reflections.',
    features: ['Month & Year calendar view', 'Activity date highlights', 'Talk to Companion shortcut', 'Seasonal themes'],
    actions: ['Jump to a date', 'Start a voice call', 'View yearly summary'],
    keywords: ['home', 'dashboard', 'calendar', 'year view', 'month view', 'overview', 'today', 'recap'],
    suggestions: [
      'Show my calendar',
      'What did I write last week?',
      'Find my earliest goal or plan',
    ],
  },
  {
    id: 'companion',
    label: 'Companion',
    description: 'Real-time two-way voice, 3D animated video conference (TalkingHead + HeadAudio + Three.js), and text conversations with Solis AI, chat theme customization, file uploads, and linked journal updates.',
    features: ['Live two-way voice call', '3D AI Video Conference with lip-sync & gestures', 'Chat background & bubble customization', 'Upload images, videos & documents', 'Turn chat into a journal entry'],
    actions: ['Start a new chat', 'Customize chat background', 'Open original conversation', 'Start voice call', 'Start video conference'],
    keywords: ['companion', 'chat', 'conversation', 'talk', 'voice', 'call', 'video call', 'video conference', 'avatar', '3d avatar', 'face to face', 'background', 'chat theme', 'old conversations'],
    suggestions: [
      'Start a video call with my companion',
      'Where can I customize my chat background?',
      'Find an old conversation about my goals',
    ],
  },
  {
    id: 'journal',
    label: 'Journal',
    description: 'Rich daily journaling with mood tagging, media attachments, version history, public publishing, and permanent links to original conversations.',
    features: ['Create & edit journal entries', 'Link/continue original conversation', 'Version history snapshots', 'Move/copy to Private Vault', 'Publish publicly'],
    actions: ['Create a journal draft', 'Open a journal by date', 'Connect to original chat', 'Publish to Community'],
    keywords: ['journal', 'entry', 'diary', 'write', 'draft', 'version history', 'reflection'],
    suggestions: [
      'How do I connect a journal to its chat?',
      'Create a journal draft about today',
      'Show my journals from last week',
    ],
  },
  {
    id: 'video-diary',
    label: 'Video diary',
    description: 'Record or upload video diaries to Cloudinary with automatic AI transcripts, summaries, theme extraction, and journal linking.',
    features: ['Upload video diaries', 'AI transcript & summary', 'Save video to Memories or Gallery', 'Generate journal from video', 'Move to Private Vault'],
    actions: ['Upload a video', 'Save video to Memories', 'Open linked journal'],
    keywords: ['video', 'video diary', 'record', 'transcript', 'clip', 'vlog'],
    suggestions: [
      'How do I save a video to memories?',
      'Search my video diary transcripts',
      'Open my Gallery',
    ],
  },
  {
    id: 'gallery',
    label: 'Gallery',
    description: 'Your personal photo, video, and audio gallery stored in Cloudinary with favorites, lightbox view, Memories toggle, and Vault transfer.',
    features: ['Photo, video & audio grid', 'Lightbox viewer', 'Save to Memories', 'Move/copy to Private Vault'],
    actions: ['View uploaded photos', 'Save media to Memories', 'Move photo to Private Vault'],
    keywords: ['gallery', 'photo', 'photos', 'picture', 'pictures', 'image', 'images', 'media', 'audio'],
    suggestions: [
      'How do I move a photo to my Private Vault?',
      'Open my memories',
      'Show my video diaries',
    ],
  },
  {
    id: 'community',
    label: 'Community',
    description: 'Opt-in social sanctuary for reading public journals, creating groups, sharing stories, adding friends, and bookmarking posts.',
    features: ['Public journal feed', 'Friends & follows', 'Public/private groups', '24h stories & highlights', 'AI privacy sanitizer before publishing'],
    actions: ['Create a community group', 'Read public journals', 'Find friends'],
    keywords: ['community', 'social', 'group', 'groups', 'friends', 'public', 'story', 'stories', 'publish'],
    suggestions: [
      'Help me create a community group',
      'Open my public journal settings',
      'Return to my private journals',
    ],
  },
  {
    id: 'moods',
    label: 'Moods',
    description: 'Track daily emotional states, intensity scores, notes, and view mood trends over time.',
    features: ['Daily mood check-ins', 'Intensity tracking (1-10)', 'Mood timeline & trends'],
    actions: ['Log a mood', 'Review mood trends'],
    keywords: ['mood', 'moods', 'feeling', 'feelings', 'emotion', 'emotions', 'stressed', 'happy', 'anxious'],
    suggestions: [
      'How has my mood been recently?',
      'Open Insights',
      'Create a journal draft to reflect',
    ],
  },
  {
    id: 'memories',
    label: 'Memories',
    description: 'Timeline of saved memories, AI monthly memory video reels, collections, life events, and period recaps.',
    features: ['Approved memories list', 'Monthly AI memory video reels', 'Collections & albums', 'Weekly, monthly & yearly recaps'],
    actions: ['Open memories for a specific month', 'Create a memory collection', 'Save a new memory'],
    keywords: ['memory', 'memories', 'reel', 'recap', 'collection', 'album', 'month', 'december', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november'],
    suggestions: [
      'Open my December memories',
      'What goals did I set last month?',
      'Show my saved memories',
    ],
  },
  {
    id: 'insights',
    label: 'Insights',
    description: 'AI-powered weekly insights, recurring themes, achievements, and gentle reflection prompts built from your records.',
    features: ['Weekly reflection insights', 'Recurring themes', 'Achievements summary'],
    actions: ['Generate weekly insights'],
    keywords: ['insight', 'insights', 'summary', 'pattern', 'patterns', 'analytics', 'trend', 'trends'],
    suggestions: [
      'What themes show up in my recent journals?',
      'Open my Moods',
      'Open my Memories',
    ],
  },
  {
    id: 'reminders',
    label: 'Reminders',
    description: 'Schedule gentle reminders for journaling, video check-ins, mood logging, or personal plans.',
    features: ['Daily, weekly & monthly repeats', 'Journal/video/mood reminder types', 'Completion tracking'],
    actions: ['Create a reminder', 'View upcoming reminders'],
    keywords: ['reminder', 'reminders', 'schedule', 'alarm', 'notify', 'todo', 'task', 'plan'],
    suggestions: [
      'Create a reminder to journal tonight at 9 PM',
      'What reminders do I have coming up?',
      'Open my calendar',
    ],
  },
  {
    id: 'search',
    label: 'Search',
    description: 'Search across your non-vault journals, conversations, media, memories, and calendar events.',
    features: ['Full-text filtering', 'Date & category browsing'],
    actions: ['Search stored records'],
    keywords: ['search', 'find', 'lookup', 'browse'],
    suggestions: [
      'Find a conversation about my projects',
      'When did I start learning something new?',
      'Show my recent journals',
    ],
  },
  {
    id: 'vault',
    label: 'Private Vault',
    description: 'Client-side AES-256-GCM encrypted sanctuary for private photos, videos, video diaries, chats, journals, memories, notes, and documents.',
    features: ['Password, optional PIN, recovery key & passkey unlock', 'Zero-knowledge client-side encryption', '8 private sections', 'Auto-lock & blur previews'],
    actions: ['Open Private Vault'],
    keywords: ['vault', 'private vault', 'locked', 'encrypted', 'secret', 'password', 'pin', 'hidden'],
    suggestions: [
      'How does Private Vault encryption work?',
      'Open my normal Journal',
      'Open Settings',
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Personalize your profile, global colour palette studio, seasonal theme, AI companion personality, live voice, memory controls, and Solis AI Buddy.',
    features: ['Global Colour Palette Studio', 'Seasonal theme mode', 'Companion personality & voice', 'Memory & privacy controls', 'Solis AI Buddy controls'],
    actions: ['Open theme customization', 'Adjust AI personality', 'Configure voice settings'],
    keywords: ['settings', 'theme', 'colour', 'color', 'palette', 'dark mode', 'light mode', 'profile', 'personality', 'preferences', 'customize', 'buddy'],
    suggestions: [
      'Open theme customization',
      'Where can I change Companion voice?',
      'Show my Privacy controls',
    ],
  },
];

export function getRouteInfo(section: NavSection): SolisRouteInfo {
  return SOLIS_NAV_REGISTRY.find((r) => r.id === section) || SOLIS_NAV_REGISTRY[0];
}

export function buildRegistryPromptSummary(): string {
  return SOLIS_NAV_REGISTRY.map(
    (r) =>
      `- route="${r.id}" (${r.label}): ${r.description} Features: ${r.features.join(', ')}. Actions: ${r.actions.join(', ')}.`
  ).join('\n');
}

const MONTH_NAME_MAP: Record<string, string> = {
  january: '01',
  jan: '01',
  february: '02',
  feb: '02',
  march: '03',
  mar: '03',
  april: '04',
  apr: '04',
  may: '05',
  june: '06',
  jun: '06',
  july: '07',
  jul: '07',
  august: '08',
  aug: '08',
  september: '09',
  sep: '09',
  sept: '09',
  october: '10',
  oct: '10',
  november: '11',
  nov: '11',
  december: '12',
  dec: '12',
};

export function detectMonthKeyInQuery(query: string): string | undefined {
  const lower = query.toLowerCase();
  const yearMatch = lower.match(/\b(20\d{2})\b/);
  const defaultYear = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  for (const [name, mm] of Object.entries(MONTH_NAME_MAP)) {
    const re = new RegExp(`\\b${name}\\b`, 'i');
    if (re.test(lower)) {
      return `${defaultYear}-${mm}`;
    }
  }
  return undefined;
}
