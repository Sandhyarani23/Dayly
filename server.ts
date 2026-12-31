import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  ai,
  audioAi,
  buildCompanionSystemInstruction,
  extractJsonFromText,
  isGeminiConfigured,
  MOOD_OPTIONS,
  normalizeGeminiError,
  withRetry,
} from './server/gemini.ts';
import { getConfiguredProjectId, requireAuth, type AuthenticatedRequest } from './server/auth.ts';
import http from 'node:http';
import {
  createSignedUploadPayload,
  destroyCloudinaryAsset,
  getCloudinaryStatus,
  getUserPublicIdPrefix,
  isCloudinaryConfigured,
} from './server/cloudinary.ts';
import { attachLiveVoiceServer, listSupportedLiveVoices } from './server/liveVoice.ts';
import { getAdminCheckResponse, requireAdmin } from './server/adminAuth.ts';
import {
  apiTelemetryMiddleware,
  fetchCloudinaryUsage,
  getTelemetrySnapshot,
  recordAiCall,
  recordAppError,
  recordMediaEvent,
} from './server/monitoring.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Allowed CORS in preview/same-origin; never wildcard on authenticated routes
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use('/api', apiTelemetryMiddleware);

const MAX_VIDEO_BYTES = 45 * 1024 * 1024; // 45 MB limit for inline multimodal analysis
const MAX_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB limit for transcription

const VIDEO_EXT_MIME_MAP: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  ogg: 'video/ogg',
  ogv: 'video/ogg',
  '3gp': 'video/3gpp',
};

const ALLOWED_VIDEO_MIMES = [
  'video/webm',
  'video/mp4',
  'video/quicktime',
  'video/x-matroska',
  'video/ogg',
  'video/3gpp',
];

function resolveVideoMime(rawMime: string | undefined, fileName: string): string {
  const cleaned = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (ALLOWED_VIDEO_MIMES.some((m) => cleaned.startsWith(m))) {
    return cleaned;
  }
  const ext = (fileName || '').split('.').pop()?.toLowerCase() || '';
  return VIDEO_EXT_MIME_MAP[ext] || '';
}

const uploadVideo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_VIDEO_BYTES },
  fileFilter: (_req, file, cb) => {
    const resolved = resolveVideoMime(file.mimetype, file.originalname);
    if (resolved) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported video format (${file.mimetype || 'unknown'}). Please use MP4, WebM, MOV, MKV, or OGG.`));
    }
  },
});

const uploadAudio = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'audio/webm',
      'audio/mp3',
      'audio/mpeg',
      'audio/wav',
      'audio/x-wav',
      'audio/ogg',
      'audio/mp4',
      'audio/aac',
      'audio/m4a',
      'audio/x-m4a',
    ];
    if (allowed.some((m) => file.mimetype.toLowerCase().startsWith(m))) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported audio format (${file.mimetype}). Please use WebM, MP3, WAV, M4A, or OGG.`));
    }
  },
});

const MAX_CHAT_ATTACHMENT_BYTES = 35 * 1024 * 1024; // 35 MB limit for inline multimodal chat attachments
const CHAT_EXT_MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  ogg: 'video/ogg',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
};

function resolveChatAttachmentMime(rawMime: string, fileName: string): string {
  const cleaned = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (
    cleaned.startsWith('image/') ||
    cleaned.startsWith('video/') ||
    cleaned === 'application/pdf' ||
    cleaned === 'text/plain' ||
    cleaned === 'text/markdown' ||
    cleaned === 'text/csv' ||
    cleaned === 'application/json'
  ) {
    return cleaned;
  }
  const ext = (fileName || '').split('.').pop()?.toLowerCase() || '';
  return CHAT_EXT_MIME_MAP[ext] || '';
}

const uploadChatAttachment = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_CHAT_ATTACHMENT_BYTES },
  fileFilter: (_req, file, cb) => {
    const resolved = resolveChatAttachmentMime(file.mimetype, file.originalname);
    if (resolved) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `Unsupported file type (${file.originalname}). Upload an image, video, PDF, TXT, MD, CSV, or JSON file.`
        )
      );
    }
  },
});

// Simple per-user in-memory sliding-window rate limiter to protect API quota
const rateBuckets = new Map<string, number[]>();
function rateLimit(maxPerMinute: number) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const key = `${req.user?.uid || req.ip}:${req.path}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) || []).filter((t) => now - t < 60_000);
    if (hits.length >= maxPerMinute) {
      res.status(429).json({
        error: 'Too many requests in a short time. Please pause for a moment before trying again.',
      });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'solis-journal-api',
    geminiConfigured: isGeminiConfigured(),
    cloudinaryConfigured: isCloudinaryConfigured(),
    firebaseProjectId: getConfiguredProjectId(),
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// Cloudinary media storage endpoints (signed server-side; API secret never sent to client)
app.get('/api/media/status', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  recordMediaEvent({ action: 'status_check', ok: true });
  res.json(getCloudinaryStatus());
});

const signUploadSchema = z.object({
  mediaId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/, 'Invalid media identifier.'),
  mediaType: z.enum(['photo', 'video', 'audio', 'vault']),
});

app.post(
  '/api/media/sign-upload',
  requireAuth,
  rateLimit(40),
  (req: AuthenticatedRequest, res: Response) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Please verify your email address before uploading media.' });
      return;
    }
    const status = getCloudinaryStatus();
    if (!status.configured) {
      const details = [
        ...(status.missingKeys.length > 0
          ? [`Add ${status.missingKeys.join(', ')} in your environment secrets.`]
          : []),
        ...(status.warnings || []),
      ].join(' ');
      res.status(503).json({
        error: `Cloudinary configuration error: ${details || 'Verify your server environment secrets.'}`,
        missingKeys: status.missingKeys,
        warnings: status.warnings || [],
      });
      return;
    }

    const parsed = signUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid upload request.' });
      return;
    }

    try {
      const signed = createSignedUploadPayload({
        uid: req.user.uid,
        mediaId: parsed.data.mediaId,
        mediaType: parsed.data.mediaType,
      });
      recordMediaEvent({ action: 'sign_upload', mediaType: parsed.data.mediaType, ok: true });
      res.json(signed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not sign upload.';
      recordMediaEvent({ action: 'sign_upload', mediaType: parsed.data.mediaType, ok: false, errorMessage: message });
      res.status(400).json({ error: message });
    }
  }
);

const deleteMediaSchema = z.object({
  publicId: z.string().min(1).max(300),
  resourceType: z.enum(['image', 'video', 'raw']).default('image'),
});

app.post(
  '/api/media/delete',
  requireAuth,
  rateLimit(40),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Please verify your email address before deleting media.' });
      return;
    }
    const status = getCloudinaryStatus();
    if (!status.configured) {
      const details = [
        ...(status.missingKeys.length > 0
          ? [`Missing: ${status.missingKeys.join(', ')}.`]
          : []),
        ...(status.warnings || []),
      ].join(' ');
      res.status(503).json({
        error: `Cloudinary configuration error: ${details || 'Verify your server environment secrets.'}`,
      });
      return;
    }

    const parsed = deleteMediaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid delete request.' });
      return;
    }

    const requiredPrefix = getUserPublicIdPrefix(req.user.uid);
    if (!parsed.data.publicId.startsWith(requiredPrefix) || parsed.data.publicId.includes('..')) {
      res.status(403).json({
        error: 'Forbidden: You can only delete media owned by your account.',
      });
      return;
    }

    try {
      const result = await destroyCloudinaryAsset({
        uid: req.user.uid,
        publicId: parsed.data.publicId,
        resourceType: parsed.data.resourceType,
      });
      recordMediaEvent({ action: 'delete', ok: true });
      res.json({ ok: true, result: result.result });
    } catch (err) {
      const statusCode = (err as Error & { statusCode?: number }).statusCode || 500;
      const message = err instanceof Error ? err.message : 'Could not delete media from Cloudinary.';
      recordMediaEvent({ action: 'delete', ok: false, errorMessage: message });
      res.status(statusCode).json({ error: message });
    }
  }
);

// Free MIT-licensed real-time 3D AI Avatar capability descriptor
app.get('/api/ai/avatar-capability', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  res.json({
    configured: true,
    provider: 'threejs-talkinghead-headaudio-mit',
    capabilities: {
      animatedExpressions: true,
      voiceInteraction: true,
      lipSync: true,
      facialMovement: true,
      naturalGestures: true,
    },
    notes:
      'Solis AI Video Conference is active using 100% free MIT-licensed open-source technologies: Three.js (3D rendering), @met4citizen/talkinghead (rigged GLB & Mixamo-compatible gesture engine), @met4citizen/headaudio (real-time AudioWorklet Oculus viseme lip-sync), and the Gemini Live API free tier.',
  });
});

const chatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(16000),
      })
    )
    .min(1)
    .max(60),
  context: z
    .object({
      displayName: z.string().max(120).optional(),
      personality: z.string().max(40).optional(),
      writingStyle: z.string().max(40).optional(),
      responseLength: z.enum(['balanced', 'short', 'detailed', 'structured']).optional(),
      customInstructions: z.string().max(1000).optional(),
      language: z.string().max(40).optional(),
      appName: z.string().max(60).optional(),
      memories: z
        .array(
          z.object({
            category: z.string().max(40),
            content: z.string().max(600),
          })
        )
        .max(40)
        .optional(),
      recentJournals: z
        .array(
          z.object({
            date: z.string().max(20),
            title: z.string().max(160),
            mood: z.string().max(30).optional(),
            summary: z.string().max(500).optional(),
          })
        )
        .max(12)
        .optional(),
      recentMoods: z
        .array(
          z.object({
            date: z.string().max(20),
            mood: z.string().max(30),
            intensity: z.number().min(1).max(10),
          })
        )
        .max(14)
        .optional(),
    })
    .optional(),
});

// Streaming AI Companion Chat (SSE)
app.post('/api/ai/chat', requireAuth, rateLimit(30), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to chat with your companion.',
    });
    return;
  }

  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat request payload.' });
    return;
  }

  const { messages, context } = parsed.data;
  const systemInstruction = buildCompanionSystemInstruction(context || {});

  // Build stateless multi-turn input steps so edit/regenerate always match the exact transcript
  const inputSteps: Array<
    | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
    | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
  > = messages.map((m) =>
    m.role === 'user'
      ? { type: 'user_input', content: [{ type: 'text', text: m.content }] }
      : { type: 'model_output', content: [{ type: 'text', text: m.content }] }
  );

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!closed && !res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  const aiStartMs = Date.now();
  const inputChars = messages.reduce((sum, m) => sum + m.content.length, 0) + systemInstruction.length;

  try {
    const stream = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputSteps,
      system_instruction: systemInstruction,
      stream: true,
      store: false,
      generation_config: { thinking_level: 'low' },
    });

    let fullText = '';
    for await (const event of stream) {
      if (closed) break;
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        fullText += event.delta.text;
        sendEvent({ type: 'delta', text: event.delta.text });
      } else if (event.event_type === 'interaction.completed') {
        sendEvent({ type: 'done', text: fullText });
      }
    }
    recordAiCall({
      endpoint: '/api/ai/chat',
      model: 'gemini-helium',
      latencyMs: Date.now() - aiStartMs,
      ok: true,
      inputChars,
      outputChars: fullText.length,
    });
    if (!closed) {
      sendEvent({ type: 'done', text: fullText });
      res.end();
    }
  } catch (err) {
    const info = normalizeGeminiError(err);
    recordAiCall({
      endpoint: '/api/ai/chat',
      model: 'gemini-helium',
      latencyMs: Date.now() - aiStartMs,
      ok: false,
      errorCode: info.code,
      errorMessage: info.message,
      inputChars,
    });
    console.error('Chat stream error:', info.code, info.message);
    sendEvent({ type: 'error', error: info.message, code: info.code });
    if (!res.writableEnded) res.end();
  }
});

// Streaming AI Companion Chat with uploaded Image, Video, or Document attachment (SSE)
app.post(
  '/api/ai/chat-with-attachment',
  requireAuth,
  rateLimit(15),
  (req: Request, res: Response, next: NextFunction) => {
    uploadChatAttachment.single('file')(req, res, (err: unknown) => {
      if (err) {
        const message =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'Attachment is too large for chat analysis. Please keep files under 35 MB.'
            : err instanceof Error
              ? err.message
              : 'Attachment upload failed.';
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res: Response) => {
    if (!isGeminiConfigured()) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to chat with your companion.',
      });
      return;
    }

    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(400).json({ error: 'No attachment file was received.' });
      return;
    }

    let rawMessages: unknown = [];
    let rawContext: unknown = undefined;
    try {
      rawMessages = JSON.parse(String(req.body?.messages || '[]'));
      if (req.body?.context) {
        rawContext = JSON.parse(String(req.body.context));
      }
    } catch {
      res.status(400).json({ error: 'Invalid chat history or context JSON.' });
      return;
    }

    const parsed = chatRequestSchema.safeParse({
      messages: rawMessages,
      context: rawContext,
    });
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid chat request payload.' });
      return;
    }

    const { messages, context } = parsed.data;
    const systemInstruction = buildCompanionSystemInstruction(context || {});
    const resolvedMime = resolveChatAttachmentMime(file.mimetype, file.originalname);
    const safeFileName = (file.originalname || 'attachment').replace(/[^\w.\- ]/g, '_').slice(0, 120);

    type MultimodalContent =
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'video'; mime_type: string; data: string }
      | { type: 'document'; mime_type: string; data: string };

    const priorMessages = messages.slice(0, -1);
    const lastMessage = messages[messages.length - 1];
    const attachmentParts: MultimodalContent[] = [];

    if (resolvedMime.startsWith('image/')) {
      attachmentParts.push({
        type: 'image',
        mime_type: resolvedMime,
        data: file.buffer.toString('base64'),
      });
    } else if (resolvedMime.startsWith('video/')) {
      attachmentParts.push({
        type: 'video',
        mime_type: resolvedMime,
        data: file.buffer.toString('base64'),
      });
    } else if (resolvedMime === 'application/pdf') {
      attachmentParts.push({
        type: 'document',
        mime_type: 'application/pdf',
        data: file.buffer.toString('base64'),
      });
    } else {
      const textContent = file.buffer.toString('utf8').slice(0, 40_000);
      attachmentParts.push({
        type: 'text',
        text: `Attached document "${safeFileName}" (${resolvedMime}):\n\n${textContent}`,
      });
    }

    const userPrompt = lastMessage?.content || `Please thoughtfully examine and respond to the attached file (${safeFileName}).`;
    attachmentParts.push({ type: 'text', text: userPrompt });

    const inputSteps: Array<
      | { type: 'user_input'; content: MultimodalContent[] }
      | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
    > = [
      ...priorMessages.map((m) =>
        m.role === 'user'
          ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
          : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] }
      ),
      {
        type: 'user_input',
        content: attachmentParts,
      },
    ];

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let closed = false;
    req.on('close', () => {
      closed = true;
    });

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!closed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const aiStartMs = Date.now();
    const inputChars = messages.reduce((sum, m) => sum + m.content.length, 0) + systemInstruction.length;

    try {
      const stream = await ai.interactions.create({
        model: 'gemini-helium',
        input: inputSteps,
        system_instruction: systemInstruction,
        stream: true,
        store: false,
        generation_config: { thinking_level: 'low' },
      });

      let fullText = '';
      for await (const event of stream) {
        if (closed) break;
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          fullText += event.delta.text;
          sendEvent({ type: 'delta', text: event.delta.text });
        } else if (event.event_type === 'interaction.completed') {
          sendEvent({ type: 'done', text: fullText });
        }
      }
      recordAiCall({
        endpoint: '/api/ai/chat-with-attachment',
        model: 'gemini-helium',
        latencyMs: Date.now() - aiStartMs,
        ok: true,
        inputChars,
        outputChars: fullText.length,
      });
      if (!closed) {
        sendEvent({ type: 'done', text: fullText });
        res.end();
      }
    } catch (err) {
      const info = normalizeGeminiError(err);
      recordAiCall({
        endpoint: '/api/ai/chat-with-attachment',
        model: 'gemini-helium',
        latencyMs: Date.now() - aiStartMs,
        ok: false,
        errorCode: info.code,
        errorMessage: info.message,
        inputChars,
      });
      console.error('Chat attachment stream error:', info.code, info.message);
      sendEvent({ type: 'error', error: info.message, code: info.code });
      if (!res.writableEnded) res.end();
    }
  }
);

// Convert conversation to editable journal entry
app.post('/api/ai/generate-journal', requireAuth, rateLimit(15), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError('missing'));
    return;
  }

  const schema = z.object({
    messages: z
      .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(16000) }))
      .min(1)
      .max(60),
    writingStyle: z.string().max(40).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    language: z.string().max(40).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid conversation data for journal generation.' });
    return;
  }

  const transcript = parsed.data.messages
    .map((m) => `${m.role === 'user' ? 'User' : 'Companion'}: ${m.content}`)
    .join('\n\n');

  const aiStartMs = Date.now();
  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Turn the following conversation into a heartfelt, authentic first-person daily journal entry written from the User's perspective.
Writing style preference: ${parsed.data.writingStyle || 'Conversational'}.
Language: ${parsed.data.language || 'English'}.
STRICT RULE: Never invent events, people, places, or facts that were not mentioned by the User. Only capture what actually appeared in the conversation.

Conversation:
${transcript}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Short natural journal title (3 to 8 words).' },
              content: { type: 'string', description: 'First-person journal entry capturing events and emotions faithfully.' },
              summary: { type: 'string', description: '1-2 sentence concise summary.' },
              mood: { type: 'string', enum: [...MOOD_OPTIONS] },
              moodIntensity: { type: 'integer', minimum: 1, maximum: 10 },
              tags: { type: 'array', items: { type: 'string' }, description: 'Up to 6 short lowercase tags.' },
            },
            required: ['title', 'content', 'summary', 'mood', 'moodIntensity', 'tags'],
          },
        },
      })
    );

    recordAiCall({
      endpoint: '/api/ai/generate-journal',
      model: 'gemini-helium',
      latencyMs: Date.now() - aiStartMs,
      ok: true,
      inputChars: transcript.length + 320,
      outputChars: (interaction.output_text || '').length,
    });

    const result = extractJsonFromText<{
      title: string;
      content: string;
      summary: string;
      mood: string;
      moodIntensity: number;
      tags: string[];
    }>(interaction.output_text);

    res.json({
      ...result,
      tags: (result.tags || []).slice(0, 8),
      date: parsed.data.date || new Date().toISOString().slice(0, 10),
    });
  } catch (err) {
    const info = normalizeGeminiError(err);
    recordAiCall({
      endpoint: '/api/ai/generate-journal',
      model: 'gemini-helium',
      latencyMs: Date.now() - aiStartMs,
      ok: false,
      errorCode: info.code,
      errorMessage: info.message,
      inputChars: transcript.length + 320,
    });
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// Extract candidate memories from conversation (user must approve before saving)
app.post('/api/ai/extract-memories', requireAuth, rateLimit(15), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError('missing'));
    return;
  }

  const schema = z.object({
    messages: z
      .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(12000) }))
      .min(1)
      .max(40),
    existingMemories: z.array(z.string().max(400)).max(60).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input for memory extraction.' });
    return;
  }

  const transcript = parsed.data.messages
    .filter((m) => m.role === 'user')
    .map((m) => m.content)
    .join('\n\n');

  if (!transcript.trim()) {
    res.json({ suggestions: [] });
    return;
  }

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Extract durable, genuinely useful personal memories explicitly stated by the user below (preferences, important events, goals, recurring topics, important relationships, personal facts).
Do NOT repeat facts already saved. Do NOT infer or fabricate anything not explicitly stated. Return an empty array if nothing durable was shared.

Already saved memories:
${(parsed.data.existingMemories || []).map((m) => `- ${m}`).join('\n') || 'None'}

User messages:
${transcript}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              suggestions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    category: {
                      type: 'string',
                      enum: ['preference', 'event', 'goal', 'topic', 'relationship', 'fact', 'summary'],
                    },
                    content: { type: 'string', description: 'Concise factual statement in third or first person.' },
                  },
                  required: ['category', 'content'],
                },
              },
            },
            required: ['suggestions'],
          },
        },
      })
    );

    const data = extractJsonFromText<{ suggestions: Array<{ category: string; content: string }> }>(
      interaction.output_text,
      { suggestions: [] }
    );
    res.json({ suggestions: (data.suggestions || []).slice(0, 6) });
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// Suggest mood from text (clearly presented as suggestion, not medical diagnosis)
app.post('/api/ai/suggest-mood', requireAuth, rateLimit(20), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError('missing'));
    return;
  }
  const schema = z.object({ text: z.string().min(5).max(16000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please write a short reflection first so a mood can be suggested.' });
    return;
  }

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Based only on the tone and wording of the text below, suggest the closest mood label and intensity (1-10), plus a brief gentle reflection note. This is a casual suggestion, never a medical diagnosis.

Text:
${parsed.data.text}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              mood: { type: 'string', enum: [...MOOD_OPTIONS] },
              intensity: { type: 'integer', minimum: 1, maximum: 10 },
              note: { type: 'string', description: 'One warm, non-clinical sentence explaining why this mood fits.' },
            },
            required: ['mood', 'intensity', 'note'],
          },
        },
      })
    );
    const data = extractJsonFromText(interaction.output_text);
    res.json(data);
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// Personalized daily reflection prompt
app.post('/api/ai/reflection-prompt', requireAuth, rateLimit(15), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError('missing'));
    return;
  }
  const schema = z.object({
    recentMoods: z.array(z.string().max(40)).max(10).optional(),
    recentTopics: z.array(z.string().max(120)).max(10).optional(),
    timeOfDay: z.string().max(30).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  const data = parsed.success ? parsed.data : {};

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Write one gentle, deeply thoughtful daily journaling prompt (1-2 short sentences, no quotes, no preamble) appropriate for ${data.timeOfDay || 'today'}.
Recent moods: ${(data.recentMoods || []).join(', ') || 'none recorded yet'}.
Recent themes: ${(data.recentTopics || []).join(', ') || 'open-ended'}.`,
        store: false,
        generation_config: { thinking_level: 'minimal' },
      })
    );
    res.json({ prompt: (interaction.output_text || '').trim() });
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// Analyze uploaded/recorded Video Diary using Gemini multimodal video understanding
app.post(
  '/api/ai/analyze-video',
  requireAuth,
  rateLimit(8),
  (req: Request, res: Response, next: NextFunction) => {
    uploadVideo.single('video')(req, res, (err: unknown) => {
      if (err) {
        const message =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'Video file is too large for inline AI analysis. Please keep recordings under 45 MB.'
            : err instanceof Error
              ? err.message
              : 'Video upload failed.';
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res: Response) => {
    if (!isGeminiConfigured()) {
      res.status(503).json(normalizeGeminiError('missing'));
      return;
    }

    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(400).json({ error: 'No video file was received.' });
      return;
    }

    try {
      const cleanMime = resolveVideoMime(file.mimetype, file.originalname);
      if (!cleanMime) {
        res.status(400).json({ error: `Unsupported video format (${file.mimetype || 'unknown'}). Please use MP4, WebM, MOV, MKV, or OGG.` });
        return;
      }
      // Guard against mislabeled plain-text/HTML error payloads masquerading as video files
      const head = file.buffer.subarray(0, 128).toString('utf8').trimStart().toLowerCase();
      if (head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('{"error"')) {
        res.status(400).json({ error: 'The uploaded file appears to be a text error page rather than a valid video. Please re-record or pick the video file again.' });
        return;
      }
      const base64Video = file.buffer.toString('base64');

      const interaction = await withRetry(
        () =>
          ai.interactions.create({
            model: 'gemini-helium',
            input: [
              {
                type: 'video',
                mime_type: cleanMime,
                data: base64Video,
              },
              {
                type: 'text',
                text: `Carefully watch and listen to this personal video diary recording.
Do NOT invent anything that is not actually spoken or clearly visible in the clip. If there is no clear speech, state that honestly in the transcript.
Return a structured JSON analysis with:
1. transcript: accurate transcript of spoken content.
2. summary: concise 2-3 sentence summary.
3. events: list of notable events or topics mentioned.
4. emotionalThemes: gentle observations of possible emotional themes (clearly framed as suggestions, not clinical conclusions).
5. suggestedMood: closest mood label from the allowed list.
6. suggestedTags: up to 6 concise lowercase tags.
7. journalDraft: natural first-person diary entry written solely from the recording.`,
              },
            ],
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  transcript: { type: 'string' },
                  summary: { type: 'string' },
                  events: { type: 'array', items: { type: 'string' } },
                  emotionalThemes: { type: 'array', items: { type: 'string' } },
                  suggestedMood: { type: 'string', enum: [...MOOD_OPTIONS] },
                  suggestedTags: { type: 'array', items: { type: 'string' } },
                  journalDraft: { type: 'string' },
                },
                required: [
                  'transcript',
                  'summary',
                  'events',
                  'emotionalThemes',
                  'suggestedMood',
                  'suggestedTags',
                  'journalDraft',
                ],
              },
            },
          }),
        2
      );

      const analysis = extractJsonFromText<{
        transcript: string;
        summary: string;
        events: string[];
        emotionalThemes: string[];
        suggestedMood: string;
        suggestedTags: string[];
        journalDraft: string;
      }>(interaction.output_text);

      res.json({
        ...analysis,
        suggestedTags: (analysis.suggestedTags || []).slice(0, 8),
        events: (analysis.events || []).slice(0, 10),
        emotionalThemes: (analysis.emotionalThemes || []).slice(0, 8),
      });
    } catch (err) {
      const info = normalizeGeminiError(err);
      console.error('Video analysis error:', info.code, info.message);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  }
);

// Audio transcription via Gemini 3.5 Transcribe (v1beta audioAi)
app.post(
  '/api/ai/transcribe',
  requireAuth,
  rateLimit(20),
  (req: Request, res: Response, next: NextFunction) => {
    uploadAudio.single('audio')(req, res, (err: unknown) => {
      if (err) {
        const message =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'Audio file is too large (max 15 MB).'
            : err instanceof Error
              ? err.message
              : 'Audio upload failed.';
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res: Response) => {
    if (!isGeminiConfigured()) {
      res.status(503).json(normalizeGeminiError('missing'));
      return;
    }

    const file = req.file;
    if (!file || !file.buffer.length) {
      res.status(400).json({ error: 'No audio recording was provided.' });
      return;
    }

    const aiStartMs = Date.now();
    try {
      const cleanMime = file.mimetype.split(';')[0].trim() || 'audio/webm';
      const interaction = await withRetry(() =>
        audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: file.buffer.toString('base64'),
              mime_type: cleanMime,
            },
            {
              type: 'text',
              text: 'Transcribe this audio accurately. Return only the spoken words.',
            },
          ],
          store: false,
        })
      );

      const transcript = (interaction.output_text || '').trim();
      recordAiCall({
        endpoint: '/api/ai/transcribe',
        model: 'gemini-3.5-transcribe',
        latencyMs: Date.now() - aiStartMs,
        ok: true,
        inputChars: Math.round(file.buffer.length / 8),
        outputChars: transcript.length,
      });
      res.json({ transcript });
    } catch (err) {
      const info = normalizeGeminiError(err);
      recordAiCall({
        endpoint: '/api/ai/transcribe',
        model: 'gemini-3.5-transcribe',
        latencyMs: Date.now() - aiStartMs,
        ok: false,
        errorCode: info.code,
        errorMessage: info.message,
      });
      console.error('Transcription error:', info.code, info.message);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  }
);

// Text-to-Speech via Gemini 3.8 Flash Lite TTS (v1beta audioAi -> returns WAV base64)
app.post('/api/ai/tts', requireAuth, rateLimit(20), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError('missing'));
    return;
  }

  const schema = z.object({
    text: z.string().min(1).max(3500),
    voice: z.enum(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide text to speak (up to 3,500 characters).' });
    return;
  }

  const aiStartMs = Date.now();
  try {
    const interaction = await withRetry(() =>
      audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: parsed.data.text,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Warm, calm, gentle conversational companion',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice: parsed.data.voice || 'Kore',
            },
          ],
        },
        store: false,
      })
    );

    const audioData = interaction.output_audio?.data;
    if (!audioData) {
      recordAiCall({
        endpoint: '/api/ai/tts',
        model: 'gemini-3.8-flash-lite-tts',
        latencyMs: Date.now() - aiStartMs,
        ok: false,
        errorCode: 'EMPTY_AUDIO',
        errorMessage: 'No audio returned by speech service.',
        inputChars: parsed.data.text.length,
      });
      res.status(502).json({ error: 'No audio was returned by the speech service.' });
      return;
    }

    recordAiCall({
      endpoint: '/api/ai/tts',
      model: 'gemini-3.8-flash-lite-tts',
      latencyMs: Date.now() - aiStartMs,
      ok: true,
      inputChars: parsed.data.text.length,
      outputChars: Math.round(audioData.length / 8),
    });

    res.json({
      audioBase64: audioData,
      mimeType: interaction.output_audio?.mime_type || 'audio/wav',
    });
  } catch (err) {
    const info = normalizeGeminiError(err);
    recordAiCall({
      endpoint: '/api/ai/tts',
      model: 'gemini-3.8-flash-lite-tts',
      latencyMs: Date.now() - aiStartMs,
      ok: false,
      errorCode: info.code,
      errorMessage: info.message,
      inputChars: parsed.data.text.length,
    });
    console.error('TTS error:', info.code, info.message);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// Weekly Insights generator
app.post('/api/ai/weekly-insights', requireAuth, rateLimit(10), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError('missing'));
    return;
  }

  const schema = z.object({
    periodLabel: z.string().max(60),
    journals: z.array(
      z.object({
        date: z.string(),
        title: z.string(),
        mood: z.string().optional(),
        tags: z.array(z.string()).optional(),
        excerpt: z.string().max(800),
      })
    ),
    moods: z.array(
      z.object({
        date: z.string(),
        mood: z.string(),
        intensity: z.number(),
      })
    ),
    goals: z.array(z.object({ title: z.string(), status: z.string(), progress: z.number() })).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid insights payload.' });
    return;
  }

  if (parsed.data.journals.length === 0 && parsed.data.moods.length === 0) {
    res.status(400).json({ error: 'Write at least one journal entry or log a mood before generating insights.' });
    return;
  }

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Analyze this user's actual personal records for ${parsed.data.periodLabel}.
STRICT RULES:
- Base everything strictly on the records below. Do NOT fabricate events or themes.
- Present all interpretations warmly as AI-generated reflective suggestions, NOT psychological or medical conclusions.

Journals:
${JSON.stringify(parsed.data.journals, null, 2)}

Mood check-ins:
${JSON.stringify(parsed.data.moods, null, 2)}

Goals:
${JSON.stringify(parsed.data.goals || [], null, 2)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              recurringThemes: { type: 'array', items: { type: 'string' } },
              moodObservation: { type: 'string' },
              achievements: { type: 'array', items: { type: 'string' } },
              gentleSuggestions: { type: 'array', items: { type: 'string' } },
              reflectionQuestion: { type: 'string' },
            },
            required: [
              'summary',
              'recurringThemes',
              'moodObservation',
              'achievements',
              'gentleSuggestions',
              'reflectionQuestion',
            ],
          },
        },
      })
    );

    const insights = extractJsonFromText(interaction.output_text);
    res.json(insights);
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// Monthly Recap story generator (grounded strictly in real entries/events/media metadata)
app.post('/api/ai/monthly-recap', requireAuth, rateLimit(10), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError('missing'));
    return;
  }

  const schema = z.object({
    monthLabel: z.string().max(60),
    journals: z.array(
      z.object({
        date: z.string(),
        title: z.string(),
        mood: z.string().optional(),
        excerpt: z.string().max(800),
      })
    ),
    moods: z.array(z.object({ date: z.string(), mood: z.string(), intensity: z.number() })),
    events: z.array(z.object({ date: z.string(), title: z.string(), description: z.string().optional() })).optional(),
    mediaTitles: z.array(z.string().max(160)).max(30).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid monthly recap payload.' });
    return;
  }

  if (
    parsed.data.journals.length === 0 &&
    parsed.data.moods.length === 0 &&
    (parsed.data.events || []).length === 0
  ) {
    res.status(400).json({
      error: `No entries, moods, or events were found for ${parsed.data.monthLabel} yet. Add some memories first.`,
    });
    return;
  }

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Craft a warm, beautifully written monthly recap for ${parsed.data.monthLabel}.
STRICT RULE: NEVER fabricate memories, people, trips, or events. Only weave together what is explicitly present below.

Journals:
${JSON.stringify(parsed.data.journals, null, 2)}

Moods:
${JSON.stringify(parsed.data.moods, null, 2)}

Important events:
${JSON.stringify(parsed.data.events || [], null, 2)}

Photo/Video diary titles:
${JSON.stringify(parsed.data.mediaTitles || [], null, 2)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              story: { type: 'string', description: 'Warm narrative recap (2-4 paragraphs).' },
              events: { type: 'array', items: { type: 'string' } },
              highlights: { type: 'array', items: { type: 'string' } },
              achievements: { type: 'array', items: { type: 'string' } },
              moodSummary: { type: 'string' },
              reflectionPrompt: { type: 'string' },
            },
            required: ['title', 'story', 'events', 'highlights', 'achievements', 'moodSummary', 'reflectionPrompt'],
          },
        },
      })
    );

    const recap = extractJsonFromText(interaction.output_text);
    res.json(recap);
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// AI-curated Monthly Memory Video Reel (edits uploaded images with poetic captions, pacing, filter & narration)
const memoryReelSchema = z.object({
  monthLabel: z.string().min(1).max(60),
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        title: z.string().max(180),
        date: z.string().max(20),
        description: z.string().max(500).optional(),
        url: z.string().max(2000).optional(),
      })
    )
    .min(1)
    .max(24),
  journals: z
    .array(
      z.object({
        date: z.string().max(20),
        title: z.string().max(180),
        mood: z.string().max(40).optional(),
        excerpt: z.string().max(400),
      })
    )
    .max(25)
    .optional(),
  moods: z
    .array(
      z.object({
        date: z.string().max(20),
        mood: z.string().max(40),
        intensity: z.number().min(1).max(10),
      })
    )
    .max(40)
    .optional(),
});

function isSafeCloudinaryImageUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== 'res.cloudinary.com') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

app.post('/api/ai/memory-reel', requireAuth, rateLimit(10), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError('missing'));
    return;
  }
  const parsed = memoryReelSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select at least one photo to create a memory video.' });
    return;
  }

  try {
    const { monthLabel, items, journals = [], moods = [] } = parsed.data;
    const contentParts: Array<Record<string, unknown>> = [];

    // Fetch up to 6 Cloudinary image thumbnails safely (transformed down for speed) so Gemini can see the photos
    let attachedVisionCount = 0;
    for (const item of items) {
      if (attachedVisionCount >= 6) break;
      const safeUrl = isSafeCloudinaryImageUrl(item.url);
      if (!safeUrl) continue;
      // Use lightweight Cloudinary resize transform when path contains /upload/
      const thumbUrl = safeUrl.includes('/upload/') && !safeUrl.includes('/upload/w_')
        ? safeUrl.replace('/upload/', '/upload/w_512,c_limit,q_70,f_jpg/')
        : safeUrl;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const imgRes = await fetch(thumbUrl, { signal: controller.signal });
        clearTimeout(timer);
        if (!imgRes.ok) continue;
        const mime = (imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
        if (!mime.startsWith('image/')) continue;
        const arrBuf = await imgRes.arrayBuffer();
        if (arrBuf.byteLength === 0 || arrBuf.byteLength > 2.5 * 1024 * 1024) continue;
        contentParts.push({
          type: 'text',
          text: `Photo id="${item.id}" | title="${item.title}" | date="${item.date}"`,
        });
        contentParts.push({
          type: 'image',
          mime_type: mime,
          data: Buffer.from(arrBuf).toString('base64'),
        });
        attachedVisionCount += 1;
      } catch {
        // Continue cleanly using text metadata if thumbnail fetch fails
      }
    }

    contentParts.push({
      type: 'text',
      text: `You are a thoughtful film editor crafting a short, nostalgic monthly memory highlight video for "${monthLabel}".
Using ONLY the uploaded photos, dates, titles, journals, and moods provided (NEVER invent people, places, or events not supported by them), design an emotionally resonant slideshow film reel.

All uploaded photos to include in the reel (preserve every id exactly once):
${JSON.stringify(items.map((it) => ({ id: it.id, title: it.title, date: it.date, description: it.description || '' })), null, 2)}

Journal entries from this period:
${JSON.stringify(journals, null, 2)}

Mood logs from this period:
${JSON.stringify(moods, null, 2)}

Return structured JSON with:
- title: poetic, grounded short film title (3-6 words)
- subtitle: warm 1-line subtitle (e.g., "${monthLabel} · Moments kept")
- theme: one of "warm-film", "botanical", "golden-hour", "midnight"
- musicVibe: one of "calm-piano", "warm-ambient", "lofi-breeze"
- narrationScript: gentle 2-4 sentence voiceover script for the whole reel (max 450 chars)
- slides: array with one entry per photo id in a pleasing storytelling order. Each slide has:
  - mediaId (must exactly match one of the input ids)
  - caption (short evocative caption, 4-14 words, no quotes)
  - dateLabel (readable short date like "Dec 23")
  - motion: one of "zoom-in", "zoom-out", "pan-left", "pan-right"
  - filter: one of "natural", "warm", "soft-film", "golden"`,
    });

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: contentParts as never,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              subtitle: { type: 'string' },
              theme: { type: 'string', enum: ['warm-film', 'botanical', 'golden-hour', 'midnight'] },
              musicVibe: { type: 'string', enum: ['calm-piano', 'warm-ambient', 'lofi-breeze'] },
              narrationScript: { type: 'string' },
              slides: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    mediaId: { type: 'string' },
                    caption: { type: 'string' },
                    dateLabel: { type: 'string' },
                    motion: { type: 'string', enum: ['zoom-in', 'zoom-out', 'pan-left', 'pan-right'] },
                    filter: { type: 'string', enum: ['natural', 'warm', 'soft-film', 'golden'] },
                  },
                  required: ['mediaId', 'caption', 'dateLabel', 'motion', 'filter'],
                },
              },
            },
            required: ['title', 'subtitle', 'theme', 'musicVibe', 'narrationScript', 'slides'],
          },
        },
      })
    );

    const reel = extractJsonFromText(interaction.output_text);
    res.json(reel);
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// Generate a meaningful, concise 3-6 word chat title
app.post('/api/ai/generate-title', requireAuth, rateLimit(30), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError('missing'));
    return;
  }
  const schema = z.object({
    messages: z
      .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(4000) }))
      .min(1)
      .max(12),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid conversation data for title generation.' });
    return;
  }
  const snippet = parsed.data.messages
    .slice(0, 6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Companion'}: ${m.content.slice(0, 400)}`)
    .join('\n');

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Write a concise, warm, meaningful 3 to 6 word title summarizing the main topic of this journal chat. Return ONLY the title text, no quotes, no trailing period.\n\n${snippet}`,
        store: false,
        generation_config: { thinking_level: 'minimal' },
      })
    );
    const title = (interaction.output_text || '')
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/\.+$/, '')
      .trim()
      .slice(0, 80);
    res.json({ title: title || 'Daily reflection' });
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// Update an existing journal entry from its continued linked conversation without losing existing content
app.post(
  '/api/ai/update-journal-from-chat',
  requireAuth,
  rateLimit(15),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!isGeminiConfigured()) {
      res.status(503).json(normalizeGeminiError('missing'));
      return;
    }
    const schema = z.object({
      existingJournal: z.object({
        title: z.string().max(180),
        content: z.string().max(40000),
        summary: z.string().max(800).optional(),
        mood: z.string().max(30),
        moodIntensity: z.number().min(1).max(10).optional(),
        tags: z.array(z.string().max(40)).max(12).optional(),
      }),
      messages: z
        .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(16000) }))
        .min(1)
        .max(80),
      writingStyle: z.string().max(40).optional(),
      language: z.string().max(40).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid journal update payload.' });
      return;
    }

    const { existingJournal, messages, writingStyle, language } = parsed.data;
    const transcript = messages
      .map((m) => `${m.role === 'user' ? 'User' : 'Companion'}: ${m.content}`)
      .join('\n\n');

    try {
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          input: `Update the EXISTING first-person journal entry below by thoughtfully weaving in new facts, feelings, clarifications, or edits requested in the continued conversation.
STRICT RULES:
1. Preserve ALL meaningful existing details and paragraphs unless the user explicitly asked to revise or remove them.
2. Never invent events, people, or facts not present in the existing entry or the conversation.
3. Keep the voice consistent with style "${writingStyle || 'Conversational'}" in "${language || 'English'}".
4. Provide a concise changeSummary describing what was added or refined.

EXISTING JOURNAL:
Title: ${existingJournal.title}
Mood: ${existingJournal.mood} (${existingJournal.moodIntensity || 5}/10)
Tags: ${(existingJournal.tags || []).join(', ')}
Content:
${existingJournal.content}

FULL CONVERSATION:
${transcript}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                content: { type: 'string' },
                summary: { type: 'string' },
                mood: { type: 'string', enum: [...MOOD_OPTIONS] },
                moodIntensity: { type: 'integer', minimum: 1, maximum: 10 },
                tags: { type: 'array', items: { type: 'string' } },
                changeSummary: { type: 'string', description: '1 short sentence explaining what changed.' },
              },
              required: ['title', 'content', 'summary', 'mood', 'moodIntensity', 'tags', 'changeSummary'],
            },
          },
        })
      );

      const updated = extractJsonFromText<{
        title: string;
        content: string;
        summary: string;
        mood: string;
        moodIntensity: number;
        tags: string[];
        changeSummary: string;
      }>(interaction.output_text);

      res.json({
        ...updated,
        tags: (updated.tags || []).slice(0, 10),
      });
    } catch (err) {
      const info = normalizeGeminiError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  }
);

// Proactively detect meaningful experiences and connect related memories across dates
app.post('/api/ai/suggest-memories', requireAuth, rateLimit(12), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError('missing'));
    return;
  }
  const schema = z.object({
    journals: z
      .array(
        z.object({
          id: z.string().max(128),
          date: z.string().max(20),
          title: z.string().max(180),
          mood: z.string().max(30).optional(),
          excerpt: z.string().max(600),
        })
      )
      .max(30),
    conversations: z
      .array(
        z.object({
          id: z.string().max(128),
          date: z.string().max(20).optional(),
          title: z.string().max(160),
          preview: z.string().max(300),
        })
      )
      .max(25)
      .optional(),
    mediaTitles: z
      .array(z.object({ id: z.string().max(128), date: z.string().max(20), title: z.string().max(180), type: z.string().max(20) }))
      .max(25)
      .optional(),
    existingMemories: z.array(z.string().max(400)).max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid memory suggestion payload.' });
    return;
  }

  const { journals, conversations = [], mediaTitles = [], existingMemories = [] } = parsed.data;
  if (journals.length === 0 && conversations.length === 0 && mediaTitles.length === 0) {
    res.json({ suggestions: [], connections: [] });
    return;
  }

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `You are Solis's thoughtful memory curator. Review the user's real records below and:
1. Suggest up to 6 genuinely meaningful, durable memories worth keeping (achievements, career milestones, trips, goals, relationships, breakthroughs, celebrations, meaningful days).
2. Identify up to 3 meaningful connections linking related experiences across DIFFERENT dates.

STRICT RULES:
- Never fabricate any event, person, or date. Only cite items explicitly below.
- Do NOT duplicate any already saved memory listed below.
- Return empty arrays if nothing stands out.

ALREADY SAVED MEMORIES (DO NOT DUPLICATE):
${existingMemories.map((m) => `- ${m}`).join('\n') || 'None'}

JOURNALS:
${JSON.stringify(journals, null, 2)}

CHATS:
${JSON.stringify(conversations, null, 2)}

MEDIA:
${JSON.stringify(mediaTitles, null, 2)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              suggestions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    category: {
                      type: 'string',
                      enum: ['preference', 'event', 'goal', 'topic', 'relationship', 'fact', 'summary'],
                    },
                    content: { type: 'string' },
                    date: { type: 'string' },
                    sourceType: { type: 'string', enum: ['chat', 'journal', 'video', 'photo', 'ai'] },
                    sourceId: { type: 'string' },
                  },
                  required: ['category', 'content', 'date', 'sourceType'],
                },
              },
              connections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    description: { type: 'string' },
                    dates: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['title', 'description', 'dates'],
                },
              },
            },
            required: ['suggestions', 'connections'],
          },
        },
      })
    );
    const data = extractJsonFromText<{
      suggestions: Array<{ category: string; content: string; date: string; sourceType: string; sourceId?: string }>;
      connections: Array<{ title: string; description: string; dates: string[] }>;
    }>(interaction.output_text, { suggestions: [], connections: [] });
    res.json({
      suggestions: (data.suggestions || []).slice(0, 6),
      connections: (data.connections || []).slice(0, 3),
    });
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// Unified Daily / Weekly / Monthly / Yearly Recap generator
app.post('/api/ai/generate-recap', requireAuth, rateLimit(12), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError('missing'));
    return;
  }
  const schema = z.object({
    periodType: z.enum(['daily', 'weekly', 'monthly', 'yearly']),
    periodLabel: z.string().min(1).max(80),
    journals: z.array(
      z.object({
        date: z.string(),
        title: z.string(),
        mood: z.string().optional(),
        excerpt: z.string().max(800),
      })
    ),
    moods: z.array(z.object({ date: z.string(), mood: z.string(), intensity: z.number() })),
    events: z.array(z.object({ date: z.string(), title: z.string(), description: z.string().optional() })).optional(),
    mediaTitles: z.array(z.string().max(160)).max(40).optional(),
    chatSummaries: z.array(z.object({ title: z.string().max(160), preview: z.string().max(300) })).max(20).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid recap payload.' });
    return;
  }
  const { periodType, periodLabel, journals, moods, events = [], mediaTitles = [], chatSummaries = [] } = parsed.data;
  if (journals.length === 0 && moods.length === 0 && events.length === 0 && mediaTitles.length === 0 && chatSummaries.length === 0) {
    res.status(400).json({
      error: `No entries, chats, moods, events, or media were found for ${periodLabel} yet.`,
    });
    return;
  }

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Craft a warm, grounded ${periodType} recap for ${periodLabel}.
STRICT RULE: NEVER fabricate memories, people, trips, or events. Only weave together what is explicitly present below.

Journals:
${JSON.stringify(journals, null, 2)}

Chats:
${JSON.stringify(chatSummaries, null, 2)}

Moods:
${JSON.stringify(moods, null, 2)}

Important events:
${JSON.stringify(events, null, 2)}

Photo/Video diary titles:
${JSON.stringify(mediaTitles, null, 2)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              story: { type: 'string', description: 'Warm narrative recap tailored to the period length.' },
              events: { type: 'array', items: { type: 'string' } },
              highlights: { type: 'array', items: { type: 'string' } },
              achievements: { type: 'array', items: { type: 'string' } },
              moodSummary: { type: 'string' },
              reflectionPrompt: { type: 'string' },
            },
            required: ['title', 'story', 'events', 'highlights', 'achievements', 'moodSummary', 'reflectionPrompt'],
          },
        },
      })
    );
    const recap = extractJsonFromText(interaction.output_text);
    res.json(recap);
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// ---------- AI Community Endpoints (NEVER auto-publish; strictly user-confirmed) ----------

// 1. Create a privacy-safe public draft from a private journal entry
app.post('/api/ai/sanitize-journal-public', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    title: z.string().min(1).max(180),
    content: z.string().min(1).max(20000),
    mood: z.string().max(40).optional(),
    preserveVoice: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a journal title and content to prepare for sharing.' });
    return;
  }

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Help the user create a safe, shareable PUBLIC version of their private journal entry.
PRIVACY RULES (CRITICAL):
- Remove or generalize any private identifiers: phone numbers, email addresses, street addresses, account numbers, medical IDs, passwords, license plates, or workplace secrets.
- Replace specific real full names of third parties with general roles (e.g., "a close friend", "my colleague", "a family member") unless clearly a public figure.
- Preserve the user's authentic emotional meaning, warmth, and first-person voice without inventing new facts or events.
- Do not sound sanitized or robotic—make it read naturally like a thoughtful personal essay.
- List concisely in "redactions" what types of private details were removed or generalized (empty array if none found).

Original Title: ${parsed.data.title}
Mood: ${parsed.data.mood || 'unspecified'}
Original Entry:
${parsed.data.content}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              content: { type: 'string' },
              summary: { type: 'string' },
              category: { type: 'string' },
              tags: { type: 'array', items: { type: 'string' } },
              redactions: { type: 'array', items: { type: 'string' } },
            },
            required: ['title', 'content', 'summary', 'category', 'tags', 'redactions'],
          },
        },
      })
    );
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// 2. Suggest captions, summaries, tags & categories for a journal or story
app.post('/api/ai/community-meta', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    title: z.string().max(180).optional(),
    content: z.string().min(1).max(12000),
    target: z.enum(['journal', 'story', 'group_post']).default('journal'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide content to generate suggestions.' });
    return;
  }

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Generate warm, authentic community publishing metadata for this ${parsed.data.target}.
Allowed categories: Reflection, Mindfulness, Gratitude, Growth, Creativity, Relationships, Wellness, Travel & Moments, Daily Life.
Do not invent facts beyond what is written. Keep caption concise (1-2 sentences) and tags lowercase without # symbols (max 5).

Title: ${parsed.data.title || '(none)'}
Content:
${parsed.data.content}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              caption: { type: 'string' },
              summary: { type: 'string' },
              category: { type: 'string' },
              tags: { type: 'array', items: { type: 'string' } },
            },
            required: ['caption', 'summary', 'category', 'tags'],
          },
        },
      })
    );
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// 3. Suggest communities & public journal search themes based on user-chosen interests
app.post('/api/ai/community-discover', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    interests: z.array(z.string().max(60)).max(20),
    availableGroups: z
      .array(z.object({ id: z.string(), name: z.string(), description: z.string().max(300), category: z.string() }))
      .max(40)
      .optional(),
    availableCategories: z.array(z.string()).max(20).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || parsed.data.interests.length === 0) {
    res.status(400).json({ error: 'Share at least one interest so Solis can suggest communities.' });
    return;
  }

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Based ONLY on the interests the user explicitly chose to share below, recommend matching communities from the provided list, suggest relevant journal discovery topics/categories, and suggest 3 gentle writing prompts for public journaling.
NEVER invent fake group IDs. Only include group IDs that appear verbatim in availableGroups.

Shared interests: ${parsed.data.interests.join(', ')}
Available groups: ${JSON.stringify(parsed.data.availableGroups || [])}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              recommendedGroupIds: { type: 'array', items: { type: 'string' } },
              suggestedCategories: { type: 'array', items: { type: 'string' } },
              discoveryKeywords: { type: 'array', items: { type: 'string' } },
              journalIdeas: { type: 'array', items: { type: 'string' } },
              reason: { type: 'string' },
            },
            required: ['recommendedGroupIds', 'suggestedCategories', 'discoveryKeywords', 'journalIdeas', 'reason'],
          },
        },
      })
    );
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// 4. Summarize a community group discussion (post + comments)
app.post('/api/ai/summarize-discussion', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    postTitle: z.string().max(180).optional(),
    postContent: z.string().min(1).max(6000),
    comments: z
      .array(z.object({ authorName: z.string().max(80), content: z.string().max(2000) }))
      .max(60),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a discussion post and comments to summarize.' });
    return;
  }

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Summarize this community discussion concisely and warmly. Only reference points actually made in the post and comments.

Post: ${parsed.data.postTitle ? `${parsed.data.postTitle}\n` : ''}${parsed.data.postContent}

Comments:
${parsed.data.comments.map((c) => `- ${c.authorName}: ${c.content}`).join('\n') || '(No comments yet.)'}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              keyThemes: { type: 'array', items: { type: 'string' } },
              openQuestions: { type: 'array', items: { type: 'string' } },
            },
            required: ['summary', 'keyThemes', 'openQuestions'],
          },
        },
      })
    );
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// 5. Generate weekly community highlights from public posts only
app.post('/api/ai/community-highlights', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    posts: z
      .array(
        z.object({
          title: z.string().max(180),
          authorName: z.string().max(80),
          category: z.string().max(60),
          excerpt: z.string().max(500),
          likeCount: z.number().optional(),
        })
      )
      .min(1)
      .max(30),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'There are not enough public community posts to summarize yet.' });
    return;
  }

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: `Write an uplifting, grounded weekly community digest highlighting ONLY the public journal posts listed below. Never invent posts, authors, or statistics.

Public posts:
${JSON.stringify(parsed.data.posts, null, 2)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              headline: { type: 'string' },
              overview: { type: 'string' },
              topThemes: { type: 'array', items: { type: 'string' } },
              notableMoments: { type: 'array', items: { type: 'string' } },
              communityPrompt: { type: 'string' },
            },
            required: ['headline', 'overview', 'topThemes', 'notableMoments', 'communityPrompt'],
          },
        },
      })
    );
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// Solis AI Buddy — grounded personal memory retrieval, navigation assistant, and allow-listed action proposals
const buddySchema = z.object({
  query: z.string().min(1).max(1200),
  currentRoute: z.string().max(40).default('dashboard'),
  routeRegistry: z.string().max(6000).default(''),
  displayName: z.string().max(120).optional(),
  personality: z.string().max(40).optional(),
  language: z.string().max(40).optional(),
  todayDate: z.string().max(16).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1500),
      })
    )
    .max(12)
    .default([]),
  evidence: z
    .array(
      z.object({
        id: z.string().max(180),
        kind: z.string().max(32),
        title: z.string().max(200),
        date: z.string().max(40),
        timestampLabel: z.string().max(80).optional(),
        excerpt: z.string().max(500),
        conversationId: z.string().max(128).optional(),
        journalId: z.string().max(128).optional(),
        monthKey: z.string().max(16).optional(),
      })
    )
    .max(12)
    .default([]),
  asksForEarliest: z.boolean().optional(),
  vaultIncludedByUser: z.boolean().optional(),
});

app.post('/api/ai/buddy', requireAuth, rateLimit(30), async (req: AuthenticatedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    const info = normalizeGeminiError(new Error('MISSING_API_KEY'));
    res.status(info.status).json({ error: info.message, code: info.code });
    return;
  }

  const parsed = buddySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid AI Buddy request.' });
    return;
  }

  const d = parsed.data;
  const historyText =
    d.history.length > 0
      ? d.history.map((h) => `${h.role === 'user' ? 'User' : 'Buddy'}: ${h.content}`).join('\n')
      : 'No prior buddy messages.';

  const evidenceText =
    d.evidence.length > 0
      ? d.evidence
          .map(
            (e, idx) =>
              `[${idx + 1}] id=${e.id} | type=${e.kind} | title="${e.title}" | date=${e.date}${
                e.timestampLabel ? ` (${e.timestampLabel})` : ''
              }${e.conversationId ? ` | conversationId=${e.conversationId}` : ''}${
                e.journalId ? ` | journalId=${e.journalId}` : ''
              }${e.monthKey ? ` | monthKey=${e.monthKey}` : ''}\nExcerpt: ${e.excerpt}`
          )
          .join('\n\n')
      : 'NO MATCHING STORED RECORDS FOUND.';

  const prompt = `You are Solis AI Buddy, a cute, warm, trustworthy personal robot living inside Solis.
Today's date: ${d.todayDate || new Date().toISOString().slice(0, 10)}.
User name: ${d.displayName || 'Friend'}.
Preferred tone: ${d.personality || 'Supportive'}. Language: ${d.language || 'English'}.
Current page route: ${d.currentRoute}.
Vault searched: ${d.vaultIncludedByUser ? 'Only explicitly user-authorized unlocked items included above.' : 'NO — Private Vault is isolated and was NOT searched.'}

Solis App Navigation Registry:
${d.routeRegistry}

Recent Buddy Conversation:
${historyText}

Verified Stored Records Retrieved for This Question:
${evidenceText}

User Question:
"${d.query}"

CRITICAL GROUNDING & SAFETY RULES:
1. NEVER invent, guess, or fabricate dates, timestamps, events, conversations, journals, or facts.
2. Base "verifiedAnswer" STRICTLY on the verified stored records above or the Solis Navigation Registry.
3. If the user asks about a past personal activity/date (e.g. "when did I start...") and NO matching record is in Verified Stored Records, set confidence="not_found" and honestly say you could not locate any matching record in their Solis history (suggest trying another keyword or checking if it is inside their locked Private Vault).
4. Clearly separate factual verified records ("verifiedAnswer") from any warm interpretation, encouragement, connection, or gentle follow-up ("aiReflection").
5. When the user asks to navigate, find, create a draft, set a reminder, save a memory, customize themes, or start a voice call, propose ONLY predefined allow-listed actions from:
   - navigate (params: route)
   - open_conversation (params: conversationId)
   - open_journal (params: journalId)
   - open_voice (params: prompt optional)
   - open_video (params: prompt optional — launches Solis AI Video Conference with 3D avatar)
   - open_date (params: date YYYY-MM-DD)
   - open_theme_studio (params: route="settings")
   - create_journal_draft (requiresConfirmation=true; params: title, content, date optional, mood optional)
   - create_reminder (requiresConfirmation=true; params: title, date YYYY-MM-DD, time HH:MM)
   - save_memory (requiresConfirmation=true; params: content, category)
6. Mark create_journal_draft, create_reminder, and save_memory ALWAYS with requiresConfirmation=true. Never propose arbitrary code, scripts, or deletions.
7. Include exact citation record IDs in citedRecordIds (only IDs present in the Verified Stored Records above).
8. Provide 2-3 helpful short followUpSuggestions. Keep speechReply concise (1-2 warm spoken sentences, no markdown) for voice playback.`;

  const aiStartMs = Date.now();
  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              confidence: {
                type: 'string',
                enum: ['verified', 'partial', 'not_found', 'guidance'],
              },
              verifiedAnswer: { type: 'string' },
              aiReflection: { type: 'string' },
              speechReply: { type: 'string' },
              citedRecordIds: { type: 'array', items: { type: 'string' } },
              followUpSuggestions: { type: 'array', items: { type: 'string' } },
              proposedActions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: {
                      type: 'string',
                      enum: [
                        'navigate',
                        'open_conversation',
                        'open_journal',
                        'open_voice',
                        'open_video',
                        'open_date',
                        'open_theme_studio',
                        'create_journal_draft',
                        'create_reminder',
                        'save_memory',
                      ],
                    },
                    label: { type: 'string' },
                    description: { type: 'string' },
                    requiresConfirmation: { type: 'boolean' },
                    route: { type: 'string' },
                    conversationId: { type: 'string' },
                    journalId: { type: 'string' },
                    date: { type: 'string' },
                    time: { type: 'string' },
                    monthKey: { type: 'string' },
                    title: { type: 'string' },
                    content: { type: 'string' },
                    mood: { type: 'string' },
                    category: { type: 'string' },
                    prompt: { type: 'string' },
                  },
                  required: ['type', 'label', 'description', 'requiresConfirmation'],
                },
              },
            },
            required: ['confidence', 'verifiedAnswer', 'speechReply', 'citedRecordIds', 'proposedActions'],
          },
        },
      })
    );
    recordAiCall({
      endpoint: '/api/ai/buddy',
      model: 'gemini-helium',
      latencyMs: Date.now() - aiStartMs,
      ok: true,
      inputChars: prompt.length,
      outputChars: (interaction.output_text || '').length,
    });
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    recordAiCall({
      endpoint: '/api/ai/buddy',
      model: 'gemini-helium',
      latencyMs: Date.now() - aiStartMs,
      ok: false,
      errorCode: info.code,
      errorMessage: info.message,
      inputChars: prompt.length,
    });
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// Supported real-time voice companion voices & model availability
app.get('/api/voice/voices', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const info = await listSupportedLiveVoices();
    res.json(info);
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// ================================================================
// SOLIS ADMIN DASHBOARD API (Strict Fail-Closed Server-Side RBAC)
// Never exposes private journals, private chats, or Private Vault data.
// Never uses IAM-requiring Firebase Admin Firestore/Auth calls (Spark-safe).
// ================================================================
app.get('/api/admin/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json(getAdminCheckResponse(req.user));
});

app.get('/api/admin/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const snap = getTelemetrySnapshot();
  res.json({
    startedAtIso: snap.startedAtIso,
    uptimeSeconds: snap.uptimeSeconds,
    services: snap.services,
    http: snap.http,
    ai: {
      totalCalls: snap.ai.totalCalls,
      successCalls: snap.ai.successCalls,
      errorCalls: snap.ai.errorCalls,
      errorRatePercent: snap.ai.errorRatePercent,
      avgLatencyMs: snap.ai.avgLatencyMs,
      estimatedCostUsd: snap.ai.estimatedCostUsd,
      costIsEstimate: true,
    },
    media: {
      signUploadOk: snap.media.signUploadOk,
      signUploadError: snap.media.signUploadError,
      deleteOk: snap.media.deleteOk,
      deleteError: snap.media.deleteError,
      byType: snap.media.byType,
    },
    timeline: snap.timeline,
    privacyGuarantees: {
      privateJournalsHidden: true,
      privateConversationsHidden: true,
      privateVaultEncryptedAndHidden: true,
      sparkPlanMode: true,
    },
  });
});

app.get('/api/admin/ai-metrics', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const snap = getTelemetrySnapshot();
  res.json({
    geminiConfigured: snap.services.geminiConfigured,
    startedAtIso: snap.startedAtIso,
    uptimeSeconds: snap.uptimeSeconds,
    ...snap.ai,
    timeline: snap.timeline,
    note: 'Token counts and USD costs are approximate estimates derived from server-observed character lengths during the current server process lifetime (no prompts or private contents are logged).',
  });
});

app.get('/api/admin/media-metrics', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  const snap = getTelemetrySnapshot();
  const usage = await fetchCloudinaryUsage();
  res.json({
    cloudinaryConfigured: snap.services.cloudinaryConfigured,
    cloudinaryWarnings: snap.services.cloudinaryWarnings,
    startedAtIso: snap.startedAtIso,
    uptimeSeconds: snap.uptimeSeconds,
    events: snap.media,
    timeline: snap.timeline,
    usage,
  });
});

app.get('/api/admin/system-health', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const snap = getTelemetrySnapshot();
  res.json({
    status: snap.http.status5xx > 10 ? 'degraded' : 'healthy',
    startedAtIso: snap.startedAtIso,
    uptimeSeconds: snap.uptimeSeconds,
    nodeVersion: snap.nodeVersion,
    memory: snap.memory,
    services: snap.services,
    http: snap.http,
    routes: snap.routes,
    timeline: snap.timeline,
    recentApiFailures: snap.recentApiFailures,
    recentErrors: snap.recentErrors,
    firestoreNote:
      'Server-side Admin SDK Firestore access is intentionally disabled on the free Spark plan. Live Firestore connectivity is verified directly by the authenticated admin client under strict isAdmin() security rules.',
  });
});

const clientErrorSchema = z.object({
  message: z.string().min(1).max(240),
  code: z.string().max(48).optional(),
  route: z.string().max(120).optional(),
});

app.post(
  '/api/admin/client-error',
  requireAuth,
  rateLimit(15),
  (req: AuthenticatedRequest, res: Response) => {
    const parsed = clientErrorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid error report.' });
      return;
    }
    recordAppError({
      source: 'client',
      code: parsed.data.code || 'CLIENT_ERROR',
      message: parsed.data.message,
      route: parsed.data.route || '/',
    });
    res.json({ ok: true });
  }
);

// Global error handler for API
app.use('/api', (err: unknown, req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled API error:', err);
  const msg = err instanceof Error ? err.message : 'Internal server error';
  recordAppError({
    source: 'api',
    code: 'UNHANDLED_EXCEPTION',
    message: msg,
    route: req.path || '/api',
    status: 500,
  });
  res.status(500).json({ error: msg });
});

async function startServer() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = http.createServer(app);
  attachLiveVoiceServer(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Solis server listening on http://localhost:${PORT} (${isProd ? 'production' : 'dev'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
