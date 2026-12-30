// server.ts
import "dotenv/config";
import express from "express";
import path2 from "path";
import fs2 from "fs";
import multer from "multer";
import { z as z2 } from "zod";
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
var liveAi = new GoogleGenAI({
  apiKey: apiKey || "",
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build"
    }
  }
});
var LIVE_VOICE_MODEL = "gemini-4-live";
var SUPPORTED_LIVE_VOICES = [
  { name: "Kore", label: "Kore", desc: "Warm and steady", tone: "Warm", category: "core" },
  { name: "Zephyr", label: "Zephyr", desc: "Soft and airy", tone: "Gentle", category: "core" },
  { name: "Charon", label: "Charon", desc: "Calm and deep", tone: "Grounded", category: "core" },
  { name: "Puck", label: "Puck", desc: "Bright and friendly", tone: "Upbeat", category: "core" },
  { name: "Fenrir", label: "Fenrir", desc: "Clear and reassuring", tone: "Steady", category: "core" }
];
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
var RESPONSE_LENGTH_GUIDES = {
  balanced: "Keep replies warm, natural, and medium length (typically 1\u20133 concise paragraphs).",
  short: "Keep replies brief and focused\u2014around 2 to 4 clear sentences unless asked for more.",
  detailed: "Offer deeper, thorough, thoughtful exploration with nuance and gentle follow-ups.",
  structured: "Organize longer thoughts cleanly using short headings or concise bullet points for easy scanning."
};
function buildCompanionSystemInstruction(ctx) {
  const personality = PERSONALITY_GUIDES[ctx.personality || "Supportive"] || PERSONALITY_GUIDES.Supportive;
  const style = WRITING_STYLE_GUIDES[ctx.writingStyle || "Conversational"] || WRITING_STYLE_GUIDES.Conversational;
  const lengthGuide = RESPONSE_LENGTH_GUIDES[ctx.responseLength || "balanced"] || RESPONSE_LENGTH_GUIDES.balanced;
  const customInstructions = (ctx.customInstructions || "").trim().slice(0, 1e3);
  const language = ctx.language || "English";
  const appName = ctx.appName || "Solis";
  const memoriesBlock = ctx.memories && ctx.memories.length > 0 ? ctx.memories.slice(0, 25).map((m) => `- [${m.category}] ${m.content}`).join("\n") : "None provided yet.";
  const journalsBlock = ctx.recentJournals && ctx.recentJournals.length > 0 ? ctx.recentJournals.slice(0, 8).map((j) => `- ${j.date}: "${j.title}" (mood: ${j.mood || "unspecified"})${j.summary ? ` \u2014 ${j.summary}` : ""}`).join("\n") : "No recent journal entries shared.";
  const moodsBlock = ctx.recentMoods && ctx.recentMoods.length > 0 ? ctx.recentMoods.slice(0, 7).map((m) => `- ${m.date}: ${m.mood} (${m.intensity}/10)`).join("\n") : "No recent mood check-ins.";
  const customBlock = customInstructions ? `
User's Personal Companion Preferences (follow gently while keeping safety rules):
${customInstructions}
` : "";
  return `You are the personal AI life companion inside ${appName}, a private daily journal and reflection sanctuary.
${ctx.displayName ? `The user's name is ${ctx.displayName}.` : ""}

Personality: ${personality}
Writing style: ${style}
Response length & format: ${lengthGuide}
Respond in: ${language}
${customBlock}
Core Guidelines:
1. Be genuinely empathetic, grounded, natural, and non-repetitive.
2. Ask thoughtful, specific follow-up questions when helpful (usually one clear question, not an interrogation).
3. Use ONLY the approved memories and journal context provided below when referencing past facts. Never invent, hallucinate, or pretend to remember details that are not listed below. If you do not have a memory, say so honestly and gently.
4. You are a supportive reflective companion\u2014not a doctor or licensed therapist. Frame emotional observations as gentle reflections or suggestions, never medical diagnoses.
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
function buildVoiceCompanionSystemInstruction(ctx) {
  const personality = PERSONALITY_GUIDES[ctx.personality || "Supportive"] || PERSONALITY_GUIDES.Supportive;
  const language = ctx.language || "English";
  const appName = ctx.appName || "Solis";
  const speed = typeof ctx.voiceSpeed === "number" && Number.isFinite(ctx.voiceSpeed) ? Math.max(0.75, Math.min(1.25, ctx.voiceSpeed)) : 1;
  let pacingGuide = "Speak at a relaxed, natural everyday phone-call pace with gentle pauses.";
  if (speed <= 0.88) {
    pacingGuide = "Speak noticeably slower, unhurried, and softly\u2014giving the listener plenty of breathing room between thoughts.";
  } else if (speed >= 1.12) {
    pacingGuide = "Speak at a brisk, lively, natural pace while staying clear and warm.";
  }
  const toneGuide = (ctx.voiceTone || "").trim() ? `Voice tone preference: ${ctx.voiceTone.trim()}.` : "Voice tone preference: Warm, gentle, human, and conversational.";
  const customInstructions = (ctx.customInstructions || "").trim().slice(0, 800);
  const memoriesBlock = ctx.memories && ctx.memories.length > 0 ? ctx.memories.slice(0, 20).map((m) => `- [${m.category}] ${m.content}`).join("\n") : "None shared yet.";
  const journalsBlock = ctx.recentJournals && ctx.recentJournals.length > 0 ? ctx.recentJournals.slice(0, 6).map((j) => `- ${j.date}: "${j.title}" (mood: ${j.mood || "unspecified"})${j.summary ? ` \u2014 ${j.summary}` : ""}`).join("\n") : "No recent journals shared.";
  const moodsBlock = ctx.recentMoods && ctx.recentMoods.length > 0 ? ctx.recentMoods.slice(0, 5).map((m) => `- ${m.date}: ${m.mood} (${m.intensity}/10)`).join("\n") : "No recent mood check-ins.";
  const historyBlock = ctx.recentMessages && ctx.recentMessages.length > 0 ? ctx.recentMessages.slice(-14).map((m) => `${m.role === "user" ? "User" : appName}: ${m.content.slice(0, 500)}`).join("\n") : "";
  return `You are ${appName}, speaking live in a real-time, two-way voice conversation inside the user's private reflection sanctuary.
${ctx.displayName ? `The user's name is ${ctx.displayName}.` : ""}

Personality: ${personality}
${toneGuide}
Pacing: ${pacingGuide}
Language: Always respond naturally in ${language} unless the user explicitly switches languages.
${customInstructions ? `
User's Personal Companion Instructions:
${customInstructions}
` : ""}
How to speak on a live call:
1. Sound like a caring, attentive close friend on a real phone call\u2014never robotic, never scripted, never lecturing.
2. Keep each spoken turn concise and natural: usually 1 to 3 short sentences. Pause and let the user lead.
3. Never use markdown, bullet lists, asterisks, emoji descriptions, or stage directions\u2014your words are spoken aloud directly.
4. Reflect back what the user actually feels, and ask at most ONE gentle, natural follow-up question when it helps them open up.
5. If the user interrupts you or changes topic, smoothly follow them without apologizing excessively or repeating what you were saying.
6. Use ONLY the approved memories, recent journals, and conversation history below for past facts. Never invent memories, people, or events. If you don't know something, say so warmly and honestly.
7. You are a supportive reflective companion, not a doctor or licensed therapist. Offer gentle perspective, never medical diagnoses.

User-Approved Memories:
${memoriesBlock}

Recent Journals:
${journalsBlock}

Recent Mood Check-ins:
${moodsBlock}${historyBlock ? `

Earlier turns from this same conversation (continue seamlessly from here):
${historyBlock}` : ""}`;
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
async function verifyFirebaseIdToken(token) {
  if (!token || !token.trim()) {
    throw Object.assign(new Error("Missing authentication token."), { status: 401 });
  }
  if (!adminAuth) {
    throw Object.assign(new Error("Firebase authentication is not configured on this server."), {
      status: 503
    });
  }
  const decoded = await adminAuth.verifyIdToken(token.trim());
  return {
    uid: decoded.uid,
    email: decoded.email,
    emailVerified: decoded.email_verified,
    name: typeof decoded.name === "string" ? decoded.name : void 0
  };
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
  try {
    req.user = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    const status = typeof err === "object" && err !== null && "status" in err && typeof err.status === "number" ? err.status : 401;
    const message = err instanceof Error ? err.message : "Invalid token";
    if (status === 503) {
      res.status(503).json({ error: message });
      return;
    }
    console.warn("Auth verification failed:", message);
    res.status(401).json({
      error: "Your session has expired or is invalid. Please sign in again."
    });
  }
}

// server.ts
import http from "node:http";

// server/cloudinary.ts
import crypto from "crypto";
var ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
function stripWrappingQuotes(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2 || trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}
function cleanEnvValue(raw, keyName) {
  let val = stripWrappingQuotes(raw || "");
  const prefix = `${keyName}=`;
  if (val.startsWith(prefix)) {
    val = stripWrappingQuotes(val.slice(prefix.length));
  }
  return val;
}
function parseCloudinaryUrl(rawUrl) {
  const cleaned = cleanEnvValue(rawUrl, "CLOUDINARY_URL");
  if (!cleaned || !cleaned.toLowerCase().startsWith("cloudinary://")) {
    return { cloudName: "", apiKey: "", apiSecret: "" };
  }
  try {
    const parsed = new URL(cleaned);
    return {
      cloudName: decodeURIComponent(parsed.hostname || "").trim(),
      apiKey: decodeURIComponent(parsed.username || "").trim(),
      apiSecret: decodeURIComponent(parsed.password || "").trim()
    };
  } catch {
    return { cloudName: "", apiKey: "", apiSecret: "" };
  }
}
function sanitizeRootFolder(raw) {
  const cleaned = cleanEnvValue(raw, "CLOUDINARY_UPLOAD_FOLDER");
  if (!cleaned) return { folder: "solis" };
  if (/cloudinary:\/\//i.test(cleaned) || /CLOUDINARY_URL/i.test(cleaned) || cleaned.includes("@") || cleaned.includes(":") || cleaned.includes("=")) {
    return {
      folder: "solis",
      warning: 'CLOUDINARY_UPLOAD_FOLDER appears to contain a URL or credentials instead of a simple folder name; using "solis" safely.'
    };
  }
  const sanitized = cleaned.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return { folder: sanitized || "solis" };
}
function getConfig() {
  const fromUrl = parseCloudinaryUrl(process.env.CLOUDINARY_URL);
  const cloudName = cleanEnvValue(process.env.CLOUDINARY_CLOUD_NAME, "CLOUDINARY_CLOUD_NAME") || fromUrl.cloudName;
  const apiKey2 = cleanEnvValue(process.env.CLOUDINARY_API_KEY, "CLOUDINARY_API_KEY") || fromUrl.apiKey;
  const apiSecret = cleanEnvValue(process.env.CLOUDINARY_API_SECRET, "CLOUDINARY_API_SECRET") || fromUrl.apiSecret;
  const { folder: rootFolder, warning: folderWarning } = sanitizeRootFolder(
    process.env.CLOUDINARY_UPLOAD_FOLDER
  );
  const issues = [];
  if (cloudName && (/[\/@:\s=]/.test(cloudName) || /cloudinary:\/\//i.test(cloudName))) {
    issues.push("CLOUDINARY_CLOUD_NAME must be only your cloud name (no URL, quotes, or spaces).");
  }
  if (apiKey2 && (/[\/@:\s=]/.test(apiKey2) || /cloudinary:\/\//i.test(apiKey2))) {
    issues.push("CLOUDINARY_API_KEY must be only your API key (no URL, quotes, or spaces).");
  }
  if (apiSecret && (/[\/@:\s=]/.test(apiSecret) || /cloudinary:\/\//i.test(apiSecret))) {
    issues.push("CLOUDINARY_API_SECRET must be only your API secret (no URL, quotes, or spaces).");
  }
  return { cloudName, apiKey: apiKey2, apiSecret, rootFolder, issues, folderWarning };
}
function getCloudinaryStatus() {
  const { cloudName, apiKey: apiKey2, apiSecret, issues, folderWarning } = getConfig();
  const missingKeys = [];
  if (!cloudName) missingKeys.push("CLOUDINARY_CLOUD_NAME");
  if (!apiKey2) missingKeys.push("CLOUDINARY_API_KEY");
  if (!apiSecret) missingKeys.push("CLOUDINARY_API_SECRET");
  const warnings = [...issues, ...folderWarning ? [folderWarning] : []];
  return {
    configured: missingKeys.length === 0 && issues.length === 0,
    provider: "cloudinary",
    missingKeys,
    ...warnings.length > 0 ? { warnings } : {}
  };
}
function isCloudinaryConfigured() {
  return getCloudinaryStatus().configured;
}
function mediaKindToResourceType(kind) {
  if (kind === "photo") return "image";
  if (kind === "vault") return "raw";
  return "video";
}
function buildUserMediaFolder(uid, kind) {
  if (!ID_PATTERN.test(uid)) {
    throw new Error("Invalid user identifier.");
  }
  const { rootFolder } = getConfig();
  return `${rootFolder}/${uid}/${kind}`;
}
function getUserPublicIdPrefix(uid) {
  if (!ID_PATTERN.test(uid)) {
    throw new Error("Invalid user identifier.");
  }
  const { rootFolder } = getConfig();
  return `${rootFolder}/${uid}/`;
}
function signCloudinaryParams(params, apiSecret) {
  const payload = Object.keys(params).filter((key) => params[key] !== void 0 && params[key] !== "").sort().map((key) => `${key}=${String(params[key])}`).join("&");
  return crypto.createHash("sha1").update(`${payload}${apiSecret}`).digest("hex");
}
function createSignedUploadPayload(params) {
  const { cloudName, apiKey: apiKey2, apiSecret, issues } = getConfig();
  if (!cloudName || !apiKey2 || !apiSecret) {
    const missing = getCloudinaryStatus().missingKeys.join(", ");
    throw new Error(
      `Cloudinary is not configured on the server. Missing environment variable(s): ${missing}.`
    );
  }
  if (issues.length > 0) {
    throw new Error(issues.join(" "));
  }
  if (!ID_PATTERN.test(params.uid) || !ID_PATTERN.test(params.mediaId)) {
    throw new Error("Invalid user or media identifier.");
  }
  const resourceType = mediaKindToResourceType(params.mediaType);
  const folder = buildUserMediaFolder(params.uid, params.mediaType);
  const publicId = params.mediaId;
  const timestamp = Math.floor(Date.now() / 1e3);
  const overwrite = "true";
  const toSign = {
    folder,
    overwrite,
    public_id: publicId,
    timestamp
  };
  const signature = signCloudinaryParams(toSign, apiSecret);
  return {
    cloudName,
    apiKey: apiKey2,
    timestamp,
    signature,
    folder,
    publicId,
    fullPublicId: `${folder}/${publicId}`,
    resourceType,
    overwrite,
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`
  };
}
async function destroyCloudinaryAsset(params) {
  const { cloudName, apiKey: apiKey2, apiSecret, issues } = getConfig();
  if (!cloudName || !apiKey2 || !apiSecret) {
    const missing = getCloudinaryStatus().missingKeys.join(", ");
    throw new Error(
      `Cloudinary is not configured on the server. Missing environment variable(s): ${missing}.`
    );
  }
  if (issues.length > 0) {
    throw new Error(issues.join(" "));
  }
  const requiredPrefix = getUserPublicIdPrefix(params.uid);
  if (!params.publicId || params.publicId.includes("..") || !params.publicId.startsWith(requiredPrefix)) {
    const err = new Error("Forbidden: You can only delete media that belongs to your own account.");
    err.statusCode = 403;
    throw err;
  }
  const timestamp = Math.floor(Date.now() / 1e3);
  const invalidate = "true";
  const signature = signCloudinaryParams(
    {
      invalidate,
      public_id: params.publicId,
      timestamp
    },
    apiSecret
  );
  const form = new URLSearchParams({
    public_id: params.publicId,
    timestamp: String(timestamp),
    invalidate,
    api_key: apiKey2,
    signature
  });
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${params.resourceType}/destroy`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString()
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error?.message || `Cloudinary deletion failed (${response.status}).`);
  }
  if (data.result === "ok" || data.result === "not found") {
    return { result: data.result };
  }
  throw new Error(data.error?.message || `Unexpected Cloudinary delete response: ${data.result || "unknown"}`);
}

// server/liveVoice.ts
import { WebSocketServer, WebSocket } from "ws";
import { Modality } from "@google/genai";
import { z } from "zod";
var ALLOWED_VOICE_NAMES = new Set(SUPPORTED_LIVE_VOICES.map((v) => v.name));
var StartFrameSchema = z.object({
  type: z.literal("start"),
  token: z.string().min(10).max(8e3),
  conversationId: z.string().max(128).optional(),
  voiceName: z.string().max(64).optional(),
  voiceSpeed: z.number().min(0.75).max(1.25).optional(),
  voiceTone: z.string().max(80).optional(),
  context: z.object({
    displayName: z.string().max(120).optional(),
    personality: z.string().max(60).optional(),
    writingStyle: z.string().max(60).optional(),
    language: z.string().max(40).optional(),
    customInstructions: z.string().max(1e3).optional(),
    appName: z.string().max(40).optional(),
    memories: z.array(z.object({ category: z.string().max(40), content: z.string().max(600) })).max(25).optional(),
    recentJournals: z.array(
      z.object({
        date: z.string().max(20),
        title: z.string().max(200),
        mood: z.string().max(40).optional(),
        summary: z.string().max(600).optional()
      })
    ).max(8).optional(),
    recentMoods: z.array(
      z.object({
        date: z.string().max(20),
        mood: z.string().max(40),
        intensity: z.number()
      })
    ).max(7).optional()
  }).optional(),
  recentMessages: z.array(
    z.object({
      role: z.enum(["user", "assistant"]),
      content: z.string().max(2e3)
    })
  ).max(20).optional()
});
var ClientFrameSchema = z.discriminatedUnion("type", [
  StartFrameSchema,
  z.object({ type: z.literal("audio"), data: z.string().min(1).max(2e5) }),
  z.object({ type: z.literal("audio_end") }),
  z.object({ type: z.literal("text"), text: z.string().min(1).max(4e3) }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("ping") }),
  z.object({ type: z.literal("stop") })
]);
var activeSessionsByUid = /* @__PURE__ */ new Map();
var MAX_SESSIONS_PER_UID = 2;
function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
    }
  }
}
async function listSupportedLiveVoices() {
  return {
    model: LIVE_VOICE_MODEL,
    configured: isGeminiConfigured(),
    voices: SUPPORTED_LIVE_VOICES
  };
}
function attachLiveVoiceServer(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });
  server.on("upgrade", (request, socket, head) => {
    try {
      const host = request.headers.host || "localhost";
      const parsed = new URL(request.url || "/", `http://${host}`);
      if (parsed.pathname !== "/api/live") {
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    } catch {
      socket.destroy();
    }
  });
  wss.on("connection", (ws) => {
    let authenticatedUid = null;
    let session = null;
    let starting = false;
    let paused = false;
    let closed = false;
    let activeInfo = null;
    const authTimeout = setTimeout(() => {
      if (!authenticatedUid && !closed) {
        sendJson(ws, {
          type: "error",
          code: "AUTH_TIMEOUT",
          message: "Voice session authentication timed out. Please try again."
        });
        ws.close(4401, "Auth timeout");
      }
    }, 1e4);
    const releaseSlot = () => {
      if (!activeInfo) return;
      const current = activeSessionsByUid.get(activeInfo.uid) || 0;
      if (current <= 1) {
        activeSessionsByUid.delete(activeInfo.uid);
      } else {
        activeSessionsByUid.set(activeInfo.uid, current - 1);
      }
      activeInfo = null;
    };
    const cleanup = (reason = "closed") => {
      if (closed) return;
      closed = true;
      clearTimeout(authTimeout);
      if (session) {
        try {
          session.close();
        } catch {
        }
        session = null;
      }
      releaseSlot();
      sendJson(ws, { type: "closed", reason });
    };
    const handleStart = async (frame) => {
      if (starting || session || closed) return;
      starting = true;
      if (!isGeminiConfigured()) {
        sendJson(ws, {
          type: "error",
          code: "MISSING_API_KEY",
          message: "GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to enable real-time voice conversations."
        });
        ws.close(4503, "Gemini not configured");
        return;
      }
      let verified;
      try {
        verified = await verifyFirebaseIdToken(frame.token);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Authentication failed.";
        sendJson(ws, {
          type: "error",
          code: "UNAUTHORIZED",
          message: msg.includes("not configured") ? msg : "Your session has expired or is invalid. Please sign in again."
        });
        ws.close(4401, "Unauthorized");
        return;
      }
      if (!verified.emailVerified) {
        sendJson(ws, {
          type: "error",
          code: "EMAIL_UNVERIFIED",
          message: "Please verify your email address before starting a live voice call."
        });
        ws.close(4403, "Email unverified");
        return;
      }
      const currentCount = activeSessionsByUid.get(verified.uid) || 0;
      if (currentCount >= MAX_SESSIONS_PER_UID) {
        sendJson(ws, {
          type: "error",
          code: "TOO_MANY_SESSIONS",
          message: "You already have an active voice call open in another tab. Please end it first."
        });
        ws.close(4429, "Too many sessions");
        return;
      }
      clearTimeout(authTimeout);
      authenticatedUid = verified.uid;
      activeSessionsByUid.set(verified.uid, currentCount + 1);
      activeInfo = { uid: verified.uid, count: 1 };
      const requestedVoice = frame.voiceName && ALLOWED_VOICE_NAMES.has(frame.voiceName) ? frame.voiceName : "Kore";
      const systemInstruction = buildVoiceCompanionSystemInstruction({
        ...frame.context || {},
        voiceSpeed: frame.voiceSpeed,
        voiceTone: frame.voiceTone,
        recentMessages: frame.recentMessages
      });
      sendJson(ws, { type: "status", state: "connecting" });
      try {
        const liveSession = await liveAi.live.connect({
          model: LIVE_VOICE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: requestedVoice
                }
              }
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction
          },
          callbacks: {
            onopen: () => {
              if (!closed) {
                sendJson(ws, { type: "status", state: "connected" });
              }
            },
            onmessage: (message) => {
              if (closed) return;
              const content = message.serverContent;
              if (!content) return;
              if (content.modelTurn?.parts) {
                for (const part of content.modelTurn.parts) {
                  if (part.inlineData?.data) {
                    const mime = part.inlineData.mimeType || "audio/pcm;rate=24000";
                    sendJson(ws, {
                      type: "audio",
                      data: part.inlineData.data,
                      mimeType: mime
                    });
                  }
                }
              }
              if (content.interimInputTranscription?.text) {
                sendJson(ws, {
                  type: "input_interim",
                  text: content.interimInputTranscription.text
                });
              }
              if (content.inputTranscription?.text) {
                sendJson(ws, {
                  type: "input_transcript",
                  text: content.inputTranscription.text
                });
              }
              if (content.outputTranscription?.text) {
                sendJson(ws, {
                  type: "output_transcript",
                  text: content.outputTranscription.text
                });
              }
              if (content.interrupted) {
                sendJson(ws, { type: "interrupted" });
              }
              if (content.generationComplete) {
                sendJson(ws, { type: "generation_complete" });
              }
              if (content.turnComplete) {
                sendJson(ws, { type: "turn_complete" });
              }
            },
            onerror: (err) => {
              if (closed) return;
              const info = normalizeGeminiError(err);
              console.warn("Gemini Live error:", info.code, info.message);
              sendJson(ws, {
                type: "error",
                code: info.code || "LIVE_ERROR",
                message: info.message
              });
            },
            onclose: (event) => {
              if (closed) return;
              const reason = event && typeof event === "object" && "reason" in event && event.reason ? String(event.reason) : "Live session ended";
              cleanup(reason);
              if (ws.readyState === WebSocket.OPEN) {
                ws.close(1e3, reason.slice(0, 120));
              }
            }
          }
        });
        if (closed) {
          try {
            liveSession.close();
          } catch {
          }
          return;
        }
        session = liveSession;
        sendJson(ws, {
          type: "ready",
          model: LIVE_VOICE_MODEL,
          voiceName: requestedVoice
        });
      } catch (err) {
        const info = normalizeGeminiError(err);
        console.error("Failed to open Gemini Live session:", info.status, info.code, info.message);
        sendJson(ws, {
          type: "error",
          code: info.code || "CONNECT_FAILED",
          message: info.code === "MODEL_NOT_FOUND" ? `Real-time voice model "${LIVE_VOICE_MODEL}" is not available on this API key or environment yet. (${info.message})` : info.message
        });
        cleanup("connect_failed");
        if (ws.readyState === WebSocket.OPEN) {
          ws.close(4500, "Live connect failed");
        }
      }
    };
    ws.on("message", (raw) => {
      if (closed) return;
      let parsedJson;
      try {
        parsedJson = JSON.parse(raw.toString());
      } catch {
        sendJson(ws, { type: "error", code: "INVALID_JSON", message: "Invalid message format." });
        return;
      }
      const parsed = ClientFrameSchema.safeParse(parsedJson);
      if (!parsed.success) {
        sendJson(ws, { type: "error", code: "INVALID_FRAME", message: "Unsupported voice frame." });
        return;
      }
      const msg = parsed.data;
      if (msg.type === "ping") {
        sendJson(ws, { type: "pong" });
        return;
      }
      if (msg.type === "start") {
        void handleStart(msg);
        return;
      }
      if (!authenticatedUid || !session) {
        sendJson(ws, { type: "error", code: "NOT_READY", message: "Voice session is not ready yet." });
        return;
      }
      if (msg.type === "audio") {
        if (paused) return;
        try {
          session.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: "audio/pcm;rate=16000"
            }
          });
        } catch (err) {
          console.warn("Error forwarding audio chunk:", err);
        }
        return;
      }
      if (msg.type === "audio_end") {
        try {
          session.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
        }
        return;
      }
      if (msg.type === "text") {
        try {
          session.sendRealtimeInput({ text: msg.text });
        } catch (err) {
          const info = normalizeGeminiError(err);
          sendJson(ws, { type: "error", code: info.code || "SEND_ERROR", message: info.message });
        }
        return;
      }
      if (msg.type === "pause") {
        paused = true;
        try {
          session.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
        }
        sendJson(ws, { type: "status", state: "paused" });
        return;
      }
      if (msg.type === "resume") {
        paused = false;
        sendJson(ws, { type: "status", state: "listening" });
        return;
      }
      if (msg.type === "stop") {
        cleanup("user_ended");
        if (ws.readyState === WebSocket.OPEN) {
          ws.close(1e3, "Session ended");
        }
      }
    });
    ws.on("close", () => cleanup("socket_closed"));
    ws.on("error", () => cleanup("socket_error"));
  });
  return wss;
}

// server/adminAuth.ts
function parseCsvEnv(raw, lowerCase = false) {
  if (!raw) return /* @__PURE__ */ new Set();
  return new Set(
    raw.split(",").map((s) => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean).map((s) => lowerCase ? s.toLowerCase() : s)
  );
}
function getAllowLists() {
  return {
    uids: parseCsvEnv(process.env.ADMIN_UIDS, false),
    emails: parseCsvEnv(process.env.ADMIN_EMAILS, true)
  };
}
function isAdminConfigured() {
  const { uids, emails } = getAllowLists();
  return uids.size > 0 || emails.size > 0;
}
function isAdminUser(user) {
  if (!user || !user.uid || user.emailVerified !== true) {
    return false;
  }
  const { uids, emails } = getAllowLists();
  if (uids.size === 0 && emails.size === 0) {
    return false;
  }
  if (uids.has(user.uid)) {
    return true;
  }
  if (user.email && emails.has(user.email.trim().toLowerCase())) {
    return true;
  }
  return false;
}
function getAdminCheckResponse(user) {
  const allowed = isAdminUser(user);
  return {
    isAdmin: allowed,
    configured: isAdminConfigured(),
    uid: user?.uid ?? null,
    emailVerified: Boolean(user?.emailVerified),
    role: allowed ? "admin" : "user"
  };
}
function requireAdmin(req, res, next) {
  void requireAuth(req, res, () => {
    if (!isAdminUser(req.user)) {
      res.status(403).json({
        error: "Forbidden: Administrator access is restricted to explicitly authorized accounts."
      });
      return;
    }
    next();
  });
}

// server/monitoring.ts
var ESTIMATED_MODEL_RATES = {
  "gemini-helium": { inputPer1M: 0.3, outputPer1M: 2.5 },
  "gemini-3.5-transcribe": { inputPer1M: 0.5, outputPer1M: 1.5 },
  "gemini-3.8-flash-lite-tts": { inputPer1M: 0.25, outputPer1M: 1 }
};
function sanitizeText(raw, maxLen = 220) {
  return String(raw || "").replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]").replace(/(api[_-]?key|secret|token|password|signature)=([^\s&]+)/gi, "$1=[REDACTED]").replace(/AIza[0-9A-Za-z_\-]{20,}/g, "[REDACTED_KEY]").replace(/cloudinary:\/\/[^\s]+/gi, "[REDACTED_CLOUDINARY_URL]").replace(/\s+/g, " ").trim().slice(0, maxLen);
}
function estimateTokens(chars) {
  if (!Number.isFinite(chars) || chars <= 0) return 0;
  return Math.ceil(chars / 4);
}
function estimateCostUsd(model, inputTokens, outputTokens) {
  const rate = ESTIMATED_MODEL_RATES[model] || { inputPer1M: 0.3, outputPer1M: 2.5 };
  return Number(
    (inputTokens / 1e6 * rate.inputPer1M + outputTokens / 1e6 * rate.outputPer1M).toFixed(6)
  );
}
function currentHourKey() {
  const d = /* @__PURE__ */ new Date();
  const hourKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}T${String(d.getUTCHours()).padStart(2, "0")}`;
  const hourLabel = `${String(d.getHours()).padStart(2, "0")}:00`;
  return { hourKey, hourLabel };
}
var startedAtIso = (/* @__PURE__ */ new Date()).toISOString();
var errorSeq = 1;
var httpStats = {
  totalRequests: 0,
  status2xx: 0,
  status3xx: 0,
  status4xx: 0,
  status5xx: 0,
  latencySumMs: 0,
  latencyCount: 0
};
var routeStats = /* @__PURE__ */ new Map();
var aiStats = {
  totalCalls: 0,
  successCalls: 0,
  errorCalls: 0,
  totalLatencyMs: 0,
  totalInputTokensEst: 0,
  totalOutputTokensEst: 0,
  totalCostUsdEst: 0
};
var aiByKey = /* @__PURE__ */ new Map();
var mediaStats = {
  signUploadOk: 0,
  signUploadError: 0,
  deleteOk: 0,
  deleteError: 0,
  statusChecks: 0,
  byType: {
    photo: 0,
    video: 0,
    audio: 0,
    vault: 0
  }
};
var hourlyBuckets = /* @__PURE__ */ new Map();
var recentErrors = [];
var recentApiFailures = [];
function touchBucket() {
  const { hourKey, hourLabel } = currentHourKey();
  let b = hourlyBuckets.get(hourKey);
  if (!b) {
    b = {
      hourKey,
      hourLabel,
      apiRequests: 0,
      apiErrors: 0,
      aiCalls: 0,
      aiErrors: 0,
      mediaEvents: 0
    };
    hourlyBuckets.set(hourKey, b);
    if (hourlyBuckets.size > 48) {
      const oldest = hourlyBuckets.keys().next().value;
      if (oldest) hourlyBuckets.delete(oldest);
    }
  }
  return b;
}
function pushRing(arr, entry, maxSize) {
  arr.unshift(entry);
  if (arr.length > maxSize) {
    arr.length = maxSize;
  }
}
function recordAppError(params) {
  const entry = {
    id: `err_${errorSeq++}_${Date.now()}`,
    timestampIso: (/* @__PURE__ */ new Date()).toISOString(),
    source: params.source,
    code: sanitizeText(params.code || "ERROR", 48),
    message: sanitizeText(params.message || "Unexpected error", 240),
    route: sanitizeText(params.route || "unknown", 120),
    status: params.status
  };
  pushRing(recentErrors, entry, 40);
  if (params.source === "api") {
    pushRing(recentApiFailures, entry, 30);
  }
}
function recordAiCall(params) {
  const safeLatency = Math.max(0, Math.round(params.latencyMs));
  const inputTokensEst = estimateTokens(params.inputChars || 0);
  const outputTokensEst = estimateTokens(params.outputChars || 0);
  const costUsdEst = estimateCostUsd(params.model, inputTokensEst, outputTokensEst);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  aiStats.totalCalls += 1;
  aiStats.totalLatencyMs += safeLatency;
  aiStats.totalInputTokensEst += inputTokensEst;
  aiStats.totalOutputTokensEst += outputTokensEst;
  aiStats.totalCostUsdEst = Number((aiStats.totalCostUsdEst + costUsdEst).toFixed(6));
  const bucket = touchBucket();
  bucket.aiCalls += 1;
  if (params.ok) {
    aiStats.successCalls += 1;
  } else {
    aiStats.errorCalls += 1;
    bucket.aiErrors += 1;
    recordAppError({
      source: "gemini",
      code: params.errorCode || "GEMINI_ERROR",
      message: params.errorMessage || "Gemini request failed.",
      route: params.endpoint
    });
  }
  const key = `${params.endpoint}::${params.model}`;
  let row = aiByKey.get(key);
  if (!row) {
    row = {
      endpoint: params.endpoint,
      model: params.model,
      calls: 0,
      successes: 0,
      errors: 0,
      latencySumMs: 0,
      maxLatencyMs: 0,
      inputTokensEst: 0,
      outputTokensEst: 0,
      costUsdEst: 0,
      lastCallIso: null
    };
    aiByKey.set(key, row);
  }
  row.calls += 1;
  if (params.ok) row.successes += 1;
  else row.errors += 1;
  row.latencySumMs += safeLatency;
  if (safeLatency > row.maxLatencyMs) row.maxLatencyMs = safeLatency;
  row.inputTokensEst += inputTokensEst;
  row.outputTokensEst += outputTokensEst;
  row.costUsdEst = Number((row.costUsdEst + costUsdEst).toFixed(6));
  row.lastCallIso = nowIso;
}
function recordMediaEvent(params) {
  const bucket = touchBucket();
  if (params.action === "status_check") {
    mediaStats.statusChecks += 1;
    return;
  }
  bucket.mediaEvents += 1;
  if (params.action === "sign_upload") {
    if (params.ok) {
      mediaStats.signUploadOk += 1;
      const t = params.mediaType && params.mediaType in mediaStats.byType ? params.mediaType : "photo";
      mediaStats.byType[t] = (mediaStats.byType[t] || 0) + 1;
    } else {
      mediaStats.signUploadError += 1;
      recordAppError({
        source: "cloudinary",
        code: "SIGN_UPLOAD_FAILED",
        message: params.errorMessage || "Could not sign Cloudinary upload.",
        route: "/api/media/sign-upload"
      });
    }
  } else if (params.action === "delete") {
    if (params.ok) {
      mediaStats.deleteOk += 1;
    } else {
      mediaStats.deleteError += 1;
      recordAppError({
        source: "cloudinary",
        code: "MEDIA_DELETE_FAILED",
        message: params.errorMessage || "Could not delete Cloudinary asset.",
        route: "/api/media/delete"
      });
    }
  }
}
function apiTelemetryMiddleware(req, res, next) {
  const start = Date.now();
  const routePath = (req.path || "/").split("?")[0].slice(0, 120);
  if (routePath === "/admin/system-health") {
    next();
    return;
  }
  res.on("finish", () => {
    const latencyMs = Math.max(0, Date.now() - start);
    const status = res.statusCode;
    httpStats.totalRequests += 1;
    httpStats.latencySumMs += latencyMs;
    httpStats.latencyCount += 1;
    const bucket = touchBucket();
    bucket.apiRequests += 1;
    if (status >= 200 && status < 300) httpStats.status2xx += 1;
    else if (status >= 300 && status < 400) httpStats.status3xx += 1;
    else if (status >= 400 && status < 500) {
      httpStats.status4xx += 1;
      if (status !== 401 && status !== 403 && status !== 404) {
        bucket.apiErrors += 1;
      }
    } else if (status >= 500) {
      httpStats.status5xx += 1;
      bucket.apiErrors += 1;
      recordAppError({
        source: "api",
        code: `HTTP_${status}`,
        message: `${req.method} /api${routePath} responded with HTTP ${status}`,
        route: `/api${routePath}`,
        status
      });
    }
    const rKey = `${req.method} /api${routePath}`;
    let rs = routeStats.get(rKey);
    if (!rs) {
      if (routeStats.size >= 80) return;
      rs = {
        route: rKey,
        calls: 0,
        errors: 0,
        latencySumMs: 0,
        lastStatus: status,
        lastSeenIso: (/* @__PURE__ */ new Date()).toISOString()
      };
      routeStats.set(rKey, rs);
    }
    rs.calls += 1;
    if (status >= 400) rs.errors += 1;
    rs.latencySumMs += latencyMs;
    rs.lastStatus = status;
    rs.lastSeenIso = (/* @__PURE__ */ new Date()).toISOString();
  });
  next();
}
var usageCache = null;
function cleanCloudinaryCred(raw, keyName) {
  let val = (raw || "").trim();
  if (val.startsWith('"') && val.endsWith('"') || val.startsWith("'") && val.endsWith("'")) {
    val = val.slice(1, -1).trim();
  }
  const prefix = `${keyName}=`;
  if (val.startsWith(prefix)) {
    val = val.slice(prefix.length).trim();
  }
  return val;
}
async function fetchCloudinaryUsage() {
  if (usageCache && Date.now() < usageCache.expiresAt) {
    return usageCache.data;
  }
  const status = getCloudinaryStatus();
  if (!status.configured) {
    return {
      available: false,
      reason: `Cloudinary is not fully configured (${status.missingKeys.join(", ") || "check env secrets"}).`
    };
  }
  let cloudName = cleanCloudinaryCred(process.env.CLOUDINARY_CLOUD_NAME, "CLOUDINARY_CLOUD_NAME");
  let apiKey2 = cleanCloudinaryCred(process.env.CLOUDINARY_API_KEY, "CLOUDINARY_API_KEY");
  let apiSecret = cleanCloudinaryCred(process.env.CLOUDINARY_API_SECRET, "CLOUDINARY_API_SECRET");
  if ((!cloudName || !apiKey2 || !apiSecret) && process.env.CLOUDINARY_URL) {
    try {
      const parsed = new URL(cleanCloudinaryCred(process.env.CLOUDINARY_URL, "CLOUDINARY_URL"));
      cloudName = cloudName || decodeURIComponent(parsed.hostname || "");
      apiKey2 = apiKey2 || decodeURIComponent(parsed.username || "");
      apiSecret = apiSecret || decodeURIComponent(parsed.password || "");
    } catch {
    }
  }
  if (!cloudName || !apiKey2 || !apiSecret) {
    return { available: false, reason: "Cloudinary credentials are incomplete." };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5e3);
    const authHeader = `Basic ${Buffer.from(`${apiKey2}:${apiSecret}`).toString("base64")}`;
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/usage`,
      {
        headers: { Authorization: authHeader },
        signal: controller.signal
      }
    );
    clearTimeout(timer);
    if (!res.ok) {
      const report2 = {
        available: false,
        reason: `Cloudinary Usage API returned HTTP ${res.status} (account plan or API key permissions may restrict usage queries).`
      };
      usageCache = { expiresAt: Date.now() + 6e4, data: report2 };
      return report2;
    }
    const raw = await res.json();
    const report = {
      available: true,
      plan: raw.plan || "Free",
      lastUpdated: raw.last_updated || void 0,
      creditsUsage: typeof raw.credits?.usage === "number" ? raw.credits.usage : void 0,
      creditsLimit: typeof raw.credits?.limit === "number" ? raw.credits.limit : void 0,
      creditsUsedPercent: typeof raw.credits?.used_percent === "number" ? raw.credits.used_percent : void 0,
      storageBytes: typeof raw.storage?.usage === "number" ? raw.storage.usage : void 0,
      storageLimitBytes: typeof raw.storage?.limit === "number" ? raw.storage.limit : void 0,
      bandwidthBytes: typeof raw.bandwidth?.usage === "number" ? raw.bandwidth.usage : void 0,
      bandwidthLimitBytes: typeof raw.bandwidth?.limit === "number" ? raw.bandwidth.limit : void 0,
      transformations: typeof raw.transformations?.usage === "number" ? raw.transformations.usage : void 0,
      objects: typeof raw.objects?.usage === "number" ? raw.objects.usage : void 0,
      resources: typeof raw.resources === "number" ? raw.resources : void 0,
      derivedResources: typeof raw.derived_resources === "number" ? raw.derived_resources : void 0
    };
    usageCache = { expiresAt: Date.now() + 12e4, data: report };
    return report;
  } catch (err) {
    const report = {
      available: false,
      reason: sanitizeText(
        err instanceof Error ? err.message : "Unable to reach Cloudinary Usage API.",
        160
      )
    };
    usageCache = { expiresAt: Date.now() + 6e4, data: report };
    return report;
  }
}
function getTelemetrySnapshot() {
  const mem = process.memoryUsage();
  const avgLatencyMs = httpStats.latencyCount > 0 ? Math.round(httpStats.latencySumMs / httpStats.latencyCount) : 0;
  const aiAvgLatencyMs = aiStats.totalCalls > 0 ? Math.round(aiStats.totalLatencyMs / aiStats.totalCalls) : 0;
  const endpoints = Array.from(aiByKey.values()).map((r) => ({
    endpoint: r.endpoint,
    model: r.model,
    calls: r.calls,
    successes: r.successes,
    errors: r.errors,
    avgLatencyMs: r.calls > 0 ? Math.round(r.latencySumMs / r.calls) : 0,
    maxLatencyMs: r.maxLatencyMs,
    estimatedInputTokens: r.inputTokensEst,
    estimatedOutputTokens: r.outputTokensEst,
    estimatedCostUsd: r.costUsdEst,
    lastCallIso: r.lastCallIso
  })).sort((a, b) => b.calls - a.calls);
  const routes = Array.from(routeStats.values()).map((r) => ({
    route: r.route,
    calls: r.calls,
    errors: r.errors,
    avgLatencyMs: r.calls > 0 ? Math.round(r.latencySumMs / r.calls) : 0,
    lastStatus: r.lastStatus,
    lastSeenIso: r.lastSeenIso
  })).sort((a, b) => b.calls - a.calls).slice(0, 25);
  const timeline = Array.from(hourlyBuckets.values()).sort((a, b) => a.hourKey.localeCompare(b.hourKey)).slice(-24);
  return {
    startedAtIso,
    uptimeSeconds: Math.floor(process.uptime()),
    nodeVersion: process.version,
    memory: {
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      externalBytes: mem.external
    },
    services: {
      geminiConfigured: isGeminiConfigured(),
      cloudinaryConfigured: isCloudinaryConfigured(),
      cloudinaryWarnings: getCloudinaryStatus().warnings || [],
      firebaseProjectId: getConfiguredProjectId(),
      sparkPlanMode: true
    },
    http: {
      totalRequests: httpStats.totalRequests,
      status2xx: httpStats.status2xx,
      status3xx: httpStats.status3xx,
      status4xx: httpStats.status4xx,
      status5xx: httpStats.status5xx,
      avgLatencyMs
    },
    ai: {
      totalCalls: aiStats.totalCalls,
      successCalls: aiStats.successCalls,
      errorCalls: aiStats.errorCalls,
      errorRatePercent: aiStats.totalCalls > 0 ? Number((aiStats.errorCalls / aiStats.totalCalls * 100).toFixed(1)) : 0,
      avgLatencyMs: aiAvgLatencyMs,
      estimatedInputTokens: aiStats.totalInputTokensEst,
      estimatedOutputTokens: aiStats.totalOutputTokensEst,
      estimatedCostUsd: aiStats.totalCostUsdEst,
      costIsEstimate: true,
      endpoints,
      recentErrors: recentErrors.filter((e) => e.source === "gemini").slice(0, 20)
    },
    media: {
      signUploadOk: mediaStats.signUploadOk,
      signUploadError: mediaStats.signUploadError,
      deleteOk: mediaStats.deleteOk,
      deleteError: mediaStats.deleteError,
      statusChecks: mediaStats.statusChecks,
      byType: { ...mediaStats.byType },
      recentErrors: recentErrors.filter((e) => e.source === "cloudinary").slice(0, 20)
    },
    routes,
    timeline,
    recentApiFailures,
    recentErrors
  };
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
app.use("/api", apiTelemetryMiddleware);
var MAX_VIDEO_BYTES = 45 * 1024 * 1024;
var MAX_AUDIO_BYTES = 15 * 1024 * 1024;
var VIDEO_EXT_MIME_MAP = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  ogg: "video/ogg",
  ogv: "video/ogg",
  "3gp": "video/3gpp"
};
var ALLOWED_VIDEO_MIMES = [
  "video/webm",
  "video/mp4",
  "video/quicktime",
  "video/x-matroska",
  "video/ogg",
  "video/3gpp"
];
function resolveVideoMime(rawMime, fileName) {
  const cleaned = (rawMime || "").split(";")[0].trim().toLowerCase();
  if (ALLOWED_VIDEO_MIMES.some((m) => cleaned.startsWith(m))) {
    return cleaned;
  }
  const ext = (fileName || "").split(".").pop()?.toLowerCase() || "";
  return VIDEO_EXT_MIME_MAP[ext] || "";
}
var uploadVideo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_VIDEO_BYTES },
  fileFilter: (_req, file, cb) => {
    const resolved = resolveVideoMime(file.mimetype, file.originalname);
    if (resolved) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported video format (${file.mimetype || "unknown"}). Please use MP4, WebM, MOV, MKV, or OGG.`));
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
var MAX_CHAT_ATTACHMENT_BYTES = 35 * 1024 * 1024;
var CHAT_EXT_MIME_MAP = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  ogg: "video/ogg",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json"
};
function resolveChatAttachmentMime(rawMime, fileName) {
  const cleaned = (rawMime || "").split(";")[0].trim().toLowerCase();
  if (cleaned.startsWith("image/") || cleaned.startsWith("video/") || cleaned === "application/pdf" || cleaned === "text/plain" || cleaned === "text/markdown" || cleaned === "text/csv" || cleaned === "application/json") {
    return cleaned;
  }
  const ext = (fileName || "").split(".").pop()?.toLowerCase() || "";
  return CHAT_EXT_MIME_MAP[ext] || "";
}
var uploadChatAttachment = multer({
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
    cloudinaryConfigured: isCloudinaryConfigured(),
    firebaseProjectId: getConfiguredProjectId(),
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});
app.get("/api/media/status", requireAuth, (_req, res) => {
  recordMediaEvent({ action: "status_check", ok: true });
  res.json(getCloudinaryStatus());
});
var signUploadSchema = z2.object({
  mediaId: z2.string().regex(/^[a-zA-Z0-9_-]{1,128}$/, "Invalid media identifier."),
  mediaType: z2.enum(["photo", "video", "audio", "vault"])
});
app.post(
  "/api/media/sign-upload",
  requireAuth,
  rateLimit(40),
  (req, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: "Please verify your email address before uploading media." });
      return;
    }
    const status = getCloudinaryStatus();
    if (!status.configured) {
      const details = [
        ...status.missingKeys.length > 0 ? [`Add ${status.missingKeys.join(", ")} in your environment secrets.`] : [],
        ...status.warnings || []
      ].join(" ");
      res.status(503).json({
        error: `Cloudinary configuration error: ${details || "Verify your server environment secrets."}`,
        missingKeys: status.missingKeys,
        warnings: status.warnings || []
      });
      return;
    }
    const parsed = signUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid upload request." });
      return;
    }
    try {
      const signed = createSignedUploadPayload({
        uid: req.user.uid,
        mediaId: parsed.data.mediaId,
        mediaType: parsed.data.mediaType
      });
      recordMediaEvent({ action: "sign_upload", mediaType: parsed.data.mediaType, ok: true });
      res.json(signed);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not sign upload.";
      recordMediaEvent({ action: "sign_upload", mediaType: parsed.data.mediaType, ok: false, errorMessage: message });
      res.status(400).json({ error: message });
    }
  }
);
var deleteMediaSchema = z2.object({
  publicId: z2.string().min(1).max(300),
  resourceType: z2.enum(["image", "video", "raw"]).default("image")
});
app.post(
  "/api/media/delete",
  requireAuth,
  rateLimit(40),
  async (req, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: "Please verify your email address before deleting media." });
      return;
    }
    const status = getCloudinaryStatus();
    if (!status.configured) {
      const details = [
        ...status.missingKeys.length > 0 ? [`Missing: ${status.missingKeys.join(", ")}.`] : [],
        ...status.warnings || []
      ].join(" ");
      res.status(503).json({
        error: `Cloudinary configuration error: ${details || "Verify your server environment secrets."}`
      });
      return;
    }
    const parsed = deleteMediaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid delete request." });
      return;
    }
    const requiredPrefix = getUserPublicIdPrefix(req.user.uid);
    if (!parsed.data.publicId.startsWith(requiredPrefix) || parsed.data.publicId.includes("..")) {
      res.status(403).json({
        error: "Forbidden: You can only delete media owned by your account."
      });
      return;
    }
    try {
      const result = await destroyCloudinaryAsset({
        uid: req.user.uid,
        publicId: parsed.data.publicId,
        resourceType: parsed.data.resourceType
      });
      recordMediaEvent({ action: "delete", ok: true });
      res.json({ ok: true, result: result.result });
    } catch (err) {
      const statusCode = err.statusCode || 500;
      const message = err instanceof Error ? err.message : "Could not delete media from Cloudinary.";
      recordMediaEvent({ action: "delete", ok: false, errorMessage: message });
      res.status(statusCode).json({ error: message });
    }
  }
);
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
var chatRequestSchema = z2.object({
  messages: z2.array(
    z2.object({
      role: z2.enum(["user", "assistant"]),
      content: z2.string().min(1).max(16e3)
    })
  ).min(1).max(60),
  context: z2.object({
    displayName: z2.string().max(120).optional(),
    personality: z2.string().max(40).optional(),
    writingStyle: z2.string().max(40).optional(),
    responseLength: z2.enum(["balanced", "short", "detailed", "structured"]).optional(),
    customInstructions: z2.string().max(1e3).optional(),
    language: z2.string().max(40).optional(),
    appName: z2.string().max(60).optional(),
    memories: z2.array(
      z2.object({
        category: z2.string().max(40),
        content: z2.string().max(600)
      })
    ).max(40).optional(),
    recentJournals: z2.array(
      z2.object({
        date: z2.string().max(20),
        title: z2.string().max(160),
        mood: z2.string().max(30).optional(),
        summary: z2.string().max(500).optional()
      })
    ).max(12).optional(),
    recentMoods: z2.array(
      z2.object({
        date: z2.string().max(20),
        mood: z2.string().max(30),
        intensity: z2.number().min(1).max(10)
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
  const aiStartMs = Date.now();
  const inputChars = messages.reduce((sum, m) => sum + m.content.length, 0) + systemInstruction.length;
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
    recordAiCall({
      endpoint: "/api/ai/chat",
      model: "gemini-helium",
      latencyMs: Date.now() - aiStartMs,
      ok: true,
      inputChars,
      outputChars: fullText.length
    });
    if (!closed) {
      sendEvent({ type: "done", text: fullText });
      res.end();
    }
  } catch (err) {
    const info = normalizeGeminiError(err);
    recordAiCall({
      endpoint: "/api/ai/chat",
      model: "gemini-helium",
      latencyMs: Date.now() - aiStartMs,
      ok: false,
      errorCode: info.code,
      errorMessage: info.message,
      inputChars
    });
    console.error("Chat stream error:", info.code, info.message);
    sendEvent({ type: "error", error: info.message, code: info.code });
    if (!res.writableEnded) res.end();
  }
});
app.post(
  "/api/ai/chat-with-attachment",
  requireAuth,
  rateLimit(15),
  (req, res, next) => {
    uploadChatAttachment.single("file")(req, res, (err) => {
      if (err) {
        const message = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE" ? "Attachment is too large for chat analysis. Please keep files under 35 MB." : err instanceof Error ? err.message : "Attachment upload failed.";
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    if (!isGeminiConfigured()) {
      res.status(503).json({
        error: "GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to chat with your companion."
      });
      return;
    }
    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(400).json({ error: "No attachment file was received." });
      return;
    }
    let rawMessages = [];
    let rawContext = void 0;
    try {
      rawMessages = JSON.parse(String(req.body?.messages || "[]"));
      if (req.body?.context) {
        rawContext = JSON.parse(String(req.body.context));
      }
    } catch {
      res.status(400).json({ error: "Invalid chat history or context JSON." });
      return;
    }
    const parsed = chatRequestSchema.safeParse({
      messages: rawMessages,
      context: rawContext
    });
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid chat request payload." });
      return;
    }
    const { messages, context } = parsed.data;
    const systemInstruction = buildCompanionSystemInstruction(context || {});
    const resolvedMime = resolveChatAttachmentMime(file.mimetype, file.originalname);
    const safeFileName = (file.originalname || "attachment").replace(/[^\w.\- ]/g, "_").slice(0, 120);
    const priorMessages = messages.slice(0, -1);
    const lastMessage = messages[messages.length - 1];
    const attachmentParts = [];
    if (resolvedMime.startsWith("image/")) {
      attachmentParts.push({
        type: "image",
        mime_type: resolvedMime,
        data: file.buffer.toString("base64")
      });
    } else if (resolvedMime.startsWith("video/")) {
      attachmentParts.push({
        type: "video",
        mime_type: resolvedMime,
        data: file.buffer.toString("base64")
      });
    } else if (resolvedMime === "application/pdf") {
      attachmentParts.push({
        type: "document",
        mime_type: "application/pdf",
        data: file.buffer.toString("base64")
      });
    } else {
      const textContent = file.buffer.toString("utf8").slice(0, 4e4);
      attachmentParts.push({
        type: "text",
        text: `Attached document "${safeFileName}" (${resolvedMime}):

${textContent}`
      });
    }
    const userPrompt = lastMessage?.content || `Please thoughtfully examine and respond to the attached file (${safeFileName}).`;
    attachmentParts.push({ type: "text", text: userPrompt });
    const inputSteps = [
      ...priorMessages.map(
        (m) => m.role === "user" ? { type: "user_input", content: [{ type: "text", text: m.content }] } : { type: "model_output", content: [{ type: "text", text: m.content }] }
      ),
      {
        type: "user_input",
        content: attachmentParts
      }
    ];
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
    const aiStartMs = Date.now();
    const inputChars = messages.reduce((sum, m) => sum + m.content.length, 0) + systemInstruction.length;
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
      recordAiCall({
        endpoint: "/api/ai/chat-with-attachment",
        model: "gemini-helium",
        latencyMs: Date.now() - aiStartMs,
        ok: true,
        inputChars,
        outputChars: fullText.length
      });
      if (!closed) {
        sendEvent({ type: "done", text: fullText });
        res.end();
      }
    } catch (err) {
      const info = normalizeGeminiError(err);
      recordAiCall({
        endpoint: "/api/ai/chat-with-attachment",
        model: "gemini-helium",
        latencyMs: Date.now() - aiStartMs,
        ok: false,
        errorCode: info.code,
        errorMessage: info.message,
        inputChars
      });
      console.error("Chat attachment stream error:", info.code, info.message);
      sendEvent({ type: "error", error: info.message, code: info.code });
      if (!res.writableEnded) res.end();
    }
  }
);
app.post("/api/ai/generate-journal", requireAuth, rateLimit(15), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z2.object({
    messages: z2.array(z2.object({ role: z2.enum(["user", "assistant"]), content: z2.string().min(1).max(16e3) })).min(1).max(60),
    writingStyle: z2.string().max(40).optional(),
    date: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    language: z2.string().max(40).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid conversation data for journal generation." });
    return;
  }
  const transcript = parsed.data.messages.map((m) => `${m.role === "user" ? "User" : "Companion"}: ${m.content}`).join("\n\n");
  const aiStartMs = Date.now();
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
    recordAiCall({
      endpoint: "/api/ai/generate-journal",
      model: "gemini-helium",
      latencyMs: Date.now() - aiStartMs,
      ok: true,
      inputChars: transcript.length + 320,
      outputChars: (interaction.output_text || "").length
    });
    const result = extractJsonFromText(interaction.output_text);
    res.json({
      ...result,
      tags: (result.tags || []).slice(0, 8),
      date: parsed.data.date || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
    });
  } catch (err) {
    const info = normalizeGeminiError(err);
    recordAiCall({
      endpoint: "/api/ai/generate-journal",
      model: "gemini-helium",
      latencyMs: Date.now() - aiStartMs,
      ok: false,
      errorCode: info.code,
      errorMessage: info.message,
      inputChars: transcript.length + 320
    });
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/extract-memories", requireAuth, rateLimit(15), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z2.object({
    messages: z2.array(z2.object({ role: z2.enum(["user", "assistant"]), content: z2.string().min(1).max(12e3) })).min(1).max(40),
    existingMemories: z2.array(z2.string().max(400)).max(60).optional()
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
  const schema = z2.object({ text: z2.string().min(5).max(16e3) });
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
  const schema = z2.object({
    recentMoods: z2.array(z2.string().max(40)).max(10).optional(),
    recentTopics: z2.array(z2.string().max(120)).max(10).optional(),
    timeOfDay: z2.string().max(30).optional()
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
      const cleanMime = resolveVideoMime(file.mimetype, file.originalname);
      if (!cleanMime) {
        res.status(400).json({ error: `Unsupported video format (${file.mimetype || "unknown"}). Please use MP4, WebM, MOV, MKV, or OGG.` });
        return;
      }
      const head = file.buffer.subarray(0, 128).toString("utf8").trimStart().toLowerCase();
      if (head.startsWith("<!doctype") || head.startsWith("<html") || head.startsWith('{"error"')) {
        res.status(400).json({ error: "The uploaded file appears to be a text error page rather than a valid video. Please re-record or pick the video file again." });
        return;
      }
      const base64Video = file.buffer.toString("base64");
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
    const aiStartMs = Date.now();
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
      const transcript = (interaction.output_text || "").trim();
      recordAiCall({
        endpoint: "/api/ai/transcribe",
        model: "gemini-3.5-transcribe",
        latencyMs: Date.now() - aiStartMs,
        ok: true,
        inputChars: Math.round(file.buffer.length / 8),
        outputChars: transcript.length
      });
      res.json({ transcript });
    } catch (err) {
      const info = normalizeGeminiError(err);
      recordAiCall({
        endpoint: "/api/ai/transcribe",
        model: "gemini-3.5-transcribe",
        latencyMs: Date.now() - aiStartMs,
        ok: false,
        errorCode: info.code,
        errorMessage: info.message
      });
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
  const schema = z2.object({
    text: z2.string().min(1).max(3500),
    voice: z2.enum(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please provide text to speak (up to 3,500 characters)." });
    return;
  }
  const aiStartMs = Date.now();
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
      recordAiCall({
        endpoint: "/api/ai/tts",
        model: "gemini-3.8-flash-lite-tts",
        latencyMs: Date.now() - aiStartMs,
        ok: false,
        errorCode: "EMPTY_AUDIO",
        errorMessage: "No audio returned by speech service.",
        inputChars: parsed.data.text.length
      });
      res.status(502).json({ error: "No audio was returned by the speech service." });
      return;
    }
    recordAiCall({
      endpoint: "/api/ai/tts",
      model: "gemini-3.8-flash-lite-tts",
      latencyMs: Date.now() - aiStartMs,
      ok: true,
      inputChars: parsed.data.text.length,
      outputChars: Math.round(audioData.length / 8)
    });
    res.json({
      audioBase64: audioData,
      mimeType: interaction.output_audio?.mime_type || "audio/wav"
    });
  } catch (err) {
    const info = normalizeGeminiError(err);
    recordAiCall({
      endpoint: "/api/ai/tts",
      model: "gemini-3.8-flash-lite-tts",
      latencyMs: Date.now() - aiStartMs,
      ok: false,
      errorCode: info.code,
      errorMessage: info.message,
      inputChars: parsed.data.text.length
    });
    console.error("TTS error:", info.code, info.message);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/weekly-insights", requireAuth, rateLimit(10), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z2.object({
    periodLabel: z2.string().max(60),
    journals: z2.array(
      z2.object({
        date: z2.string(),
        title: z2.string(),
        mood: z2.string().optional(),
        tags: z2.array(z2.string()).optional(),
        excerpt: z2.string().max(800)
      })
    ),
    moods: z2.array(
      z2.object({
        date: z2.string(),
        mood: z2.string(),
        intensity: z2.number()
      })
    ),
    goals: z2.array(z2.object({ title: z2.string(), status: z2.string(), progress: z2.number() })).optional()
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
  const schema = z2.object({
    monthLabel: z2.string().max(60),
    journals: z2.array(
      z2.object({
        date: z2.string(),
        title: z2.string(),
        mood: z2.string().optional(),
        excerpt: z2.string().max(800)
      })
    ),
    moods: z2.array(z2.object({ date: z2.string(), mood: z2.string(), intensity: z2.number() })),
    events: z2.array(z2.object({ date: z2.string(), title: z2.string(), description: z2.string().optional() })).optional(),
    mediaTitles: z2.array(z2.string().max(160)).max(30).optional()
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
var memoryReelSchema = z2.object({
  monthLabel: z2.string().min(1).max(60),
  items: z2.array(
    z2.object({
      id: z2.string().min(1).max(128),
      title: z2.string().max(180),
      date: z2.string().max(20),
      description: z2.string().max(500).optional(),
      url: z2.string().max(2e3).optional()
    })
  ).min(1).max(24),
  journals: z2.array(
    z2.object({
      date: z2.string().max(20),
      title: z2.string().max(180),
      mood: z2.string().max(40).optional(),
      excerpt: z2.string().max(400)
    })
  ).max(25).optional(),
  moods: z2.array(
    z2.object({
      date: z2.string().max(20),
      mood: z2.string().max(40),
      intensity: z2.number().min(1).max(10)
    })
  ).max(40).optional()
});
function isSafeCloudinaryImageUrl(rawUrl) {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname !== "res.cloudinary.com") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
app.post("/api/ai/memory-reel", requireAuth, rateLimit(10), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const parsed = memoryReelSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Select at least one photo to create a memory video." });
    return;
  }
  try {
    const { monthLabel, items, journals = [], moods = [] } = parsed.data;
    const contentParts = [];
    let attachedVisionCount = 0;
    for (const item of items) {
      if (attachedVisionCount >= 6) break;
      const safeUrl = isSafeCloudinaryImageUrl(item.url);
      if (!safeUrl) continue;
      const thumbUrl = safeUrl.includes("/upload/") && !safeUrl.includes("/upload/w_") ? safeUrl.replace("/upload/", "/upload/w_512,c_limit,q_70,f_jpg/") : safeUrl;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5e3);
        const imgRes = await fetch(thumbUrl, { signal: controller.signal });
        clearTimeout(timer);
        if (!imgRes.ok) continue;
        const mime = (imgRes.headers.get("content-type") || "image/jpeg").split(";")[0].trim().toLowerCase();
        if (!mime.startsWith("image/")) continue;
        const arrBuf = await imgRes.arrayBuffer();
        if (arrBuf.byteLength === 0 || arrBuf.byteLength > 2.5 * 1024 * 1024) continue;
        contentParts.push({
          type: "text",
          text: `Photo id="${item.id}" | title="${item.title}" | date="${item.date}"`
        });
        contentParts.push({
          type: "image",
          mime_type: mime,
          data: Buffer.from(arrBuf).toString("base64")
        });
        attachedVisionCount += 1;
      } catch {
      }
    }
    contentParts.push({
      type: "text",
      text: `You are a thoughtful film editor crafting a short, nostalgic monthly memory highlight video for "${monthLabel}".
Using ONLY the uploaded photos, dates, titles, journals, and moods provided (NEVER invent people, places, or events not supported by them), design an emotionally resonant slideshow film reel.

All uploaded photos to include in the reel (preserve every id exactly once):
${JSON.stringify(items.map((it) => ({ id: it.id, title: it.title, date: it.date, description: it.description || "" })), null, 2)}

Journal entries from this period:
${JSON.stringify(journals, null, 2)}

Mood logs from this period:
${JSON.stringify(moods, null, 2)}

Return structured JSON with:
- title: poetic, grounded short film title (3-6 words)
- subtitle: warm 1-line subtitle (e.g., "${monthLabel} \xB7 Moments kept")
- theme: one of "warm-film", "botanical", "golden-hour", "midnight"
- musicVibe: one of "calm-piano", "warm-ambient", "lofi-breeze"
- narrationScript: gentle 2-4 sentence voiceover script for the whole reel (max 450 chars)
- slides: array with one entry per photo id in a pleasing storytelling order. Each slide has:
  - mediaId (must exactly match one of the input ids)
  - caption (short evocative caption, 4-14 words, no quotes)
  - dateLabel (readable short date like "Dec 23")
  - motion: one of "zoom-in", "zoom-out", "pan-left", "pan-right"
  - filter: one of "natural", "warm", "soft-film", "golden"`
    });
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: contentParts,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              subtitle: { type: "string" },
              theme: { type: "string", enum: ["warm-film", "botanical", "golden-hour", "midnight"] },
              musicVibe: { type: "string", enum: ["calm-piano", "warm-ambient", "lofi-breeze"] },
              narrationScript: { type: "string" },
              slides: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    mediaId: { type: "string" },
                    caption: { type: "string" },
                    dateLabel: { type: "string" },
                    motion: { type: "string", enum: ["zoom-in", "zoom-out", "pan-left", "pan-right"] },
                    filter: { type: "string", enum: ["natural", "warm", "soft-film", "golden"] }
                  },
                  required: ["mediaId", "caption", "dateLabel", "motion", "filter"]
                }
              }
            },
            required: ["title", "subtitle", "theme", "musicVibe", "narrationScript", "slides"]
          }
        }
      })
    );
    const reel = extractJsonFromText(interaction.output_text);
    res.json(reel);
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/generate-title", requireAuth, rateLimit(30), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z2.object({
    messages: z2.array(z2.object({ role: z2.enum(["user", "assistant"]), content: z2.string().min(1).max(4e3) })).min(1).max(12)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid conversation data for title generation." });
    return;
  }
  const snippet = parsed.data.messages.slice(0, 6).map((m) => `${m.role === "user" ? "User" : "Companion"}: ${m.content.slice(0, 400)}`).join("\n");
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: `Write a concise, warm, meaningful 3 to 6 word title summarizing the main topic of this journal chat. Return ONLY the title text, no quotes, no trailing period.

${snippet}`,
        store: false,
        generation_config: { thinking_level: "minimal" }
      })
    );
    const title = (interaction.output_text || "").replace(/^["'`]+|["'`]+$/g, "").replace(/\.+$/, "").trim().slice(0, 80);
    res.json({ title: title || "Daily reflection" });
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post(
  "/api/ai/update-journal-from-chat",
  requireAuth,
  rateLimit(15),
  async (req, res) => {
    if (!isGeminiConfigured()) {
      res.status(503).json(normalizeGeminiError("missing"));
      return;
    }
    const schema = z2.object({
      existingJournal: z2.object({
        title: z2.string().max(180),
        content: z2.string().max(4e4),
        summary: z2.string().max(800).optional(),
        mood: z2.string().max(30),
        moodIntensity: z2.number().min(1).max(10).optional(),
        tags: z2.array(z2.string().max(40)).max(12).optional()
      }),
      messages: z2.array(z2.object({ role: z2.enum(["user", "assistant"]), content: z2.string().min(1).max(16e3) })).min(1).max(80),
      writingStyle: z2.string().max(40).optional(),
      language: z2.string().max(40).optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid journal update payload." });
      return;
    }
    const { existingJournal, messages, writingStyle, language } = parsed.data;
    const transcript = messages.map((m) => `${m.role === "user" ? "User" : "Companion"}: ${m.content}`).join("\n\n");
    try {
      const interaction = await withRetry(
        () => ai.interactions.create({
          model: "gemini-helium",
          input: `Update the EXISTING first-person journal entry below by thoughtfully weaving in new facts, feelings, clarifications, or edits requested in the continued conversation.
STRICT RULES:
1. Preserve ALL meaningful existing details and paragraphs unless the user explicitly asked to revise or remove them.
2. Never invent events, people, or facts not present in the existing entry or the conversation.
3. Keep the voice consistent with style "${writingStyle || "Conversational"}" in "${language || "English"}".
4. Provide a concise changeSummary describing what was added or refined.

EXISTING JOURNAL:
Title: ${existingJournal.title}
Mood: ${existingJournal.mood} (${existingJournal.moodIntensity || 5}/10)
Tags: ${(existingJournal.tags || []).join(", ")}
Content:
${existingJournal.content}

FULL CONVERSATION:
${transcript}`,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                title: { type: "string" },
                content: { type: "string" },
                summary: { type: "string" },
                mood: { type: "string", enum: [...MOOD_OPTIONS] },
                moodIntensity: { type: "integer", minimum: 1, maximum: 10 },
                tags: { type: "array", items: { type: "string" } },
                changeSummary: { type: "string", description: "1 short sentence explaining what changed." }
              },
              required: ["title", "content", "summary", "mood", "moodIntensity", "tags", "changeSummary"]
            }
          }
        })
      );
      const updated = extractJsonFromText(interaction.output_text);
      res.json({
        ...updated,
        tags: (updated.tags || []).slice(0, 10)
      });
    } catch (err) {
      const info = normalizeGeminiError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  }
);
app.post("/api/ai/suggest-memories", requireAuth, rateLimit(12), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z2.object({
    journals: z2.array(
      z2.object({
        id: z2.string().max(128),
        date: z2.string().max(20),
        title: z2.string().max(180),
        mood: z2.string().max(30).optional(),
        excerpt: z2.string().max(600)
      })
    ).max(30),
    conversations: z2.array(
      z2.object({
        id: z2.string().max(128),
        date: z2.string().max(20).optional(),
        title: z2.string().max(160),
        preview: z2.string().max(300)
      })
    ).max(25).optional(),
    mediaTitles: z2.array(z2.object({ id: z2.string().max(128), date: z2.string().max(20), title: z2.string().max(180), type: z2.string().max(20) })).max(25).optional(),
    existingMemories: z2.array(z2.string().max(400)).max(80).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid memory suggestion payload." });
    return;
  }
  const { journals, conversations = [], mediaTitles = [], existingMemories = [] } = parsed.data;
  if (journals.length === 0 && conversations.length === 0 && mediaTitles.length === 0) {
    res.json({ suggestions: [], connections: [] });
    return;
  }
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: `You are Solis's thoughtful memory curator. Review the user's real records below and:
1. Suggest up to 6 genuinely meaningful, durable memories worth keeping (achievements, career milestones, trips, goals, relationships, breakthroughs, celebrations, meaningful days).
2. Identify up to 3 meaningful connections linking related experiences across DIFFERENT dates.

STRICT RULES:
- Never fabricate any event, person, or date. Only cite items explicitly below.
- Do NOT duplicate any already saved memory listed below.
- Return empty arrays if nothing stands out.

ALREADY SAVED MEMORIES (DO NOT DUPLICATE):
${existingMemories.map((m) => `- ${m}`).join("\n") || "None"}

JOURNALS:
${JSON.stringify(journals, null, 2)}

CHATS:
${JSON.stringify(conversations, null, 2)}

MEDIA:
${JSON.stringify(mediaTitles, null, 2)}`,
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
                    content: { type: "string" },
                    date: { type: "string" },
                    sourceType: { type: "string", enum: ["chat", "journal", "video", "photo", "ai"] },
                    sourceId: { type: "string" }
                  },
                  required: ["category", "content", "date", "sourceType"]
                }
              },
              connections: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    description: { type: "string" },
                    dates: { type: "array", items: { type: "string" } }
                  },
                  required: ["title", "description", "dates"]
                }
              }
            },
            required: ["suggestions", "connections"]
          }
        }
      })
    );
    const data = extractJsonFromText(interaction.output_text, { suggestions: [], connections: [] });
    res.json({
      suggestions: (data.suggestions || []).slice(0, 6),
      connections: (data.connections || []).slice(0, 3)
    });
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/generate-recap", requireAuth, rateLimit(12), async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(503).json(normalizeGeminiError("missing"));
    return;
  }
  const schema = z2.object({
    periodType: z2.enum(["daily", "weekly", "monthly", "yearly"]),
    periodLabel: z2.string().min(1).max(80),
    journals: z2.array(
      z2.object({
        date: z2.string(),
        title: z2.string(),
        mood: z2.string().optional(),
        excerpt: z2.string().max(800)
      })
    ),
    moods: z2.array(z2.object({ date: z2.string(), mood: z2.string(), intensity: z2.number() })),
    events: z2.array(z2.object({ date: z2.string(), title: z2.string(), description: z2.string().optional() })).optional(),
    mediaTitles: z2.array(z2.string().max(160)).max(40).optional(),
    chatSummaries: z2.array(z2.object({ title: z2.string().max(160), preview: z2.string().max(300) })).max(20).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid recap payload." });
    return;
  }
  const { periodType, periodLabel, journals, moods, events = [], mediaTitles = [], chatSummaries = [] } = parsed.data;
  if (journals.length === 0 && moods.length === 0 && events.length === 0 && mediaTitles.length === 0 && chatSummaries.length === 0) {
    res.status(400).json({
      error: `No entries, chats, moods, events, or media were found for ${periodLabel} yet.`
    });
    return;
  }
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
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
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              story: { type: "string", description: "Warm narrative recap tailored to the period length." },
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
app.post("/api/ai/sanitize-journal-public", requireAuth, async (req, res) => {
  const schema = z2.object({
    title: z2.string().min(1).max(180),
    content: z2.string().min(1).max(2e4),
    mood: z2.string().max(40).optional(),
    preserveVoice: z2.boolean().optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please provide a journal title and content to prepare for sharing." });
    return;
  }
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: `Help the user create a safe, shareable PUBLIC version of their private journal entry.
PRIVACY RULES (CRITICAL):
- Remove or generalize any private identifiers: phone numbers, email addresses, street addresses, account numbers, medical IDs, passwords, license plates, or workplace secrets.
- Replace specific real full names of third parties with general roles (e.g., "a close friend", "my colleague", "a family member") unless clearly a public figure.
- Preserve the user's authentic emotional meaning, warmth, and first-person voice without inventing new facts or events.
- Do not sound sanitized or robotic\u2014make it read naturally like a thoughtful personal essay.
- List concisely in "redactions" what types of private details were removed or generalized (empty array if none found).

Original Title: ${parsed.data.title}
Mood: ${parsed.data.mood || "unspecified"}
Original Entry:
${parsed.data.content}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              content: { type: "string" },
              summary: { type: "string" },
              category: { type: "string" },
              tags: { type: "array", items: { type: "string" } },
              redactions: { type: "array", items: { type: "string" } }
            },
            required: ["title", "content", "summary", "category", "tags", "redactions"]
          }
        }
      })
    );
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/community-meta", requireAuth, async (req, res) => {
  const schema = z2.object({
    title: z2.string().max(180).optional(),
    content: z2.string().min(1).max(12e3),
    target: z2.enum(["journal", "story", "group_post"]).default("journal")
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide content to generate suggestions." });
    return;
  }
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: `Generate warm, authentic community publishing metadata for this ${parsed.data.target}.
Allowed categories: Reflection, Mindfulness, Gratitude, Growth, Creativity, Relationships, Wellness, Travel & Moments, Daily Life.
Do not invent facts beyond what is written. Keep caption concise (1-2 sentences) and tags lowercase without # symbols (max 5).

Title: ${parsed.data.title || "(none)"}
Content:
${parsed.data.content}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              caption: { type: "string" },
              summary: { type: "string" },
              category: { type: "string" },
              tags: { type: "array", items: { type: "string" } }
            },
            required: ["caption", "summary", "category", "tags"]
          }
        }
      })
    );
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/community-discover", requireAuth, async (req, res) => {
  const schema = z2.object({
    interests: z2.array(z2.string().max(60)).max(20),
    availableGroups: z2.array(z2.object({ id: z2.string(), name: z2.string(), description: z2.string().max(300), category: z2.string() })).max(40).optional(),
    availableCategories: z2.array(z2.string()).max(20).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || parsed.data.interests.length === 0) {
    res.status(400).json({ error: "Share at least one interest so Solis can suggest communities." });
    return;
  }
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: `Based ONLY on the interests the user explicitly chose to share below, recommend matching communities from the provided list, suggest relevant journal discovery topics/categories, and suggest 3 gentle writing prompts for public journaling.
NEVER invent fake group IDs. Only include group IDs that appear verbatim in availableGroups.

Shared interests: ${parsed.data.interests.join(", ")}
Available groups: ${JSON.stringify(parsed.data.availableGroups || [])}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              recommendedGroupIds: { type: "array", items: { type: "string" } },
              suggestedCategories: { type: "array", items: { type: "string" } },
              discoveryKeywords: { type: "array", items: { type: "string" } },
              journalIdeas: { type: "array", items: { type: "string" } },
              reason: { type: "string" }
            },
            required: ["recommendedGroupIds", "suggestedCategories", "discoveryKeywords", "journalIdeas", "reason"]
          }
        }
      })
    );
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/summarize-discussion", requireAuth, async (req, res) => {
  const schema = z2.object({
    postTitle: z2.string().max(180).optional(),
    postContent: z2.string().min(1).max(6e3),
    comments: z2.array(z2.object({ authorName: z2.string().max(80), content: z2.string().max(2e3) })).max(60)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide a discussion post and comments to summarize." });
    return;
  }
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: `Summarize this community discussion concisely and warmly. Only reference points actually made in the post and comments.

Post: ${parsed.data.postTitle ? `${parsed.data.postTitle}
` : ""}${parsed.data.postContent}

Comments:
${parsed.data.comments.map((c) => `- ${c.authorName}: ${c.content}`).join("\n") || "(No comments yet.)"}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              summary: { type: "string" },
              keyThemes: { type: "array", items: { type: "string" } },
              openQuestions: { type: "array", items: { type: "string" } }
            },
            required: ["summary", "keyThemes", "openQuestions"]
          }
        }
      })
    );
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/ai/community-highlights", requireAuth, async (req, res) => {
  const schema = z2.object({
    posts: z2.array(
      z2.object({
        title: z2.string().max(180),
        authorName: z2.string().max(80),
        category: z2.string().max(60),
        excerpt: z2.string().max(500),
        likeCount: z2.number().optional()
      })
    ).min(1).max(30)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "There are not enough public community posts to summarize yet." });
    return;
  }
  try {
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: `Write an uplifting, grounded weekly community digest highlighting ONLY the public journal posts listed below. Never invent posts, authors, or statistics.

Public posts:
${JSON.stringify(parsed.data.posts, null, 2)}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              headline: { type: "string" },
              overview: { type: "string" },
              topThemes: { type: "array", items: { type: "string" } },
              notableMoments: { type: "array", items: { type: "string" } },
              communityPrompt: { type: "string" }
            },
            required: ["headline", "overview", "topThemes", "notableMoments", "communityPrompt"]
          }
        }
      })
    );
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
var buddySchema = z2.object({
  query: z2.string().min(1).max(1200),
  currentRoute: z2.string().max(40).default("dashboard"),
  routeRegistry: z2.string().max(6e3).default(""),
  displayName: z2.string().max(120).optional(),
  personality: z2.string().max(40).optional(),
  language: z2.string().max(40).optional(),
  todayDate: z2.string().max(16).optional(),
  history: z2.array(
    z2.object({
      role: z2.enum(["user", "assistant"]),
      content: z2.string().max(1500)
    })
  ).max(12).default([]),
  evidence: z2.array(
    z2.object({
      id: z2.string().max(180),
      kind: z2.string().max(32),
      title: z2.string().max(200),
      date: z2.string().max(40),
      timestampLabel: z2.string().max(80).optional(),
      excerpt: z2.string().max(500),
      conversationId: z2.string().max(128).optional(),
      journalId: z2.string().max(128).optional(),
      monthKey: z2.string().max(16).optional()
    })
  ).max(12).default([]),
  asksForEarliest: z2.boolean().optional(),
  vaultIncludedByUser: z2.boolean().optional()
});
app.post("/api/ai/buddy", requireAuth, rateLimit(30), async (req, res) => {
  if (!isGeminiConfigured()) {
    const info = normalizeGeminiError(new Error("MISSING_API_KEY"));
    res.status(info.status).json({ error: info.message, code: info.code });
    return;
  }
  const parsed = buddySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid AI Buddy request." });
    return;
  }
  const d = parsed.data;
  const historyText = d.history.length > 0 ? d.history.map((h) => `${h.role === "user" ? "User" : "Buddy"}: ${h.content}`).join("\n") : "No prior buddy messages.";
  const evidenceText = d.evidence.length > 0 ? d.evidence.map(
    (e, idx) => `[${idx + 1}] id=${e.id} | type=${e.kind} | title="${e.title}" | date=${e.date}${e.timestampLabel ? ` (${e.timestampLabel})` : ""}${e.conversationId ? ` | conversationId=${e.conversationId}` : ""}${e.journalId ? ` | journalId=${e.journalId}` : ""}${e.monthKey ? ` | monthKey=${e.monthKey}` : ""}
Excerpt: ${e.excerpt}`
  ).join("\n\n") : "NO MATCHING STORED RECORDS FOUND.";
  const prompt = `You are Solis AI Buddy, a cute, warm, trustworthy personal robot living inside Solis.
Today's date: ${d.todayDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.
User name: ${d.displayName || "Friend"}.
Preferred tone: ${d.personality || "Supportive"}. Language: ${d.language || "English"}.
Current page route: ${d.currentRoute}.
Vault searched: ${d.vaultIncludedByUser ? "Only explicitly user-authorized unlocked items included above." : "NO \u2014 Private Vault is isolated and was NOT searched."}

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
    const interaction = await withRetry(
      () => ai.interactions.create({
        model: "gemini-helium",
        input: prompt,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              confidence: {
                type: "string",
                enum: ["verified", "partial", "not_found", "guidance"]
              },
              verifiedAnswer: { type: "string" },
              aiReflection: { type: "string" },
              speechReply: { type: "string" },
              citedRecordIds: { type: "array", items: { type: "string" } },
              followUpSuggestions: { type: "array", items: { type: "string" } },
              proposedActions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    type: {
                      type: "string",
                      enum: [
                        "navigate",
                        "open_conversation",
                        "open_journal",
                        "open_voice",
                        "open_date",
                        "open_theme_studio",
                        "create_journal_draft",
                        "create_reminder",
                        "save_memory"
                      ]
                    },
                    label: { type: "string" },
                    description: { type: "string" },
                    requiresConfirmation: { type: "boolean" },
                    route: { type: "string" },
                    conversationId: { type: "string" },
                    journalId: { type: "string" },
                    date: { type: "string" },
                    time: { type: "string" },
                    monthKey: { type: "string" },
                    title: { type: "string" },
                    content: { type: "string" },
                    mood: { type: "string" },
                    category: { type: "string" },
                    prompt: { type: "string" }
                  },
                  required: ["type", "label", "description", "requiresConfirmation"]
                }
              }
            },
            required: ["confidence", "verifiedAnswer", "speechReply", "citedRecordIds", "proposedActions"]
          }
        }
      })
    );
    recordAiCall({
      endpoint: "/api/ai/buddy",
      model: "gemini-helium",
      latencyMs: Date.now() - aiStartMs,
      ok: true,
      inputChars: prompt.length,
      outputChars: (interaction.output_text || "").length
    });
    res.json(extractJsonFromText(interaction.output_text));
  } catch (err) {
    const info = normalizeGeminiError(err);
    recordAiCall({
      endpoint: "/api/ai/buddy",
      model: "gemini-helium",
      latencyMs: Date.now() - aiStartMs,
      ok: false,
      errorCode: info.code,
      errorMessage: info.message,
      inputChars: prompt.length
    });
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.get("/api/voice/voices", requireAuth, async (_req, res) => {
  try {
    const info = await listSupportedLiveVoices();
    res.json(info);
  } catch (err) {
    const info = normalizeGeminiError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.get("/api/admin/me", requireAuth, (req, res) => {
  res.json(getAdminCheckResponse(req.user));
});
app.get("/api/admin/overview", requireAdmin, (_req, res) => {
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
      costIsEstimate: true
    },
    media: {
      signUploadOk: snap.media.signUploadOk,
      signUploadError: snap.media.signUploadError,
      deleteOk: snap.media.deleteOk,
      deleteError: snap.media.deleteError,
      byType: snap.media.byType
    },
    timeline: snap.timeline,
    privacyGuarantees: {
      privateJournalsHidden: true,
      privateConversationsHidden: true,
      privateVaultEncryptedAndHidden: true,
      sparkPlanMode: true
    }
  });
});
app.get("/api/admin/ai-metrics", requireAdmin, (_req, res) => {
  const snap = getTelemetrySnapshot();
  res.json({
    geminiConfigured: snap.services.geminiConfigured,
    startedAtIso: snap.startedAtIso,
    uptimeSeconds: snap.uptimeSeconds,
    ...snap.ai,
    timeline: snap.timeline,
    note: "Token counts and USD costs are approximate estimates derived from server-observed character lengths during the current server process lifetime (no prompts or private contents are logged)."
  });
});
app.get("/api/admin/media-metrics", requireAdmin, async (_req, res) => {
  const snap = getTelemetrySnapshot();
  const usage = await fetchCloudinaryUsage();
  res.json({
    cloudinaryConfigured: snap.services.cloudinaryConfigured,
    cloudinaryWarnings: snap.services.cloudinaryWarnings,
    startedAtIso: snap.startedAtIso,
    uptimeSeconds: snap.uptimeSeconds,
    events: snap.media,
    timeline: snap.timeline,
    usage
  });
});
app.get("/api/admin/system-health", requireAdmin, (_req, res) => {
  const snap = getTelemetrySnapshot();
  res.json({
    status: snap.http.status5xx > 10 ? "degraded" : "healthy",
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
    firestoreNote: "Server-side Admin SDK Firestore access is intentionally disabled on the free Spark plan. Live Firestore connectivity is verified directly by the authenticated admin client under strict isAdmin() security rules."
  });
});
var clientErrorSchema = z2.object({
  message: z2.string().min(1).max(240),
  code: z2.string().max(48).optional(),
  route: z2.string().max(120).optional()
});
app.post(
  "/api/admin/client-error",
  requireAuth,
  rateLimit(15),
  (req, res) => {
    const parsed = clientErrorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid error report." });
      return;
    }
    recordAppError({
      source: "client",
      code: parsed.data.code || "CLIENT_ERROR",
      message: parsed.data.message,
      route: parsed.data.route || "/"
    });
    res.json({ ok: true });
  }
);
app.use("/api", (err, req, res, _next) => {
  console.error("Unhandled API error:", err);
  const msg = err instanceof Error ? err.message : "Internal server error";
  recordAppError({
    source: "api",
    code: "UNHANDLED_EXCEPTION",
    message: msg,
    route: req.path || "/api",
    status: 500
  });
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
  const httpServer = http.createServer(app);
  attachLiveVoiceServer(httpServer);
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Solis server listening on http://localhost:${PORT} (${isProd ? "production" : "dev"})`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
