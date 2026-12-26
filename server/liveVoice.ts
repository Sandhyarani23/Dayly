import type http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { Modality, type LiveServerMessage } from '@google/genai';
import { z } from 'zod';
import { verifyFirebaseIdToken } from './auth.ts';
import {
  buildVoiceCompanionSystemInstruction,
  isGeminiConfigured,
  LIVE_VOICE_MODEL,
  liveAi,
  normalizeGeminiError,
  SUPPORTED_LIVE_VOICES,
  type LiveVoiceOption,
} from './gemini.ts';

const ALLOWED_VOICE_NAMES = new Set(SUPPORTED_LIVE_VOICES.map((v) => v.name));

const StartFrameSchema = z.object({
  type: z.literal('start'),
  token: z.string().min(10).max(8000),
  conversationId: z.string().max(128).optional(),
  voiceName: z.string().max(64).optional(),
  voiceSpeed: z.number().min(0.75).max(1.25).optional(),
  voiceTone: z.string().max(80).optional(),
  context: z
    .object({
      displayName: z.string().max(120).optional(),
      personality: z.string().max(60).optional(),
      writingStyle: z.string().max(60).optional(),
      language: z.string().max(40).optional(),
      customInstructions: z.string().max(1000).optional(),
      appName: z.string().max(40).optional(),
      memories: z
        .array(z.object({ category: z.string().max(40), content: z.string().max(600) }))
        .max(25)
        .optional(),
      recentJournals: z
        .array(
          z.object({
            date: z.string().max(20),
            title: z.string().max(200),
            mood: z.string().max(40).optional(),
            summary: z.string().max(600).optional(),
          })
        )
        .max(8)
        .optional(),
      recentMoods: z
        .array(
          z.object({
            date: z.string().max(20),
            mood: z.string().max(40),
            intensity: z.number(),
          })
        )
        .max(7)
        .optional(),
    })
    .optional(),
  recentMessages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(2000),
      })
    )
    .max(20)
    .optional(),
});

const ClientFrameSchema = z.discriminatedUnion('type', [
  StartFrameSchema,
  z.object({ type: z.literal('audio'), data: z.string().min(1).max(200_000) }),
  z.object({ type: z.literal('audio_end') }),
  z.object({ type: z.literal('text'), text: z.string().min(1).max(4000) }),
  z.object({ type: z.literal('pause') }),
  z.object({ type: z.literal('resume') }),
  z.object({ type: z.literal('ping') }),
  z.object({ type: z.literal('stop') }),
]);

interface ActiveSessionInfo {
  uid: string;
  count: number;
}

const activeSessionsByUid = new Map<string, number>();
const MAX_SESSIONS_PER_UID = 2;

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore send errors on closing socket
    }
  }
}

export async function listSupportedLiveVoices(): Promise<{
  model: string;
  configured: boolean;
  voices: LiveVoiceOption[];
}> {
  // Always return our curated core voices that are verified compatible with both
  // gemini-4-live and gemini-3.8-flash-lite-tts.
  return {
    model: LIVE_VOICE_MODEL,
    configured: isGeminiConfigured(),
    voices: SUPPORTED_LIVE_VOICES,
  };
}

export function attachLiveVoiceServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    try {
      const host = request.headers.host || 'localhost';
      const parsed = new URL(request.url || '/', `http://${host}`);
      if (parsed.pathname !== '/api/live') {
        // Leave all non-/api/live upgrades untouched (e.g. Vite middleware).
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let authenticatedUid: string | null = null;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let starting = false;
    let paused = false;
    let closed = false;
    let activeInfo: ActiveSessionInfo | null = null;

    const authTimeout = setTimeout(() => {
      if (!authenticatedUid && !closed) {
        sendJson(ws, {
          type: 'error',
          code: 'AUTH_TIMEOUT',
          message: 'Voice session authentication timed out. Please try again.',
        });
        ws.close(4401, 'Auth timeout');
      }
    }, 10_000);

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

    const cleanup = (reason = 'closed') => {
      if (closed) return;
      closed = true;
      clearTimeout(authTimeout);
      if (session) {
        try {
          session.close();
        } catch {
          // ignore close errors
        }
        session = null;
      }
      releaseSlot();
      sendJson(ws, { type: 'closed', reason });
    };

    const handleStart = async (frame: z.infer<typeof StartFrameSchema>) => {
      if (starting || session || closed) return;
      starting = true;

      if (!isGeminiConfigured()) {
        sendJson(ws, {
          type: 'error',
          code: 'MISSING_API_KEY',
          message:
            'GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to enable real-time voice conversations.',
        });
        ws.close(4503, 'Gemini not configured');
        return;
      }

      let verified;
      try {
        verified = await verifyFirebaseIdToken(frame.token);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Authentication failed.';
        sendJson(ws, {
          type: 'error',
          code: 'UNAUTHORIZED',
          message: msg.includes('not configured')
            ? msg
            : 'Your session has expired or is invalid. Please sign in again.',
        });
        ws.close(4401, 'Unauthorized');
        return;
      }

      if (!verified.emailVerified) {
        sendJson(ws, {
          type: 'error',
          code: 'EMAIL_UNVERIFIED',
          message: 'Please verify your email address before starting a live voice call.',
        });
        ws.close(4403, 'Email unverified');
        return;
      }

      const currentCount = activeSessionsByUid.get(verified.uid) || 0;
      if (currentCount >= MAX_SESSIONS_PER_UID) {
        sendJson(ws, {
          type: 'error',
          code: 'TOO_MANY_SESSIONS',
          message: 'You already have an active voice call open in another tab. Please end it first.',
        });
        ws.close(4429, 'Too many sessions');
        return;
      }

      clearTimeout(authTimeout);
      authenticatedUid = verified.uid;
      activeSessionsByUid.set(verified.uid, currentCount + 1);
      activeInfo = { uid: verified.uid, count: 1 };

      const requestedVoice = frame.voiceName && ALLOWED_VOICE_NAMES.has(frame.voiceName)
        ? frame.voiceName
        : 'Kore';

      const systemInstruction = buildVoiceCompanionSystemInstruction({
        ...(frame.context || {}),
        voiceSpeed: frame.voiceSpeed,
        voiceTone: frame.voiceTone,
        recentMessages: frame.recentMessages,
      });

      sendJson(ws, { type: 'status', state: 'connecting' });

      try {
        const liveSession = await liveAi.live.connect({
          model: LIVE_VOICE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: requestedVoice,
                },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
          },
          callbacks: {
            onopen: () => {
              if (!closed) {
                sendJson(ws, { type: 'status', state: 'connected' });
              }
            },
            onmessage: (message: LiveServerMessage) => {
              if (closed) return;
              const content = message.serverContent;
              if (!content) return;

              // Forward live audio chunks (24 kHz 16-bit LE PCM)
              if (content.modelTurn?.parts) {
                for (const part of content.modelTurn.parts) {
                  if (part.inlineData?.data) {
                    const mime = part.inlineData.mimeType || 'audio/pcm;rate=24000';
                    sendJson(ws, {
                      type: 'audio',
                      data: part.inlineData.data,
                      mimeType: mime,
                    });
                  }
                }
              }

              // Low-latency interim transcription of what the user is saying right now
              if (content.interimInputTranscription?.text) {
                sendJson(ws, {
                  type: 'input_interim',
                  text: content.interimInputTranscription.text,
                });
              }

              // Finalized user speech transcription chunk
              if (content.inputTranscription?.text) {
                sendJson(ws, {
                  type: 'input_transcript',
                  text: content.inputTranscription.text,
                });
              }

              // Live assistant spoken transcription chunk
              if (content.outputTranscription?.text) {
                sendJson(ws, {
                  type: 'output_transcript',
                  text: content.outputTranscription.text,
                });
              }

              // Barge-in / interruption signal from Gemini Live VAD
              if (content.interrupted) {
                sendJson(ws, { type: 'interrupted' });
              }

              if (content.generationComplete) {
                sendJson(ws, { type: 'generation_complete' });
              }

              if (content.turnComplete) {
                sendJson(ws, { type: 'turn_complete' });
              }
            },
            onerror: (err: unknown) => {
              if (closed) return;
              const info = normalizeGeminiError(err);
              console.warn('Gemini Live error:', info.code, info.message);
              sendJson(ws, {
                type: 'error',
                code: info.code || 'LIVE_ERROR',
                message: info.message,
              });
            },
            onclose: (event: CloseEvent | { reason?: string; code?: number }) => {
              if (closed) return;
              const reason =
                event && typeof event === 'object' && 'reason' in event && event.reason
                  ? String(event.reason)
                  : 'Live session ended';
              cleanup(reason);
              if (ws.readyState === WebSocket.OPEN) {
                ws.close(1000, reason.slice(0, 120));
              }
            },
          },
        });

        if (closed) {
          try {
            liveSession.close();
          } catch {
            // ignore
          }
          return;
        }

        session = liveSession;
        sendJson(ws, {
          type: 'ready',
          model: LIVE_VOICE_MODEL,
          voiceName: requestedVoice,
        });
      } catch (err) {
        const info = normalizeGeminiError(err);
        console.error('Failed to open Gemini Live session:', info.status, info.code, info.message);
        sendJson(ws, {
          type: 'error',
          code: info.code || 'CONNECT_FAILED',
          message:
            info.code === 'MODEL_NOT_FOUND'
              ? `Real-time voice model "${LIVE_VOICE_MODEL}" is not available on this API key or environment yet. (${info.message})`
              : info.message,
        });
        cleanup('connect_failed');
        if (ws.readyState === WebSocket.OPEN) {
          ws.close(4500, 'Live connect failed');
        }
      }
    };

    ws.on('message', (raw) => {
      if (closed) return;
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw.toString());
      } catch {
        sendJson(ws, { type: 'error', code: 'INVALID_JSON', message: 'Invalid message format.' });
        return;
      }

      const parsed = ClientFrameSchema.safeParse(parsedJson);
      if (!parsed.success) {
        sendJson(ws, { type: 'error', code: 'INVALID_FRAME', message: 'Unsupported voice frame.' });
        return;
      }

      const msg = parsed.data;
      if (msg.type === 'ping') {
        sendJson(ws, { type: 'pong' });
        return;
      }

      if (msg.type === 'start') {
        void handleStart(msg);
        return;
      }

      if (!authenticatedUid || !session) {
        sendJson(ws, { type: 'error', code: 'NOT_READY', message: 'Voice session is not ready yet.' });
        return;
      }

      if (msg.type === 'audio') {
        if (paused) return;
        try {
          session.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } catch (err) {
          console.warn('Error forwarding audio chunk:', err);
        }
        return;
      }

      if (msg.type === 'audio_end') {
        try {
          session.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // ignore
        }
        return;
      }

      if (msg.type === 'text') {
        try {
          session.sendRealtimeInput({ text: msg.text });
        } catch (err) {
          const info = normalizeGeminiError(err);
          sendJson(ws, { type: 'error', code: info.code || 'SEND_ERROR', message: info.message });
        }
        return;
      }

      if (msg.type === 'pause') {
        paused = true;
        try {
          session.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // ignore
        }
        sendJson(ws, { type: 'status', state: 'paused' });
        return;
      }

      if (msg.type === 'resume') {
        paused = false;
        sendJson(ws, { type: 'status', state: 'listening' });
        return;
      }

      if (msg.type === 'stop') {
        cleanup('user_ended');
        if (ws.readyState === WebSocket.OPEN) {
          ws.close(1000, 'Session ended');
        }
      }
    });

    ws.on('close', () => cleanup('socket_closed'));
    ws.on('error', () => cleanup('socket_error'));
  });

  return wss;
}
