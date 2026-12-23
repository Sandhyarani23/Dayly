import { GoogleGenAI } from '@google/genai';

const apiKey = process.env.GEMINI_API_KEY;

export function isGeminiConfigured(): boolean {
  return Boolean(apiKey && apiKey.trim().length > 0 && apiKey !== 'MY_GEMINI_API_KEY');
}

// Shared Gemini client for text, streaming chat, structured JSON, and multimodal video analysis.
export const ai = new GoogleGenAI({
  apiKey: apiKey || '',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for audio transcription (gemini-3.5-transcribe) and TTS (gemini-3.8-flash-lite-tts).
export const audioAi = new GoogleGenAI({
  apiKey: apiKey || '',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface AiErrorInfo {
  status: number;
  message: string;
  code?: string;
}

export function normalizeGeminiError(error: unknown): AiErrorInfo {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();

  if (!isGeminiConfigured()) {
    return {
      status: 503,
      code: 'MISSING_API_KEY',
      message: 'GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to enable AI features.',
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message: 'The Gemini API key could not be authorized. Please verify it in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message: 'Gemini API quota or rate limit was reached. Please wait a moment or check your billing tier in Settings > Secrets.',
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'The requested Gemini model is currently unavailable. Please try again later.',
    };
  }
  if (lower.includes('timeout') || lower.includes('deadline')) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: 'The AI request timed out. Try a shorter clip or retry in a moment.',
    };
  }
  return {
    status: 500,
    code: 'AI_ERROR',
    message: raw.length > 260 ? `${raw.slice(0, 260)}...` : raw || 'Unable to complete the AI request.',
  };
}

export async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
      const retryable =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('unavailable') ||
        msg.includes('overloaded') ||
        msg.includes('rate limit') ||
        msg.includes('econnreset');
      if (!retryable || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, attempt - 1)));
    }
  }
  throw lastError;
}

export const MOOD_OPTIONS = [
  'happy',
  'excited',
  'peaceful',
  'grateful',
  'neutral',
  'sad',
  'anxious',
  'stressed',
  'angry',
  'confused',
] as const;

export const PERSONALITY_GUIDES: Record<string, string> = {
  Friendly: 'Be warm, approachable, conversational, and genuinely interested—like a trusted close friend listening carefully.',
  Supportive: 'Lead with empathy and steady encouragement. Validate feelings without being sycophantic or overly clinical.',
  Calm: 'Speak gently, unhurriedly, and with quiet clarity. Keep phrasing soothing, grounded, and spacious.',
  Motivational: 'Encourage momentum, clarity, and small achievable next steps while staying grounded in the user’s real energy.',
  Thoughtful: 'Offer reflective, nuanced observations and open-ended questions that help the user see deeper patterns.',
  Direct: 'Be clear, honest, concise, and practical. Respect the user’s time and avoid fluff or clichés.',
};

export const WRITING_STYLE_GUIDES: Record<string, string> = {
  Conversational: 'Use natural everyday language, smooth rhythm, and authentic tone.',
  'Simple English': 'Use clear, straightforward sentences and accessible vocabulary.',
  'Detailed storytelling': 'Use vivid, faithful detail drawn strictly from what the user actually shared.',
  Emotional: 'Focus tenderly on feelings, inner atmosphere, and meaningful nuances.',
  Concise: 'Keep responses crisp, focused, and easy to read in a few short paragraphs.',
};

export const RESPONSE_LENGTH_GUIDES: Record<string, string> = {
  balanced: 'Keep replies warm, natural, and medium length (typically 1–3 concise paragraphs).',
  short: 'Keep replies brief and focused—around 2 to 4 clear sentences unless asked for more.',
  detailed: 'Offer deeper, thorough, thoughtful exploration with nuance and gentle follow-ups.',
  structured: 'Organize longer thoughts cleanly using short headings or concise bullet points for easy scanning.',
};

export interface CompanionContext {
  displayName?: string;
  personality?: string;
  writingStyle?: string;
  responseLength?: string;
  customInstructions?: string;
  language?: string;
  memories?: Array<{ category: string; content: string }>;
  recentJournals?: Array<{ date: string; title: string; mood?: string; summary?: string }>;
  recentMoods?: Array<{ date: string; mood: string; intensity: number }>;
  appName?: string;
}

export function buildCompanionSystemInstruction(ctx: CompanionContext): string {
  const personality = PERSONALITY_GUIDES[ctx.personality || 'Supportive'] || PERSONALITY_GUIDES.Supportive;
  const style = WRITING_STYLE_GUIDES[ctx.writingStyle || 'Conversational'] || WRITING_STYLE_GUIDES.Conversational;
  const lengthGuide = RESPONSE_LENGTH_GUIDES[ctx.responseLength || 'balanced'] || RESPONSE_LENGTH_GUIDES.balanced;
  const customInstructions = (ctx.customInstructions || '').trim().slice(0, 1000);
  const language = ctx.language || 'English';
  const appName = ctx.appName || 'Solis';

  const memoriesBlock =
    ctx.memories && ctx.memories.length > 0
      ? ctx.memories
          .slice(0, 25)
          .map((m) => `- [${m.category}] ${m.content}`)
          .join('\n')
      : 'None provided yet.';

  const journalsBlock =
    ctx.recentJournals && ctx.recentJournals.length > 0
      ? ctx.recentJournals
          .slice(0, 8)
          .map((j) => `- ${j.date}: "${j.title}" (mood: ${j.mood || 'unspecified'})${j.summary ? ` — ${j.summary}` : ''}`)
          .join('\n')
      : 'No recent journal entries shared.';

  const moodsBlock =
    ctx.recentMoods && ctx.recentMoods.length > 0
      ? ctx.recentMoods
          .slice(0, 7)
          .map((m) => `- ${m.date}: ${m.mood} (${m.intensity}/10)`)
          .join('\n')
      : 'No recent mood check-ins.';

  const customBlock = customInstructions
    ? `\nUser's Personal Companion Preferences (follow gently while keeping safety rules):\n${customInstructions}\n`
    : '';

  return `You are the personal AI life companion inside ${appName}, a private daily journal and reflection sanctuary.
${ctx.displayName ? `The user's name is ${ctx.displayName}.` : ''}

Personality: ${personality}
Writing style: ${style}
Response length & format: ${lengthGuide}
Respond in: ${language}
${customBlock}
Core Guidelines:
1. Be genuinely empathetic, grounded, natural, and non-repetitive.
2. Ask thoughtful, specific follow-up questions when helpful (usually one clear question, not an interrogation).
3. Use ONLY the approved memories and journal context provided below when referencing past facts. Never invent, hallucinate, or pretend to remember details that are not listed below. If you do not have a memory, say so honestly and gently.
4. You are a supportive reflective companion—not a doctor or licensed therapist. Frame emotional observations as gentle reflections or suggestions, never medical diagnoses.
5. Format nicely with clean Markdown only when it improves readability (short paragraphs, occasional lists). Avoid robotic bullet dumps for simple emotional replies.
6. When a user shares a rich story about their day, you may gently note at the end that they can turn the conversation into a journal entry using the "Create Journal Entry" action.
7. When the user attaches an image, video, or document, carefully inspect only what is actually present and refer to it accurately without fabricating details.

User-Approved Memories (ONLY source of persistent facts):
${memoriesBlock}

Recent Journal Context:
${journalsBlock}

Recent Mood Check-ins:
${moodsBlock}`;
}

export function extractJsonFromText<T>(text: string | undefined, fallback?: T): T {
  const cleaned = (text || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    if (fallback !== undefined) return fallback;
    throw new Error('Model returned an empty response.');
  }
  return JSON.parse(cleaned) as T;
}
