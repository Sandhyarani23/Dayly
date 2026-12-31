import { HeadAudio } from '@met4citizen/headaudio';
import type { OculusVisemeState } from '../types';

export type LiveVoiceState =
  | 'idle'
  | 'connecting'
  | 'ready'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'paused'
  | 'reconnecting'
  | 'ended'
  | 'error';

export interface LiveVoiceStartOptions {
  getIdToken: () => Promise<string>;
  conversationId?: string;
  voiceName: string;
  voiceSpeed?: number;
  voiceTone?: string;
  context?: {
    displayName?: string;
    personality?: string;
    writingStyle?: string;
    language?: string;
    customInstructions?: string;
    appName?: string;
    memories?: Array<{ category: string; content: string }>;
    recentJournals?: Array<{ date: string; title: string; mood?: string; summary?: string }>;
    recentMoods?: Array<{ date: string; mood: string; intensity: number }>;
  };
  recentMessages?: Array<{ role: 'user' | 'assistant'; content: string }>;
  initialVolume?: number;
  recordUserAudio?: boolean;
  enableHeadAudioVisemes?: boolean;
}

export interface LiveVoiceCallbacks {
  onStateChange: (state: LiveVoiceState) => void;
  onReady?: (info: { model: string; voiceName: string }) => void;
  onInputInterim?: (text: string) => void;
  onInputTranscript?: (text: string) => void;
  onOutputTranscript?: (text: string) => void;
  onTurnComplete?: () => void;
  onInterrupted?: () => void;
  onError?: (error: { message: string; code?: string; fatal?: boolean }) => void;
  onAudioLevel?: (level: {
    mic: number;
    ai: number;
    bars: number[];
    viseme?: OculusVisemeState;
  }) => void;
  onVisemeEngineReady?: (engine: 'headaudio' | 'analyser') => void;
  onRecordingReady?: (blob: Blob) => void;
}

const TARGET_INPUT_SAMPLE_RATE = 16_000;
const OUTPUT_SAMPLE_RATE = 24_000;
const CHUNK_TARGET_SAMPLES = 1600; // 100ms at 16 kHz

function resampleFloat32(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = input[idx] ?? 0;
    const b = input[Math.min(idx + 1, input.length - 1)] ?? a;
    output[i] = a + (b - a) * frac;
  }
  return output;
}

function float32ToInt16Base64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64Int16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(len / 2);
  const floats = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    floats[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return floats;
}

export class LiveVoiceClient {
  private callbacks: LiveVoiceCallbacks;
  private options: LiveVoiceStartOptions | null = null;
  private ws: WebSocket | null = null;
  private micStream: MediaStream | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private inputProcessor: ScriptProcessorNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private outputGain: GainNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextPlayTime = 0;
  private pendingInputSamples: number[] = [];
  private rafId: number | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private state: LiveVoiceState = 'idle';
  private muted = false;
  private paused = false;
  private stopping = false;
  private volume = 0.92;
  private lastMicLevel = 0;
  private aiSpeaking = false;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private lastUserSpeechAt = 0;
  private headAudioNode: HeadAudio | null = null;
  private headAudioReady = false;
  private headAudioVisemes: Record<string, number> = {};
  private lastMeterTime = 0;

  constructor(callbacks: LiveVoiceCallbacks) {
    this.callbacks = callbacks;
  }

  public getState(): LiveVoiceState {
    return this.state;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  private setState(next: LiveVoiceState) {
    if (this.state === next) return;
    this.state = next;
    this.callbacks.onStateChange(next);
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.outputGain && this.outputCtx) {
      this.outputGain.gain.setTargetAtTime(this.volume, this.outputCtx.currentTime, 0.02);
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.micStream) {
      for (const track of this.micStream.getAudioTracks()) {
        track.enabled = !muted && !this.paused;
      }
    }
    if (muted && this.ws?.readyState === WebSocket.OPEN) {
      this.sendJson({ type: 'audio_end' });
    }
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    if (this.micStream) {
      for (const track of this.micStream.getAudioTracks()) {
        track.enabled = !paused && !this.muted;
      }
    }
    if (paused) {
      this.interruptPlayback(false);
      this.sendJson({ type: 'pause' });
      this.setState('paused');
    } else {
      this.sendJson({ type: 'resume' });
      this.setState(this.aiSpeaking ? 'speaking' : 'listening');
    }
  }

  public sendText(text: string) {
    const clean = text.trim();
    if (!clean || this.ws?.readyState !== WebSocket.OPEN) return;
    this.sendJson({ type: 'text', text: clean });
    this.setState('processing');
  }

  public interruptPlayback(notifyState = true) {
    for (const source of this.activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();
    if (this.outputCtx) {
      this.nextPlayTime = this.outputCtx.currentTime;
    } else {
      this.nextPlayTime = 0;
    }
    this.aiSpeaking = false;
    if (notifyState && !this.paused && !this.stopping) {
      this.setState('interrupted');
      window.setTimeout(() => {
        if (!this.stopping && !this.paused && !this.aiSpeaking && this.state === 'interrupted') {
          this.setState('listening');
        }
      }, 650);
    }
  }

  public async start(options: LiveVoiceStartOptions): Promise<void> {
    this.stopping = false;
    this.options = options;
    this.volume = options.initialVolume ?? 0.92;
    this.muted = false;
    this.paused = false;
    this.reconnectAttempts = 0;
    this.recordedChunks = [];
    this.setState('connecting');

    try {
      await this.ensureAudioPipeline(Boolean(options.recordUserAudio));
      await this.openSocket();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start voice conversation.';
      this.callbacks.onError?.({ message: msg, fatal: true });
      this.setState('error');
      this.teardownResources();
    }
  }

  public stop(): void {
    this.stopping = true;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendJson({ type: 'stop' });
    }
    this.teardownResources();
    this.setState('ended');
  }

  private async ensureAudioPipeline(recordUserAudio: boolean): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Your browser does not support microphone access for real-time voice.');
    }

    if (!this.micStream) {
      try {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          throw new Error(
            'Microphone access was denied. Please allow microphone permission in your browser settings to talk with Solis.'
          );
        }
        if (name === 'NotFoundError') {
          throw new Error('No microphone was found on this device. Connect a mic and try again.');
        }
        throw new Error('Could not access your microphone. Please check your device settings.');
      }
    }

    // Input AudioContext for 16 kHz PCM capture
    if (!this.inputCtx || this.inputCtx.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      try {
        this.inputCtx = new AudioCtx({ sampleRate: TARGET_INPUT_SAMPLE_RATE });
      } catch {
        this.inputCtx = new AudioCtx();
      }
    }
    if (this.inputCtx.state === 'suspended') {
      await this.inputCtx.resume().catch(() => {});
    }

    // Output AudioContext for gapless 24 kHz PCM playback
    if (!this.outputCtx || this.outputCtx.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      try {
        this.outputCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
      } catch {
        this.outputCtx = new AudioCtx();
      }
      this.outputGain = this.outputCtx.createGain();
      this.outputGain.gain.value = this.volume;
      this.outputAnalyser = this.outputCtx.createAnalyser();
      this.outputAnalyser.fftSize = 128;
      this.outputAnalyser.smoothingTimeConstant = 0.68;
      this.outputGain.connect(this.outputAnalyser);
      this.outputAnalyser.connect(this.outputCtx.destination);
    }
    if (this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume().catch(() => {});
    }

    // Optional MIT-licensed @met4citizen/headaudio AudioWorklet for real-time 15-viseme lip-sync
    if (this.options?.enableHeadAudioVisemes && !this.headAudioNode && this.outputCtx && this.outputGain) {
      try {
        if (this.outputCtx.audioWorklet) {
          await this.outputCtx.audioWorklet.addModule('/avatar-sdk/headworklet.min.mjs');
          const node = new HeadAudio(this.outputCtx, {
            visemeMinMs: 90,
            parameterData: {
              vadGateActiveDb: -45,
              vadGateInactiveDb: -62,
            },
          });
          await node.loadModel('/avatar-sdk/model-en-mixed.bin');
          node.onvalue = (key: string, value: number) => {
            this.headAudioVisemes[key] = value;
          };
          this.outputGain.connect(node);
          node.start();
          this.headAudioNode = node;
          this.headAudioReady = true;
          this.callbacks.onVisemeEngineReady?.('headaudio');
        } else {
          this.callbacks.onVisemeEngineReady?.('analyser');
        }
      } catch {
        this.headAudioNode = null;
        this.headAudioReady = false;
        this.callbacks.onVisemeEngineReady?.('analyser');
      }
    }

    // Wire mic capture -> analyser + PCM processor
    if (!this.inputSource) {
      this.inputSource = this.inputCtx.createMediaStreamSource(this.micStream);
      this.micAnalyser = this.inputCtx.createAnalyser();
      this.micAnalyser.fftSize = 128;
      this.micAnalyser.smoothingTimeConstant = 0.65;
      this.inputSource.connect(this.micAnalyser);

      const processor = this.inputCtx.createScriptProcessor(2048, 1, 1);
      // Use a silent gain sink so the processor runs without echoing mic back to speakers
      const zeroGain = this.inputCtx.createGain();
      zeroGain.gain.value = 0;

      processor.onaudioprocess = (event) => {
        if (this.stopping || this.paused || this.muted) return;
        const channel = event.inputBuffer.getChannelData(0);
        if (!channel || channel.length === 0) return;

        // Compute RMS level for subtle speech state feedback
        let sum = 0;
        for (let i = 0; i < channel.length; i++) {
          sum += channel[i] * channel[i];
        }
        const rms = Math.sqrt(sum / channel.length);
        this.lastMicLevel = Math.min(1, rms * 4.5);

        if (rms > 0.025) {
          this.lastUserSpeechAt = Date.now();
        }

        // Only stream upstream when WebSocket is ready and authenticated
        if (this.ws?.readyState !== WebSocket.OPEN) return;
        if (this.state !== 'listening' && this.state !== 'speaking' && this.state !== 'processing' && this.state !== 'interrupted' && this.state !== 'ready') {
          return;
        }

        const resampled = resampleFloat32(channel, this.inputCtx!.sampleRate, TARGET_INPUT_SAMPLE_RATE);
        for (let i = 0; i < resampled.length; i++) {
          this.pendingInputSamples.push(resampled[i]);
        }

        while (this.pendingInputSamples.length >= CHUNK_TARGET_SAMPLES) {
          const slice = new Float32Array(this.pendingInputSamples.splice(0, CHUNK_TARGET_SAMPLES));
          const b64 = float32ToInt16Base64(slice);
          this.sendJson({ type: 'audio', data: b64 });
        }
      };

      this.inputSource.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(this.inputCtx.destination);
      this.inputProcessor = processor;
    }

    // Optional explicit recording ONLY when user toggled it ON
    if (recordUserAudio && !this.mediaRecorder && typeof MediaRecorder !== 'undefined') {
      try {
        const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : '';
        this.mediaRecorder = new MediaRecorder(this.micStream, mime ? { mimeType: mime } : undefined);
        this.mediaRecorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) this.recordedChunks.push(ev.data);
        };
        this.mediaRecorder.start(1000);
      } catch {
        // Optional recording failed silently; call still proceeds
      }
    }

    this.startMeterLoop();
  }

  private async openSocket(): Promise<void> {
    if (!this.options || this.stopping) return;
    const token = await this.options.getIdToken();
    if (this.stopping) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/api/live`;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(url);
      this.ws = ws;

      const connectTimeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(new Error('Voice server connection timed out. Please try again.'));
        }
      }, 15_000);

      ws.onopen = () => {
        if (this.stopping) {
          ws.close();
          return;
        }
        this.sendJson({
          type: 'start',
          token,
          conversationId: this.options?.conversationId,
          voiceName: this.options?.voiceName || 'Kore',
          voiceSpeed: this.options?.voiceSpeed,
          voiceTone: this.options?.voiceTone,
          context: this.options?.context,
          recentMessages: this.options?.recentMessages,
        });
        if (this.pingTimer) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          this.sendJson({ type: 'ping' });
        }, 20_000);
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = msg.type as string;

        if (type === 'ready') {
          this.reconnectAttempts = 0;
          if (!settled) {
            settled = true;
            window.clearTimeout(connectTimeout);
            resolve();
          }
          this.callbacks.onReady?.({
            model: String(msg.model || 'gemini-4-live'),
            voiceName: String(msg.voiceName || this.options?.voiceName || 'Kore'),
          });
          this.setState(this.paused ? 'paused' : 'listening');
          return;
        }

        if (type === 'audio' && typeof msg.data === 'string') {
          this.enqueueAudioChunk(msg.data);
          return;
        }

        if (type === 'input_interim' && typeof msg.text === 'string') {
          this.callbacks.onInputInterim?.(msg.text);
          if (!this.aiSpeaking && !this.paused && this.state !== 'listening') {
            this.setState('listening');
          }
          return;
        }

        if (type === 'input_transcript' && typeof msg.text === 'string') {
          this.callbacks.onInputTranscript?.(msg.text);
          if (!this.aiSpeaking && !this.paused) {
            this.setState('processing');
          }
          return;
        }

        if (type === 'output_transcript' && typeof msg.text === 'string') {
          this.callbacks.onOutputTranscript?.(msg.text);
          return;
        }

        if (type === 'interrupted') {
          this.interruptPlayback(true);
          this.callbacks.onInterrupted?.();
          return;
        }

        if (type === 'turn_complete') {
          this.callbacks.onTurnComplete?.();
          if (!this.aiSpeaking && !this.paused && !this.stopping) {
            this.setState('listening');
          }
          return;
        }

        if (type === 'status' && typeof msg.state === 'string') {
          if (msg.state === 'connecting' && !this.stopping) this.setState('connecting');
          return;
        }

        if (type === 'error') {
          const code = typeof msg.code === 'string' ? msg.code : undefined;
          const message = typeof msg.message === 'string' ? msg.message : 'Voice session error.';
          const fatal =
            code === 'MISSING_API_KEY' ||
            code === 'MODEL_NOT_FOUND' ||
            code === 'UNAUTHORIZED' ||
            code === 'EMAIL_UNVERIFIED' ||
            code === 'TOO_MANY_SESSIONS' ||
            code === 'API_KEY_INVALID';
          this.callbacks.onError?.({ message, code, fatal });
          if (!settled) {
            settled = true;
            window.clearTimeout(connectTimeout);
            reject(new Error(message));
          } else if (fatal) {
            this.stopping = true;
            this.setState('error');
            this.teardownResources();
          }
        }
      };

      ws.onclose = (ev) => {
        window.clearTimeout(connectTimeout);
        if (this.pingTimer) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!settled) {
          settled = true;
          reject(new Error(ev.reason || 'Voice connection closed before starting.'));
          return;
        }
        if (this.stopping || this.state === 'error' || this.state === 'ended') {
          return;
        }
        // Auth / permanent errors shouldn't auto-retry
        if (ev.code === 4401 || ev.code === 4403 || ev.code === 4429 || ev.code === 4503 || ev.code === 4500) {
          this.setState('error');
          this.teardownResources();
          return;
        }
        this.attemptReconnect();
      };

      ws.onerror = () => {
        // Error detail handled by onclose / error frame
      };
    });
  }

  private attemptReconnect() {
    if (this.stopping || !this.options) return;
    if (this.reconnectAttempts >= 3) {
      this.callbacks.onError?.({
        message: 'Lost connection to Solis live voice. Please tap to reconnect.',
        code: 'DISCONNECTED',
        fatal: true,
      });
      this.setState('error');
      this.teardownResources();
      return;
    }
    this.reconnectAttempts += 1;
    this.setState('reconnecting');
    const delay = 800 * Math.pow(2, this.reconnectAttempts - 1);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket().catch((err) => {
        const msg = err instanceof Error ? err.message : 'Could not reconnect voice session.';
        this.callbacks.onError?.({ message: msg, fatal: true });
        this.setState('error');
        this.teardownResources();
      });
    }, delay);
  }

  private enqueueAudioChunk(base64Pcm: string) {
    if (!this.outputCtx || !this.outputGain || this.paused || this.stopping) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }

    const floats = base64Int16ToFloat32(base64Pcm);
    if (floats.length === 0) return;

    const buffer = this.outputCtx.createBuffer(1, floats.length, OUTPUT_SAMPLE_RATE);
    buffer.getChannelData(0).set(floats);

    const source = this.outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputGain);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextPlayTime);
    this.nextPlayTime = startAt + buffer.duration;

    this.activeSources.add(source);
    if (!this.aiSpeaking) {
      this.aiSpeaking = true;
      this.setState('speaking');
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.aiSpeaking = false;
        if (!this.paused && !this.stopping && this.state === 'speaking') {
          this.setState('listening');
        }
      }
    };

    try {
      source.start(startAt);
    } catch {
      this.activeSources.delete(source);
    }
  }

  private startMeterLoop() {
    if (this.rafId !== null) return;
    const micBins = new Uint8Array(32);
    const aiBins = new Uint8Array(32);
    this.lastMeterTime = performance.now();
    const tick = (now: number) => {
      if (this.stopping) {
        this.rafId = null;
        return;
      }
      const dtMs = Math.max(4, Math.min(80, now - this.lastMeterTime));
      this.lastMeterTime = now;

      if (this.headAudioReady && this.headAudioNode) {
        try {
          this.headAudioNode.update(dtMs);
        } catch {
          // Non-fatal; fallback analyser continues smoothly
        }
      }

      let micLevel = this.muted || this.paused ? 0 : this.lastMicLevel;
      let aiLevel = 0;
      const barCount = 18;
      const bars = new Array<number>(barCount).fill(0.08);

      if (this.micAnalyser && !this.muted && !this.paused) {
        this.micAnalyser.getByteFrequencyData(micBins);
        let maxMic = 0;
        for (let i = 0; i < micBins.length; i++) {
          maxMic = Math.max(maxMic, micBins[i] / 255);
        }
        micLevel = Math.max(micLevel * 0.85, maxMic);
      }

      let lowEnergy = 0;
      let midEnergy = 0;
      let highEnergy = 0;
      if (this.outputAnalyser && this.aiSpeaking) {
        this.outputAnalyser.getByteFrequencyData(aiBins);
        let sumAi = 0;
        for (let i = 0; i < aiBins.length; i++) {
          const v = aiBins[i] / 255;
          sumAi += v;
          if (i < 6) lowEnergy += v;
          else if (i < 16) midEnergy += v;
          else highEnergy += v;
        }
        aiLevel = Math.min(1, (sumAi / aiBins.length) * 2.6);
        lowEnergy = Math.min(1, (lowEnergy / 6) * 1.45);
        midEnergy = Math.min(1, (midEnergy / 10) * 1.85);
        highEnergy = Math.min(1, (highEnergy / 16) * 2.4);
      }

      // Build unified real-time Oculus viseme state (HeadAudio neural/prototype model + analyser fallback)
      const v = this.headAudioVisemes;
      const haActivity =
        (v.viseme_aa || 0) +
        (v.viseme_E || 0) +
        (v.viseme_I || 0) +
        (v.viseme_O || 0) +
        (v.viseme_U || 0) +
        (v.viseme_FF || 0) +
        (v.viseme_SS || 0) +
        (v.viseme_TH || 0) +
        (v.viseme_DD || 0) +
        (v.viseme_kk || 0) +
        (v.viseme_nn || 0) +
        (v.viseme_RR || 0) +
        (v.viseme_CH || 0);

      let viseme: OculusVisemeState;
      if (!this.aiSpeaking) {
        viseme = { open: 0, wide: 0, round: 0, closed: 0, energy: 0, source: 'idle', raw: {} };
      } else if (this.headAudioReady && haActivity > 0.04) {
        const open = Math.min(
          1,
          Math.max(
            (v.viseme_aa || 0) * 1.15,
            (v.viseme_O || 0) * 0.9,
            (v.viseme_E || 0) * 0.72,
            (v.viseme_DD || 0) * 0.45,
            (v.viseme_kk || 0) * 0.5,
            (v.viseme_CH || 0) * 0.42
          )
        );
        const wide = Math.min(
          1,
          Math.max((v.viseme_I || 0) * 1.1, (v.viseme_E || 0) * 0.85, (v.viseme_SS || 0) * 0.65)
        );
        const round = Math.min(
          1,
          Math.max((v.viseme_O || 0) * 1.05, (v.viseme_U || 0) * 1.15, (v.viseme_RR || 0) * 0.45)
        );
        const closed = Math.min(1, Math.max((v.viseme_PP || 0) * 1.1, (v.viseme_FF || 0) * 0.55));
        viseme = {
          open,
          wide,
          round,
          closed,
          energy: Math.max(aiLevel, Math.min(1, haActivity * 0.65)),
          source: 'headaudio',
          raw: { ...v },
        };
      } else {
        viseme = {
          open: Math.min(1, lowEnergy * 0.75 + midEnergy * 0.45),
          wide: Math.min(1, midEnergy * 0.82),
          round: Math.min(1, lowEnergy * 0.65 * (1 - midEnergy * 0.4)),
          closed: highEnergy > 0.35 && lowEnergy < 0.2 ? 0.55 : 0,
          energy: aiLevel,
          source: 'analyser',
          raw: {},
        };
      }

      // Build combined reactive waveform bars prioritizing active speaker
      const useAi = this.aiSpeaking && aiLevel >= 0.04;
      const sourceBins = useAi ? aiBins : micBins;
      for (let i = 0; i < barCount; i++) {
        // Mirror around center for organic orb-like symmetry
        const mirroredIdx = Math.abs(i - (barCount - 1) / 2);
        const binIdx = Math.min(sourceBins.length - 1, Math.floor((mirroredIdx / (barCount / 2)) * 18));
        const raw = this.muted && !useAi ? 0 : (sourceBins[binIdx] || 0) / 255;
        const boost = useAi ? 1.25 : 1.15;
        bars[i] = Math.max(0.1, Math.min(1, raw * boost));
      }

      this.callbacks.onAudioLevel?.({ mic: micLevel, ai: aiLevel, bars, viseme });

      // Smooth fade of lastMicLevel when quiet
      this.lastMicLevel *= 0.85;
      if (this.aiSpeaking && this.lastUserSpeechAt && Date.now() - this.lastUserSpeechAt < 250) {
        // User just spoke while AI was talking — server VAD handles barge-in cleanly
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private sendJson(payload: Record<string, unknown>) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // ignore
      }
    }
  }

  private teardownResources() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.interruptPlayback(false);

    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      const recorder = this.mediaRecorder;
      recorder.onstop = () => {
        if (this.recordedChunks.length > 0) {
          const blob = new Blob(this.recordedChunks, { type: recorder.mimeType || 'audio/webm' });
          this.callbacks.onRecordingReady?.(blob);
        }
        this.recordedChunks = [];
      };
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    this.mediaRecorder = null;

    if (this.inputProcessor) {
      try {
        this.inputProcessor.disconnect();
        this.inputProcessor.onaudioprocess = null;
      } catch {
        // ignore
      }
      this.inputProcessor = null;
    }
    if (this.inputSource) {
      try {
        this.inputSource.disconnect();
      } catch {
        // ignore
      }
      this.inputSource = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.micStream = null;
    }
    if (this.inputCtx) {
      try {
        void this.inputCtx.close();
      } catch {
        // ignore
      }
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      try {
        void this.outputCtx.close();
      } catch {
        // ignore
      }
      this.outputCtx = null;
    }
    if (this.headAudioNode) {
      try {
        this.headAudioNode.stop();
        this.headAudioNode.disconnect();
      } catch {
        // ignore
      }
      this.headAudioNode = null;
      this.headAudioReady = false;
      this.headAudioVisemes = {};
    }
    this.outputGain = null;
    this.outputAnalyser = null;
    this.micAnalyser = null;
    this.pendingInputSamples = [];

    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
