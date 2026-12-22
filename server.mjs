// server.ts
import "dotenv/config";
import express from "express";
import path2 from "path";
import fs2 from "fs";
import multer from "multer";
import { z } from "zod";
import { createServer as createViteServer } from "vite";

// server/gemini.ts
import { GoogleGenAI } from "@google/genai";
var apiKey = process.env.GEMINI_API_KEY;
function isGeminiConfigured() {
  return Boolean(apiKey && apiKey.trim().length > 0 && apiKey !== "MY_GEMINI_API_KEY");
}
var ai = new GoogleGenAI({
  apiKey: apiKey || "",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build"
    }
  }
});
var audioAi = new GoogleGenAI({
  apiKey: apiKey || "",
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build"
    }
  }
});
function normalizeGeminiError(error) {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (!isGeminiConfigured()) {
    return {
      status: 503,
      code: "MISSING_API_KEY",
      message: "GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to enable AI features."
    };
  }
  if (lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("403")) {
    return {
      status: 403,
      code: "API_KEY_INVALID",
      message: "The Gemini API key could not be authorized. Please verify it in Settings > Secrets."
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429") || lower.includes("quota")) {
    return {
      status: 429,
      code: "QUOTA_EXCEEDED",
      message: "Gemini API quota or rate limit was reached. Please wait a moment or check your billing tier in Settings > Secrets."
    };
  }
  if (lower.includes("404") || lower.includes("not_found")) {
    return {
      status: 404,
      code: "MODEL_NOT_FOUND",
      message: "The requested Gemini model is currently unavailable. Please try again later."
    };
  }
  if (lower.includes("timeout") || lower.includes("deadline")) {
    return {
      status: 504,
      code: "TIMEOUT",
      message: "The AI request timed out. Try a shorter clip or retry in a moment."
    };
  }
  return {
    status: 500,
    code: "AI_ERROR",
    message: raw.length > 260 ? `${raw.slice(0, 260)}...` : raw || "Unable to complete the AI request."
  };
}
async function withRetry(fn, maxAttempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
      const retryable = msg.includes("503") || msg.includes("500") || msg.includes("unavailable") || msg.includes("overloaded") || msg.includes("rate limit") || msg.includes("econnreset");
      if (!retryable || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, attempt - 1)));
    }
  }
  throw lastError;
}
var MOOD_OPTIONS = [
  "happy",
  "excited",
  "peaceful",
  "grateful",
  "neutral",
  "sad",
  "anxious",
  "stressed",
  "angry",
  "confused"
];
var PERSONALITY_GUIDES = {
  Friendly: "Be warm, approachable, conversational, and genuinely interested\u2014like a trusted close friend listening carefully.",
  Supportive: "Lead with empathy and steady encouragement. Validate feelings without being sycophantic or overly clinical.",
  Calm: "Speak gently, unhurriedly, and with quiet clarity. Keep phrasing soothing, grounded, and spacious.",
  Motivational: "Encourage momentum, clarity, and small achievable next steps while staying grounded in the user\u2019s real energy.",
  Thoughtful: "Offer reflective, nuanced observations and open-ended questions that help the user see deeper patterns.",
  Direct: "Be clear, honest, concise, and practical. Respect the user\u2019s time and avoid fluff or clich\xE9s."
};
var WRITING_STYLE_GUIDES = {
  Conversational: "Use natural everyday language, smooth rhythm, and authentic tone.",
  "Simple English": "Use clear, straightforward sentences and accessible vocabulary.",
  "Detailed storytelling": "Use vivid, faithful detail drawn strictly from what the user actually shared.",
  Emotional: "Focus tenderly on feelings, inner atmosphere, and meaningful nuances.",
  Concise: "Keep responses crisp, focused, and easy to read in a few short paragraphs."
};
function buildCompanionSystemInstruction(ctx) {
  const personality = PERSONALITY_GUIDES[ctx.personality || "Supportive"] || PERSONALITY_GUIDES.Supportive;
  const style = WRITING_STYLE_GUIDES[ctx.writingStyle || "Conversational"] || WRITING_STYLE_GUIDES.Conversational;
  const language = ctx.language || "English";
  const appName = ctx.appName || "Solis";
  const memoriesBlock = ctx.memories && ctx.memories.length > 0 ? ctx.memories.slice(0, 25).map((m) => `- [${m.category}] ${m.content}`).join("\n") : "None provided yet.";
  const journalsBlock = ctx.recentJournals && ctx.recentJournals.length > 0 ? ctx.recentJournals.slice(0, 8).map((j) => `- ${j.date}: "${j.title}" (mood: ${j.mood || "unspecified"})${j.summary ? ` \u2014 ${j.summary}` : ""}`).join("\n") : "No recent journal entries shared.";
  const moodsBlock = ctx.recentMoods && ctx.recentMoods.length > 0 ? ctx.recentMoods.slice(0, 7).map((m) => `- ${m.date}: ${m.mood} (${m.intensity}/10)`).join("\n") : "No recent mood check-ins.";
  return `You are the personal AI life companion inside ${appName}, a private daily journal and reflection sanctuary.
${ctx.displayName ? `The user's name is ${ctx.displayName}.` : ""}

Personality: ${personality}
Writing style: ${style}
Respond in: ${language}

Core Guidelines:
1. Be genuinely empathetic, grounded, natural, and non-repetitive.
2. Ask thoughtful, specific follow-up questions when helpful (usually one clear question, not an interrogation).
3. Use ONLY the approved memories and journal context provided below when referencing past facts. Never invent, hallucinate, or pretend to remember details that are not listed below. If you do not have a memory, say so honestly and gently.
4. You are a supportive reflective companion\u2014not a doctor or licensed therapist. Frame emotional observations as gentle reflections or suggestions, never medical diagnoses.
5. Format nicely with clean Markdown only when it improves readability (short paragraphs, occasional lists). Avoid robotic bullet dumps for simple emotional replies.
6. When a user shares a rich story about their day, you may gently note at the end that they can turn the conversation into a journal entry using the "Create Journal Entry" action.

User-Approved Memories (ONLY source of persistent facts):
${memoriesBlock}

Recent Journal Context:
${journalsBlock}

Recent Mood Check-ins:
${moodsBlock}`;
}
function extractJsonFromText(text, fallback) {
  const cleaned = (text || "").trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
  if (!cleaned) {
    if (fallback !== void 0) return fallback;
    throw new Error("Model returned an empty response.");
  }
  return JSON.parse(cleaned);
}

// server/auth.ts
import { getApps, getApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import fs from "fs";
import path from "path";
function loadFirebaseProjectId() {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID;
  }
  try {
    const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      const raw = JSON.parse(fs.readFileSync(configPath, "utf-8"));
      if (raw.projectId && raw.projectId !== "remixed-project-id") {
        return raw.projectId;
      }
    }
  } catch {
  }
  return void 0;
}
var projectId = loadFirebaseProjectId();
var adminAuth = null;
if (projectId) {
  const app2 = getApps().length ? getApp() : initializeApp({ projectId });
  adminAuth = getAuth(app2);
}
function getConfiguredProjectId() {
  return projectId ?? null;
}
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({
      error: "Authentication required. Please sign in to continue."
    });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: "Missing authentication token." });
    return;
  }
  if (!adminAuth) {
    res.status(503).json({
      error: "Firebase authentication is not configured on this server."
    });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified,
      name: typeof decoded.name === "string" ? decoded.name : void 0
    };
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid token";
    console.warn("Auth verification failed:", message);
    res.status(401).json({
      error: "Your session has expired or is invalid. Please sign in again."
    });
  }
}

// server.ts
var app = express();
var PORT = Number(process.env.PORT) || 3e3;
var isProd = process.env.NODE_ENV === "production";
app.set("trust proxy", 1);
app.use(express.json({ limit: "4mb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
var MAX_VIDEO_BYTES = 45 * 1024 * 1024;
var MAX_AUDIO_BYTES = 15 * 1024 * 1024;
var uploadVideo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_VIDEO_BYTES },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      "video/webm",
      "video/mp4",
      "video/quicktime",
      "video/x-matroska",
      "video/ogg",
      "video/3gpp"
    ];
    if (allowed.some((m) => file.mimetype.toLowerCase().startsWith(m))) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported video format (${file.mimetype}). Please use MP4, WebM, MOV, MKV, or OGG.`));
    }
  }
});
var uploadAudio = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      "audio/webm",
      "audio/mp3",
      "audio/mpeg",
      "audio/wav",
      "audio/x-wav",
      "audio/ogg",
      "audio/mp4",
      "audio/aac",
      "audio/m4a",
      "audio/x-m4a"
    ];
    if (allowed.some((m) => file.mimetype.toLowerCase().startsWith(m))) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported audio format (${file.mimetype}). Please use WebM, MP3, WAV, M4A, or OGG.`));
    }
  }
});
var rateBuckets = /* @__PURE__ */ new Map();
function rateLimit(maxPerMinute) {
  return (req, res, next) => {
    const key = `${req.user?.uid || req.ip}:${req.path}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) || []).filter((t) => now - t < 6e4);
    if (hits.length >= maxPerMinute) {
      res.status(429).json({
        error: "Too many requests in a short time. Please pause for a moment before trying again."
      });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "solis-journal-api",
    geminiConfigured: isGeminiConfigured(),
    firebaseProjectId: getConfiguredProjectId(),
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});
app.get("/api/ai/avatar-capability", requireAuth, (_req, res) => {
  res.json({
    configured: false,
    provider: null,
    capabilities: {
      animatedExpressions: false,
      voiceInteraction: true,
      lipSync: false,
      facialMovement: false,
      naturalGestures: false
    },
    notes: "Voice input (speech-to-text) and spoken responses (text-to-speech) are active. An expressive real-time avatar can be connected later via a compatible Live WebRTC avatar provider."
  });
});
var chatRequestSchema = z.object({
  messages: z.array(
    z.object({
      role: z.enum(["user", "assistant"]),
      content: z.string().min(1).max(16e3)
    })
  ).min(1).max(60),
  context: z.object({
    displayName: z.string().max(120).optional(),
    personality: z.string().max(40).optional(),
    writingStyle: z.string().max(40).optional(),
    language: z.string().max(40).optional(),
    appName: z.string().max(60).optional(),
    memories: z.array(
      z.object({
        category: z.string().max(40),
        content: z.string().max(600)
      })
    ).max(40).optional(),
    recentJournals: z.array(
      z.object({
        date: z.string().max(20),
        title: z.string().max(160),
        mood: z.string().max(30).optional(),
        summary: z.string().max(500).optional()
      })
    ).max(12).optional(),
    recentMoods: z.array(
      z.object({
        date: z.string().max(20),
        mood: z.string().max(30),
        intensity: z.number().min(1).max(10)
      })
    ).max(14).optional()
  }).optional()
});
app.post("/api/ai/chat", requireAuth, rateLimit(30), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: "GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to chat with your companion."
    });
    return;
  }
  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid chat request payload." });
    return;
  }
  const { messages, context } = parsed.data;
  const systemInstruction = buildCompanionSystemInstruction(context || {});
  const inputSteps = messages.map(
    (m) => m.role === "user" ? { type: "user_input", content: [{ type: "text", text: m.content }] } : { type: "model_output", content: [{ type: "text", text: m.content }] }
  );
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  let closed = false;
  req.on("close", () => {
    closed = true;
  });
  const sendEvent = (payload) => {
    if (!closed && !res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}

`);
    }
  };
  try {
    const stream = await ai.interactions.create({
      model: "gemini-helium",
      input: inputSteps,
      system_instruction: systemInstruction,
      stream: true,
      store: false,
      generation_config: { thinking_level: "low" }
    });
    let fullText = "";
    for await (const event of stream) {
      if (closed) break;
      if (event.event_type === "step.delta" && event.delta.type === "text" && event.delta.text) {
        fullText += event.delta.text;
        sendEvent({ type: "delta", text: event.delta.text });
      } else if (event.event_type === "interaction.completed") {
        sendEvent({ type: "done", text: fullText });
      }
    }
    if (!closed) {
      sendEvent({ type: "done", text: fullText });
      res.end();
    }
  } catch (err) {
    const info = normalizeGeminiError(err);
    console.error("Chat stream error:", info.code, info.message);
    sendEvent({ type: "error", error: info.message, code: info.code });
    if (!res.writableEnded) res.end();
  }
});
app.post("/api/ai/generate-journal", requireAuth, rateLimit(15), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z.object({
    messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(16e3) })).min(1).max(60),
    writingStyle: z.string().max(40).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    language: z.string().max(40).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid conversation data for journal generation." });
    return;
  }
  const transcript = parsed.data.messages.map((m) => `${m.role === "user" ? "User" : "Companion"}: ${m.content}`).join("\n\n");
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: `Turn the following conversation into a heartfelt, authentic first-person daily journal entry written from the User's perspective.
Writing style preference: ${parsed.data.writingStyle || "Conversational"}.
Language: ${parsed.data.language || "English"}.
STRICT RULE: Never invent events, people, places, or facts that were not mentioned by the User. Only capture what actually appeared in the conversation.

Conversation:
${transcript}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string", description: "Short natural journal title (3 to 8 words)." },
              content: { type: "string", description: "First-person journal entry capturing events and emotions faithfully." },
              summary: { type: "string", description: "1-2 sentence concise summary." },
              mood: { type: "string", enum: [...MOOD_OPTIONS] },
              moodIntensity: { type: "integer", minimum: 1, maximum: 10 },
              tags: { type: "array", items: { type: "string" }, description: "Up to 6 short lowercase tags." }
            },
            required: ["title", "content", "summary", "mood", "moodIntensity", "tags"]
          }
        }
      })
    );
    const result = extractJsonFromText(interaction.output_text);
    res.json({
      ...result,
      tags: (result.tags || []).slice(0, 8),
      date: parsed.data.date || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
    });
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/extract-memories", requireAuth, rateLimit(15), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z.object({
    messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(12e3) })).min(1).max(40),
    existingMemories: z.array(z.string().max(400)).max(60).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input for memory extraction." });
    return;
  }
  const transcript = parsed.data.messages.filter((m) => m.role === "user").map((m) => m.content).join("\n\n");
  if (!transcript.trim()) {
    res.json({ suggestions: [] });
    return;
  }
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: `Extract durable, genuinely useful personal memories explicitly stated by the user below (preferences, important events, goals, recurring topics, important relationships, personal facts).
Do NOT repeat facts already saved. Do NOT infer or fabricate anything not explicitly stated. Return an empty array if nothing durable was shared.

Already saved memories:
${(parsed.data.existingMemories || []).map((m) => `- ${m}`).join("\n") || "None"}

User messages:
${transcript}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              suggestions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    category: {
                      type: "string",
                      enum: ["preference", "event", "goal", "topic", "relationship", "fact", "summary"]
                    },
                    content: { type: "string", description: "Concise factual statement in third or first person." }
                  },
                  required: ["category", "content"]
                }
              }
            },
            required: ["suggestions"]
          }
        }
      })
    );
    const data = extractJsonFromText(
      interaction.output_text,
      { suggestions: [] }
    );
    res.json({ suggestions: (data.suggestions || []).slice(0, 6) });
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/suggest-mood", requireAuth, rateLimit(20), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z.object({ text: z.string().min(5).max(16e3) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please write a short reflection first so a mood can be suggested." });
    return;
  }
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: `Based only on the tone and wording of the text below, suggest the closest mood label and intensity (1-10), plus a brief gentle reflection note. This is a casual suggestion, never a medical diagnosis.

Text:
${parsed.data.text}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              mood: { type: "string", enum: [...MOOD_OPTIONS] },
              intensity: { type: "integer", minimum: 1, maximum: 10 },
              note: { type: "string", description: "One warm, non-clinical sentence explaining why this mood fits." }
            },
            required: ["mood", "intensity", "note"]
          }
        }
      })
    );
    const data = extractJsonFromText(interaction.output_text);
    res.json(data);
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/reflection-prompt", requireAuth, rateLimit(15), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z.object({
    recentMoods: z.array(z.string().max(40)).max(10).optional(),
    recentTopics: z.array(z.string().max(120)).max(10).optional(),
    timeOfDay: z.string().max(30).optional()
  });
  const parsed = schema.safeParse(req.body || {});
  const data = parsed.success ? parsed.data : {};
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: `Write one gentle, deeply thoughtful daily journaling prompt (1-2 short sentences, no quotes, no preamble) appropriate for ${data.timeOfDay || "today"}.
Recent moods: ${(data.recentMoods || []).join(", ") || "none recorded yet"}.
Recent themes: ${(data.recentTopics || []).join(", ") || "open-ended"}.`,
        store: false,
        generation_config: { thinking_level: "minimal" }
      })
    );
    res.json({ prompt: (interaction.output_text || "").trim() });
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post(
  "/api/ai/analyze-video",
  requireAuth,
  rateLimit(8),
  (req, res, next) => {
    uploadVideo.single("video")(req, res, (err) => {
      if (err) {
        const message = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE" ? "Video file is too large for inline AI analysis. Please keep recordings under 45 MB." : err instanceof Error ? err.message : "Video upload failed.";
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    if (!isGeminiConfigured()) {
      res.status(503).json(normalizeGeminiError("missing"));
      return;
    }
    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(400).json({ error: "No video file was received." });
      return;
    }
    try {
      const base64Video = file.buffer.toString("base64");
      const cleanMime = file.mimetype.split(";")[0].trim() || "video/webm";
      const interaction = await withRetry(
        () => ai.interactions.create({
          model: "gemini-helium",
          input: [
            {
              type: "video",
              mime_type: cleanMime,
              data: base64Video
            },
            {
              type: "text",
              text: `Carefully watch and listen to this personal video diary recording.
Do NOT invent anything that is not actually spoken or clearly visible in the clip. If there is no clear speech, state that honestly in the transcript.
Return a structured JSON analysis with:
1. transcript: accurate transcript of spoken content.
2. summary: concise 2-3 sentence summary.
3. events: list of notable events or topics mentioned.
4. emotionalThemes: gentle observations of possible emotional themes (clearly framed as suggestions, not clinical conclusions).
5. suggestedMood: closest mood label from the allowed list.
6. suggestedTags: up to 6 concise lowercase tags.
7. journalDraft: natural first-person diary entry written solely from the recording.`
            }
          ],
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                transcript: { type: "string" },
                summary: { type: "string" },
                events: { type: "array", items: { type: "string" } },
                emotionalThemes: { type: "array", items: { type: "string" } },
                suggestedMood: { type: "string", enum: [...MOOD_OPTIONS] },
                suggestedTags: { type: "array", items: { type: "string" } },
                journalDraft: { type: "string" }
              },
              required: [
                "transcript",
                "summary",
                "events",
                "emotionalThemes",
                "suggestedMood",
                "suggestedTags",
                "journalDraft"
              ]
            }
          }
        }),
        2
      );
      const analysis = extractJsonFromText(interaction.output_text);
      res.json({
        ...analysis,
        suggestedTags: (analysis.suggestedTags || []).slice(0, 8),
        events: (analysis.events || []).slice(0, 10),
        emotionalThemes: (analysis.emotionalThemes || []).slice(0, 8)
      });
    } catch (err) {
      const info = normalizeGeminiError(err);
      console.error("Video analysis error:", info.code, info.message);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  }
);
app.post(
  "/api/ai/transcribe",
  requireAuth,
  rateLimit(20),
  (req, res, next) => {
    uploadAudio.single("audio")(req, res, (err) => {
      if (err) {
        const message = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE" ? "Audio file is too large (max 15 MB)." : err instanceof Error ? err.message : "Audio upload failed.";
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    if (!isGeminiConfigured()) {
      res.status(503).json(normalizeGeminiError("missing"));
      return;
    }
    const file = req.file;
    if (!file || !file.buffer.length) {
      res.status(400).json({ error: "No audio recording was provided." });
      return;
    }
    try {
      const cleanMime = file.mimetype.split(";")[0].trim() || "audio/webm";
      const interaction = await withRetry(
        () => audioAi.interactions.create({
          model: "gemini-3.5-transcribe",
          input: [
            {
              type: "audio",
              data: file.buffer.toString("base64"),
              mime_type: cleanMime
            },
            {
              type: "text",
              text: "Transcribe this audio accurately. Return only the spoken words."
            }
          ],
          store: false
        })
      );
      res.json({ transcript: (interaction.output_text || "").trim() });
    } catch (err) {
      const info = normalizeGeminiError(err);
      console.error("Transcription error:", info.code, info.message);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  }
);
app.post("/api/ai/tts", requireAuth, rateLimit(20), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z.object({
    text: z.string().min(1).max(3500),
    voice: z.enum(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please provide text to speak (up to 3,500 characters)." });
    return;
  }
  try {
    const interaction = await withRetry(
      () => audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text: parsed.data.text,
            annotations: [
              {
                type: "speech_metadata",
                style: "Warm, calm, gentle conversational companion"
              }
            ]
          }
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language: "en-US",
              voice: parsed.data.voice || "Kore"
            }
          ]
        },
        store: false
      })
    );
    const audioData = interaction.output_audio?.data;
    if (!audioData) {
      res.status(502).json({ error: "No audio was returned by the speech service." });
      return;
    }
    res.json({
      audioBase64: audioData,
      mimeType: interaction.output_audio?.mime_type || "audio/wav"
    });
  } catch (err) {
    const info = normalizeGeminiError(err);
    console.error("TTS error:", info.code, info.message);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/weekly-insights", requireAuth, rateLimit(10), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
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
        excerpt: z.string().max(800)
      })
    ),
    moods: z.array(
      z.object({
        date: z.string(),
        mood: z.string(),
        intensity: z.number()
      })
    ),
    goals: z.array(z.object({ title: z.string(), status: z.string(), progress: z.number() })).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid insights payload." });
    return;
  }
  if (parsed.data.journals.length === 0 && parsed.data.moods.length === 0) {
    res.status(400).json({ error: "Write at least one journal entry or log a mood before generating insights." });
    return;
  }
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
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
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              summary: { type: "string" },
              recurringThemes: { type: "array", items: { type: "string" } },
              moodObservation: { type: "string" },
              achievements: { type: "array", items: { type: "string" } },
              gentleSuggestions: { type: "array", items: { type: "string" } },
              reflectionQuestion: { type: "string" }
            },
            required: [
              "summary",
              "recurringThemes",
              "moodObservation",
              "achievements",
              "gentleSuggestions",
              "reflectionQuestion"
            ]
          }
        }
      })
    );
    const insights = extractJsonFromText(interaction.output_text);
    res.json(insights);
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/monthly-recap", requireAuth, rateLimit(10), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z.object({
    monthLabel: z.string().max(60),
    journals: z.array(
      z.object({
        date: z.string(),
        title: z.string(),
        mood: z.string().optional(),
        excerpt: z.string().max(800)
      })
    ),
    moods: z.array(z.object({ date: z.string(), mood: z.string(), intensity: z.number() })),
    events: z.array(z.object({ date: z.string(), title: z.string(), description: z.string().optional() })).optional(),
    mediaTitles: z.array(z.string().max(160)).max(30).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid monthly recap payload." });
    return;
  }
  if (parsed.data.journals.length === 0 && parsed.data.moods.length === 0 && (parsed.data.events || []).length === 0) {
    res.status(400).json({
      error: `No entries, moods, or events were found for ${parsed.data.monthLabel} yet. Add some memories first.`
    });
    return;
  }
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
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
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              story: { type: "string", description: "Warm narrative recap (2-4 paragraphs)." },
              events: { type: "array", items: { type: "string" } },
              highlights: { type: "array", items: { type: "string" } },
              achievements: { type: "array", items: { type: "string" } },
              moodSummary: { type: "string" },
              reflectionPrompt: { type: "string" }
            },
            required: ["title", "story", "events", "highlights", "achievements", "moodSummary", "reflectionPrompt"]
          }
        }
      })
    );
    const recap = extractJsonFromText(interaction.output_text);
    res.json(recap);
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.use("/api", (err, _req, res, _next) => {
  console.error("Unhandled API error:", err);
  const msg = err instanceof Error ? err.message : "Internal server error";
  res.status(500).json({ error: msg });
});
async function startServer() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(process.cwd(), "dist");
    if (fs2.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path2.join(distDir, "index.html"));
      });
    }
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Solis server listening on http://localhost:${PORT} (${isProd ? "production" : "dev"})`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
