import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  CameraOff,
  Check,
  Hand,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  ScrollText,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useToast } from '../../contexts/ToastContext';
import { auth } from '../../lib/firebase';
import {
  addMessage,
  createConversation,
  saveJournal,
  updateConversationMeta,
} from '../../lib/firestore';
import {
  generateChatTitle,
  generateJournalFromChat,
} from '../../lib/api';
import {
  AVATAR_PRESETS,
  EYE_COLORS,
  getVideoBackground,
  HAIR_COLORS,
  loadAvatarConfig,
  OUTFIT_COLORS,
  saveAvatarConfig,
  SKIN_TONES,
  VIDEO_BACKGROUNDS,
} from '../../lib/avatarPresets';
import { analyzeConversationExpression } from '../../lib/avatarExpressionEngine';
import { LiveVoiceClient, type LiveVoiceState } from '../../lib/liveVoiceClient';
import {
  PERSONALITIES,
  todayISO,
  TTS_VOICES,
  VOICE_TONES,
} from '../../lib/constants';
import { SolisAvatarCanvas } from './SolisAvatarCanvas';
import type {
  AvatarAccessory,
  AvatarAppearanceConfig,
  AvatarGesture,
  AvatarHairStyle,
  AvatarOutfitStyle,
  ChatMessage,
  Conversation,
  OculusVisemeState,
  PersonalityType,
  TtsVoice,
} from '../../types';

interface VideoConferenceModalProps {
  open: boolean;
  conversation: Conversation | null;
  messages: ChatMessage[];
  autoStart?: boolean;
  onClose: () => void;
  onConversationCreated: (conversationId: string) => void;
  onMessagesChanged: (nextMessages: ChatMessage[]) => void;
  onOpenJournal?: (journalId: string) => void;
  onSwitchToText: (conversationId: string | null) => void;
  onSwitchToVoice: (conversationId: string | null) => void;
}

const STATE_LABELS: Record<LiveVoiceState, string> = {
  idle: 'Ready',
  connecting: 'Connecting...',
  ready: 'Listening',
  listening: 'Listening',
  processing: 'Thinking...',
  speaking: 'Speaking',
  interrupted: 'Listening',
  paused: 'Paused',
  reconnecting: 'Reconnecting...',
  ended: 'Ended',
  error: 'Offline',
};

const QUICK_GESTURES: Array<{ id: AvatarGesture; label: string }> = [
  { id: 'wave', label: 'Wave' },
  { id: 'greet', label: 'Greet' },
  { id: 'explain', label: 'Explain' },
  { id: 'nod', label: 'Nod' },
  { id: 'heart_warm', label: 'Warm' },
  { id: 'think', label: 'Think' },
  { id: 'shrug', label: 'Shrug' },
  { id: 'celebrate', label: 'Cheer' },
];

const HAIR_OPTIONS: Array<{ id: AvatarHairStyle; label: string }> = [
  { id: 'soft-bob', label: 'Soft Bob' },
  { id: 'wavy-long', label: 'Wavy Long' },
  { id: 'short-textured', label: 'Short' },
  { id: 'high-bun', label: 'High Bun' },
  { id: 'curly-crown', label: 'Curly' },
];

const OUTFIT_OPTIONS: Array<{ id: AvatarOutfitStyle; label: string }> = [
  { id: 'sweater', label: 'Sweater' },
  { id: 'scarf', label: 'Scarf' },
  { id: 'blazer', label: 'Blazer' },
  { id: 'hoodie', label: 'Hoodie' },
];

const ACCESSORY_OPTIONS: Array<{ id: AvatarAccessory; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'round-glasses', label: 'Round Frames' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'earrings', label: 'Pearls' },
];

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function VideoConferenceModal({
  open,
  conversation,
  messages,
  autoStart = false,
  onClose,
  onConversationCreated,
  onMessagesChanged,
  onOpenJournal,
  onSwitchToText,
  onSwitchToVoice,
}: VideoConferenceModalProps) {
  const { user, profile, settings, saveSettings, appName } = useAuth();
  const { journals, memories, moods, refreshConversations, refreshJournals } = useData();
  const { showToast } = useToast();

  // Avatar customization (persisted locally per user, zero paid cloud requirement)
  const [appearance, setAppearance] = useState<AvatarAppearanceConfig>(() =>
    loadAvatarConfig(user?.uid)
  );
  useEffect(() => {
    setAppearance(loadAvatarConfig(user?.uid));
  }, [user?.uid]);

  const updateAppearance = useCallback(
    (patch: Partial<AvatarAppearanceConfig>) => {
      setAppearance((prev) => {
        const next = { ...prev, ...patch };
        saveAvatarConfig(user?.uid, next);
        return next;
      });
    },
    [user?.uid]
  );

  // Live call state
  const [callState, setCallState] = useState<LiveVoiceState>('idle');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [volume, setVolume] = useState(0.92);
  const [showVolume, setShowVolume] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [visemeEngine, setVisemeEngine] = useState<'headaudio' | 'analyser' | null>(null);
  const [engineNote, setEngineNote] = useState<string>('');

  // Local user camera PiP (strictly opt-in via Camera button)
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  // Drawers
  const [showTranscript, setShowTranscript] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [customTab, setCustomTab] = useState<'avatar' | 'voice' | 'personality' | 'background' | 'sdk'>('avatar');
  const [savingJournal, setSavingJournal] = useState(false);

  // Live transcripts & voice settings
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [interimUserText, setInterimUserText] = useState('');
  const [liveAiDraft, setLiveAiDraft] = useState('');
  const [selectedVoice, setSelectedVoice] = useState<TtsVoice>(settings.ttsVoice || 'Kore');
  const [selectedTone, setSelectedTone] = useState(settings.voiceTone || 'warm');
  const [selectedPersonality, setSelectedPersonality] = useState<PersonalityType>(settings.personality);
  const [memoryEnabled, setMemoryEnabled] = useState(settings.memoryEnabled);
  const [journalContextEnabled, setJournalContextEnabled] = useState(settings.journalContextEnabled);

  useEffect(() => {
    setSelectedVoice(settings.ttsVoice || 'Kore');
    setSelectedTone(settings.voiceTone || 'warm');
    setSelectedPersonality(settings.personality);
    setMemoryEnabled(settings.memoryEnabled);
    setJournalContextEnabled(settings.journalContextEnabled);
  }, [settings]);

  // Manual gesture override + trigger key
  const [manualGesture, setManualGesture] = useState<AvatarGesture | null>(null);
  const [gestureTriggerKey, setGestureTriggerKey] = useState(0);
  const manualGestureTimerRef = useRef<number | null>(null);

  // Ephemeral blob URLs for local GLB/FBX file picker
  const glbBlobUrlRef = useRef<string | null>(null);
  const animBlobUrlRef = useRef<string | null>(null);

  // Refs for persistent conversation & zero-rerender viseme feed
  const clientRef = useRef<LiveVoiceClient | null>(null);
  const visemeRef = useRef<OculusVisemeState>({
    open: 0,
    wide: 0,
    round: 0,
    closed: 0,
    energy: 0,
    source: 'idle',
    raw: {},
  });
  const convIdRef = useRef<string | null>(conversation?.id || null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const pendingUserTextRef = useRef('');
  const pendingAiTextRef = useRef('');
  const persistChainRef = useRef<Promise<void>>(Promise.resolve());
  const startedAtRef = useRef<number | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const autoStartFiredRef = useRef(false);

  useEffect(() => {
    convIdRef.current = conversation?.id || null;
  }, [conversation?.id]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Scroll transcript to bottom when messages arrive
  useEffect(() => {
    if (showTranscript) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [showTranscript, messages.length, liveAiDraft, liveUserDraft]);

  // Call timer
  const isCallActive =
    callState === 'connecting' ||
    callState === 'ready' ||
    callState === 'listening' ||
    callState === 'processing' ||
    callState === 'speaking' ||
    callState === 'interrupted' ||
    callState === 'paused' ||
    callState === 'reconnecting';

  useEffect(() => {
    if (!isCallActive) return;
    if (!startedAtRef.current) startedAtRef.current = Date.now();
    const timer = window.setInterval(() => {
      if (startedAtRef.current) {
        setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCallActive]);

  // Real-time context-aware facial expression & gesture snapshot
  const lastSpokenInfo = useMemo(() => {
    if (liveAiDraft.trim()) return { text: liveAiDraft, role: 'assistant' as const };
    if (interimUserText.trim() || liveUserDraft.trim()) {
      return { text: interimUserText || liveUserDraft, role: 'user' as const };
    }
    const last = messages[messages.length - 1];
    if (last) return { text: last.content, role: last.role };
    return { text: '', role: 'assistant' as const };
  }, [liveAiDraft, interimUserText, liveUserDraft, messages]);

  const expression = useMemo(
    () =>
      analyzeConversationExpression({
        text: lastSpokenInfo.text,
        role: lastSpokenInfo.role,
        voiceState: callState,
        manualGesture,
      }),
    [lastSpokenInfo.text, lastSpokenInfo.role, callState, manualGesture]
  );

  // Trigger TalkingHead gesture cleanly when expression gesture changes during active conversation
  const prevAutoGestureRef = useRef<AvatarGesture>('idle');
  useEffect(() => {
    if (
      appearance.autoGestures &&
      expression.gesture !== 'idle' &&
      expression.gesture !== prevAutoGestureRef.current &&
      isCallActive
    ) {
      prevAutoGestureRef.current = expression.gesture;
      setGestureTriggerKey((k) => k + 1);
    }
  }, [expression.gesture, appearance.autoGestures, isCallActive]);

  const triggerManualGesture = useCallback((g: AvatarGesture) => {
    setManualGesture(g);
    setGestureTriggerKey((k) => k + 1);
    if (manualGestureTimerRef.current) window.clearTimeout(manualGestureTimerRef.current);
    manualGestureTimerRef.current = window.setTimeout(() => {
      setManualGesture(null);
    }, 2600);
  }, []);

  // Ensure Firestore conversation exists so Text ↔ Voice ↔ Video share one exact history
  const ensureConversation = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    if (convIdRef.current) return convIdRef.current;
    const title = `Video session with ${appName}`;
    const id = await createConversation(user.uid, title);
    convIdRef.current = id;
    await updateConversationMeta(user.uid, id, {
      sessionMode: 'mixed',
      voiceName: selectedVoice,
      voiceStartedAt: new Date().toISOString(),
    }).catch(() => {});
    onConversationCreated(id);
    return id;
  }, [user, appName, selectedVoice, onConversationCreated]);

  const enqueuePersistTurn = useCallback(
    (role: 'user' | 'assistant', rawText: string) => {
      const text = rawText.trim();
      if (!text || !user) return;
      persistChainRef.current = persistChainRef.current
        .then(async () => {
          const cid = await ensureConversation();
          if (!cid) return;
          const msgId = await addMessage(user.uid, cid, role, text, true);
          const nextMsg: ChatMessage = {
            id: msgId,
            ownerId: user.uid,
            role,
            content: text,
            isVoice: true,
          };
          const updated = [...messagesRef.current, nextMsg];
          messagesRef.current = updated;
          onMessagesChanged(updated);

          await updateConversationMeta(user.uid, cid, {
            lastMessagePreview: text.slice(0, 200),
            messageCount: updated.length,
            sessionMode: 'mixed',
            voiceName: selectedVoice,
          }).catch(() => {});

          if (role === 'assistant' && updated.length <= 4) {
            generateChatTitle(updated.map((m) => ({ role: m.role, content: m.content })))
              .then(async (res) => {
                if (res.title && user) {
                  await updateConversationMeta(user.uid, cid, { title: res.title });
                  await refreshConversations();
                }
              })
              .catch(() => {});
          }
        })
        .catch(() => {});
    },
    [user, ensureConversation, onMessagesChanged, selectedVoice, refreshConversations]
  );

  // Stop local camera cleanly
  const stopCamera = useCallback(() => {
    if (cameraStreamRef.current) {
      for (const track of cameraStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      cameraStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setCameraOn(false);
  }, []);

  const toggleCamera = useCallback(async () => {
    if (cameraOn) {
      stopCamera();
      return;
    }
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setCameraOn(true);
      requestAnimationFrame(() => {
        if (localVideoRef.current && cameraStreamRef.current) {
          localVideoRef.current.srcObject = cameraStreamRef.current;
          void localVideoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError('Camera permission denied. Allow camera access to show your preview.');
      } else {
        setCameraError('Could not start your camera. Audio conversation still works.');
      }
    }
  }, [cameraOn, stopCamera]);

  // Start Gemini Live API two-way video conference session
  const startCall = useCallback(async () => {
    if (!user || !auth.currentUser) {
      setErrorBanner('Please sign in first to start a live video call.');
      return;
    }
    setErrorBanner(null);
    setLiveUserDraft('');
    setInterimUserText('');
    setLiveAiDraft('');
    pendingUserTextRef.current = '';
    pendingAiTextRef.current = '';
    startedAtRef.current = Date.now();
    setElapsedSec(0);
    triggerManualGesture('wave');

    const approvedMemories = memoryEnabled
      ? memories
          .filter((m) => m.approved)
          .slice(0, 25)
          .map((m) => ({ category: m.category, content: m.content }))
      : [];

    const recentJournalsPayload = journalContextEnabled
      ? journals.slice(0, 8).map((j) => ({
          date: j.date,
          title: j.title,
          mood: j.mood,
          summary: j.summary || j.content.slice(0, 220),
        }))
      : [];

    const client = new LiveVoiceClient({
      onStateChange: (next) => {
        setCallState(next);
      },
      onReady: () => {
        setErrorBanner(null);
      },
      onVisemeEngineReady: (engine) => {
        setVisemeEngine(engine);
      },
      onInputInterim: (text) => {
        setInterimUserText(text);
      },
      onInputTranscript: (text) => {
        setInterimUserText('');
        pendingUserTextRef.current = `${pendingUserTextRef.current} ${text}`.trim();
        setLiveUserDraft(pendingUserTextRef.current);
      },
      onOutputTranscript: (text) => {
        if (pendingUserTextRef.current.trim()) {
          enqueuePersistTurn('user', pendingUserTextRef.current);
          pendingUserTextRef.current = '';
          setLiveUserDraft('');
        }
        pendingAiTextRef.current = `${pendingAiTextRef.current}${text}`;
        setLiveAiDraft(pendingAiTextRef.current);
      },
      onTurnComplete: () => {
        if (pendingUserTextRef.current.trim()) {
          enqueuePersistTurn('user', pendingUserTextRef.current);
          pendingUserTextRef.current = '';
          setLiveUserDraft('');
        }
        if (pendingAiTextRef.current.trim()) {
          enqueuePersistTurn('assistant', pendingAiTextRef.current);
          pendingAiTextRef.current = '';
          setLiveAiDraft('');
        }
      },
      onInterrupted: () => {
        if (pendingAiTextRef.current.trim()) {
          enqueuePersistTurn('assistant', pendingAiTextRef.current);
          pendingAiTextRef.current = '';
          setLiveAiDraft('');
        }
      },
      onAudioLevel: ({ viseme }) => {
        if (viseme) {
          visemeRef.current = viseme;
        }
      },
      onError: ({ message }) => {
        setErrorBanner(message);
      },
    });

    clientRef.current = client;
    await client.start({
      getIdToken: () => auth.currentUser!.getIdToken(),
      conversationId: convIdRef.current || undefined,
      voiceName: selectedVoice,
      voiceSpeed: settings.voiceSpeed,
      voiceTone: selectedTone,
      initialVolume: speakerMuted ? 0 : volume,
      enableHeadAudioVisemes: true,
      context: {
        displayName: profile?.displayName,
        personality: selectedPersonality,
        writingStyle: settings.writingStyle,
        language: settings.language,
        customInstructions: [
          settings.customInstructions || '',
          'You are in a live face-to-face video conference inside Solis. Speak naturally, warmly, and concisely as if looking across a cozy studio table. Keep turns conversational so the user can interrupt or respond naturally.',
        ]
          .filter(Boolean)
          .join(' '),
        appName,
        memories: approvedMemories,
        recentJournals: recentJournalsPayload,
        recentMoods: moods.slice(0, 7).map((m) => ({
          date: m.date,
          mood: m.mood,
          intensity: m.intensity,
        })),
      },
      recentMessages: messagesRef.current.slice(-16).map((m) => ({
        role: m.role,
        content: m.content,
      })),
    });
  }, [
    user,
    memoryEnabled,
    memories,
    journalContextEnabled,
    journals,
    moods,
    profile?.displayName,
    selectedPersonality,
    selectedVoice,
    selectedTone,
    settings.writingStyle,
    settings.language,
    settings.customInstructions,
    settings.voiceSpeed,
    appName,
    speakerMuted,
    volume,
    enqueuePersistTurn,
    triggerManualGesture,
  ]);

  const endCall = useCallback(async () => {
    if (pendingUserTextRef.current.trim()) {
      enqueuePersistTurn('user', pendingUserTextRef.current);
      pendingUserTextRef.current = '';
      setLiveUserDraft('');
    }
    if (pendingAiTextRef.current.trim()) {
      enqueuePersistTurn('assistant', pendingAiTextRef.current);
      pendingAiTextRef.current = '';
      setLiveAiDraft('');
    }
    clientRef.current?.stop();
    clientRef.current = null;
    stopCamera();
    visemeRef.current = {
      open: 0,
      wide: 0,
      round: 0,
      closed: 0,
      energy: 0,
      source: 'idle',
      raw: {},
    };
    if (convIdRef.current && user && startedAtRef.current) {
      const durationSec = Math.max(1, Math.floor((Date.now() - startedAtRef.current) / 1000));
      await updateConversationMeta(user.uid, convIdRef.current, {
        voiceEndedAt: new Date().toISOString(),
        voiceDurationSec: durationSec,
        voiceName: selectedVoice,
      }).catch(() => {});
      void refreshConversations();
    }
    startedAtRef.current = null;
    setCallState('idle');
  }, [enqueuePersistTurn, stopCamera, user, selectedVoice, refreshConversations]);

  // Auto-start when opened via Video Call button
  useEffect(() => {
    if (open && autoStart && !autoStartFiredRef.current) {
      autoStartFiredRef.current = true;
      void startCall();
    }
    if (!open) {
      autoStartFiredRef.current = false;
    }
  }, [open, autoStart, startCall]);

  // Cleanup when modal closes or unmounts
  useEffect(() => {
    return () => {
      clientRef.current?.stop();
      clientRef.current = null;
      stopCamera();
      if (manualGestureTimerRef.current) window.clearTimeout(manualGestureTimerRef.current);
      if (glbBlobUrlRef.current) URL.revokeObjectURL(glbBlobUrlRef.current);
      if (animBlobUrlRef.current) URL.revokeObjectURL(animBlobUrlRef.current);
    };
  }, [stopCamera]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    clientRef.current?.setMuted(next);
  };

  const toggleSpeaker = () => {
    const next = !speakerMuted;
    setSpeakerMuted(next);
    clientRef.current?.setVolume(next ? 0 : volume);
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    if (val > 0 && speakerMuted) setSpeakerMuted(false);
    clientRef.current?.setVolume(val);
  };

  const handleInterrupt = () => {
    clientRef.current?.interruptPlayback(true);
    triggerManualGesture('nod');
  };

  const handleSaveJournalFromCall = async () => {
    if (!user || messagesRef.current.length === 0) {
      showToast('Have a short conversation first to save it as a journal entry.', 'info');
      return;
    }
    setSavingJournal(true);
    try {
      const cid = await ensureConversation();
      const draft = await generateJournalFromChat({
        messages: messagesRef.current.map((m) => ({ role: m.role, content: m.content })),
        writingStyle: settings.writingStyle,
        language: settings.language,
        date: todayISO(),
      });
      const jId = await saveJournal(user.uid, {
        title: draft.title,
        content: draft.content,
        summary: draft.summary,
        date: draft.date,
        mood: draft.mood,
        moodIntensity: draft.moodIntensity,
        tags: draft.tags,
        mediaIds: [],
        sourceConversationId: cid || '',
        isDraft: false,
        isFavorite: false,
      });
      if (cid) {
        await updateConversationMeta(user.uid, cid, { journalId: jId }).catch(() => {});
      }
      await Promise.all([refreshJournals(), refreshConversations()]);
      showToast('Video conversation saved to your Journal.', 'success');
      await endCall();
      onOpenJournal?.(jId);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save journal entry.', 'error');
    } finally {
      setSavingJournal(false);
    }
  };

  const handleSavePreferences = async () => {
    try {
      await saveSettings({
        ttsVoice: selectedVoice,
        voiceTone: selectedTone,
        personality: selectedPersonality,
        memoryEnabled,
        journalContextEnabled,
      });
      showToast('Companion voice & privacy settings saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save preferences.', 'error');
    }
  };

  const handlePickLocalGlb = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (glbBlobUrlRef.current) URL.revokeObjectURL(glbBlobUrlRef.current);
    const url = URL.createObjectURL(file);
    glbBlobUrlRef.current = url;
    updateAppearance({ engine: 'talkinghead-glb', customGlbUrl: url });
    showToast(`Loaded local avatar: ${file.name}`, 'success');
  };

  const handlePickLocalAnim = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (animBlobUrlRef.current) URL.revokeObjectURL(animBlobUrlRef.current);
    const url = URL.createObjectURL(file);
    animBlobUrlRef.current = url;
    updateAppearance({ customAnimationUrl: url });
    showToast(`Applied animation: ${file.name}`, 'success');
  };

  const handleEngineStatus = useCallback(
    (status: { engine: 'procedural' | 'talkinghead-glb'; message?: string; error?: string }) => {
      if (status.error) {
        setEngineNote(status.error);
      } else if (status.message) {
        setEngineNote(status.message);
      }
    },
    []
  );

  if (!open) return null;

  const bg = getVideoBackground(appearance.backgroundId);
  const subtitleText =
    callState === 'speaking' && liveAiDraft
      ? liveAiDraft
      : interimUserText || liveUserDraft || '';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-hidden"
      style={{ backgroundColor: bg.skyBottom }}
      role="dialog"
      aria-modal="true"
      aria-label="Solis AI Video Conference"
    >
      {/* Full-bleed Live 3D Avatar Viewport (zero backdrop-blur over WebGL) */}
      <div className="absolute inset-0">
        <SolisAvatarCanvas
          appearance={appearance}
          voiceState={callState}
          emotion={expression.emotion}
          gesture={expression.gesture}
          talkingHeadMood={expression.talkingHeadMood}
          talkingHeadGesture={expression.talkingHeadGesture}
          gestureTriggerKey={gestureTriggerKey}
          visemeRef={visemeRef}
          onEngineStatus={handleEngineStatus}
        />
      </div>

      {/* Top Minimal Header Bar (solid/rgba surface — no backdrop-blur) */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-[#121513]/82 text-[#F5F3EE] border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="min-w-0">
            <p className="font-serif-display text-sm sm:text-base font-medium truncate leading-tight">
              {conversation?.title || `${appearance.displayName || appName} · Video Call`}
            </p>
            <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-white/70">
              <span>{formatClock(elapsedSec)}</span>
              <span>·</span>
              <span>{STATE_LABELS[callState]}</span>
              <span>·</span>
              <span>{expression.label}</span>
              {visemeEngine && (
                <>
                  <span className="hidden sm:inline">·</span>
                  <span className="hidden sm:inline">
                    {visemeEngine === 'headaudio' ? 'HeadAudio Lip-Sync' : 'Audio Lip-Sync'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Shared Conversation Mode Switcher: Text / Voice / Video */}
          <div className="hidden sm:flex items-center p-0.5 rounded-lg bg-white/10 text-xs">
            <button
              type="button"
              onClick={async () => {
                const cid = convIdRef.current;
                await endCall();
                onSwitchToText(cid);
                onClose();
              }}
              className="px-2.5 py-1 rounded-md text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            >
              Text
            </button>
            <button
              type="button"
              onClick={async () => {
                const cid = convIdRef.current;
                await endCall();
                onSwitchToVoice(cid);
                onClose();
              }}
              className="px-2.5 py-1 rounded-md text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            >
              Voice
            </button>
            <span className="px-2.5 py-1 rounded-md bg-[#2F5D50] text-white font-medium">
              Video
            </span>
          </div>

          <button
            type="button"
            disabled={savingJournal || messages.length === 0}
            onClick={handleSaveJournalFromCall}
            title="Save conversation to Journal"
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium disabled:opacity-45 transition-colors"
          >
            {savingJournal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
            <span>Save Journal</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTranscript((s) => !s)}
            aria-label="Toggle live transcript"
            className={`p-2 rounded-lg transition-colors ${
              showTranscript ? 'bg-[#2F5D50] text-white' : 'bg-white/10 hover:bg-white/20 text-white/90'
            }`}
          >
            <ScrollText className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={async () => {
              await endCall();
              onClose();
            }}
            aria-label="Close video conference"
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white/90 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Optional Error Banner */}
      {(errorBanner || cameraError) && (
        <div className="relative z-20 mx-auto mt-3 max-w-lg px-4">
          <div className="flex items-start justify-between gap-3 rounded-xl bg-[#2A1517] border border-[#5B2127] text-[#FCA5A5] px-3.5 py-2.5 text-xs shadow-lg">
            <span>{errorBanner || cameraError}</span>
            <button
              type="button"
              onClick={() => {
                setErrorBanner(null);
                setCameraError(null);
              }}
              className="text-white/70 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* User Local Camera PiP (Bottom-Left or Top-Right desktop) */}
      <div className="absolute right-3 sm:right-5 top-18 z-20 w-28 sm:w-40 aspect-[4/3] rounded-xl overflow-hidden border border-white/20 bg-[#141715] shadow-xl">
        {cameraOn ? (
          <video
            ref={localVideoRef}
            muted
            playsInline
            autoPlay
            className={`w-full h-full object-cover ${appearance.cameraMirror ? 'scale-x-[-1]' : ''}`}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-white/60 gap-1 p-2 text-center">
            <CameraOff className="w-4 h-4" />
            <span className="text-[10px]">Camera off</span>
          </div>
        )}
      </div>

      {/* Collapsible Live Transcript Drawer */}
      {showTranscript && (
        <aside className="fixed sm:absolute right-0 bottom-20 sm:bottom-24 top-14 z-30 w-full sm:w-80 bg-[#121513]/92 border-l border-white/10 text-[#F5F3EE] flex flex-col shadow-2xl">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <span className="text-xs font-medium tracking-wide uppercase text-white/80">
              Conversation History ({messages.length})
            </span>
            <button
              type="button"
              onClick={() => setShowTranscript(false)}
              className="p-1 rounded hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
            {messages.length === 0 && !liveUserDraft && !liveAiDraft && (
              <p className="text-white/55 text-center py-8">
                Speak naturally after starting the call. Your transcript syncs seamlessly with Text and Voice chats.
              </p>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                className={`p-2.5 rounded-xl leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#2F5D50] text-white ml-6'
                    : 'bg-white/10 text-white/95 mr-4'
                }`}
              >
                <p className="text-[10px] opacity-65 mb-0.5">
                  {m.role === 'user' ? 'You' : appearance.displayName || appName}
                </p>
                <p className="whitespace-pre-wrap">{m.content}</p>
              </div>
            ))}
            {(interimUserText || liveUserDraft) && (
              <div className="p-2.5 rounded-xl bg-[#2F5D50]/75 text-white ml-6">
                <p className="text-[10px] opacity-70 mb-0.5">You (live)</p>
                <p>{interimUserText || liveUserDraft}</p>
              </div>
            )}
            {liveAiDraft && (
              <div className="p-2.5 rounded-xl bg-white/15 text-white mr-4">
                <p className="text-[10px] opacity-70 mb-0.5">
                  {appearance.displayName || appName} (speaking)
                </p>
                <p>{liveAiDraft}</p>
              </div>
            )}
            <div ref={transcriptEndRef} />
          </div>
        </aside>
      )}

      {/* Collapsible Customize Studio Drawer */}
      {showCustomize && (
        <aside className="fixed sm:absolute left-0 bottom-20 sm:bottom-24 top-14 z-30 w-full sm:w-88 bg-[#121513]/94 border-r border-white/10 text-[#F5F3EE] flex flex-col shadow-2xl">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <span className="text-xs font-medium tracking-wide uppercase text-white/85">
              Customize Video Companion
            </span>
            <button
              type="button"
              onClick={() => setShowCustomize(false)}
              className="p-1 rounded hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 px-3 py-2 border-b border-white/10 overflow-x-auto text-[11px]">
            {(
              [
                ['avatar', 'Avatar'],
                ['background', 'Studio'],
                ['voice', 'Voice'],
                ['personality', 'Mind'],
                ['sdk', 'GLB/Mixamo'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setCustomTab(id)}
                className={`px-2.5 py-1 rounded-md whitespace-nowrap font-medium ${
                  customTab === id ? 'bg-[#2F5D50] text-white' : 'text-white/65 hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            {customTab === 'avatar' && (
              <>
                <div>
                  <label className="text-white/65 block mb-1.5">Companion Name</label>
                  <input
                    value={appearance.displayName}
                    onChange={(e) => updateAppearance({ displayName: e.target.value })}
                    maxLength={32}
                    className="w-full px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-white focus:outline-none"
                  />
                </div>

                <div>
                  <p className="text-white/65 mb-2">Presets</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {AVATAR_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => updateAppearance({ presetId: p.id, engine: 'procedural', ...p.config })}
                        className={`p-2 rounded-lg text-left border transition-colors ${
                          appearance.presetId === p.id
                            ? 'border-[#6BA894] bg-[#2F5D50]/45'
                            : 'border-white/10 bg-white/5 hover:bg-white/10'
                        }`}
                      >
                        <p className="font-medium text-white">{p.label}</p>
                        <p className="text-[10px] text-white/60 truncate">{p.subtitle}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-white/65 mb-1.5">Skin Tone</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {SKIN_TONES.map((s) => (
                      <button
                        key={s.hex}
                        type="button"
                        title={s.label}
                        onClick={() => updateAppearance({ skinTone: s.hex })}
                        className={`w-7 h-7 rounded-full border-2 ${
                          appearance.skinTone === s.hex ? 'border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: s.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-white/65 mb-1.5">Hair Style</p>
                  <div className="flex flex-wrap gap-1.5">
                    {HAIR_OPTIONS.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => updateAppearance({ hairStyle: h.id })}
                        className={`px-2.5 py-1 rounded-md border ${
                          appearance.hairStyle === h.id
                            ? 'border-[#6BA894] bg-[#2F5D50]/50 text-white'
                            : 'border-white/10 bg-white/5 text-white/75'
                        }`}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-white/65 mb-1.5">Hair Color</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {HAIR_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.label}
                        onClick={() => updateAppearance({ hairColor: c.hex })}
                        className={`w-6 h-6 rounded-full border-2 ${
                          appearance.hairColor === c.hex ? 'border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-white/65 mb-1.5">Eye Color</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {EYE_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.label}
                        onClick={() => updateAppearance({ eyeColor: c.hex })}
                        className={`w-6 h-6 rounded-full border-2 ${
                          appearance.eyeColor === c.hex ? 'border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-white/65 mb-1.5">Outfit &amp; Color</p>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {OUTFIT_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => updateAppearance({ outfitStyle: o.id })}
                        className={`px-2.5 py-1 rounded-md border ${
                          appearance.outfitStyle === o.id
                            ? 'border-[#6BA894] bg-[#2F5D50]/50 text-white'
                            : 'border-white/10 bg-white/5 text-white/75'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {OUTFIT_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.label}
                        onClick={() => updateAppearance({ outfitColor: c.hex })}
                        className={`w-6 h-6 rounded-full border-2 ${
                          appearance.outfitColor === c.hex ? 'border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-white/65 mb-1.5">Accessory</p>
                  <div className="flex flex-wrap gap-1.5">
                    {ACCESSORY_OPTIONS.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => updateAppearance({ accessory: a.id })}
                        className={`px-2.5 py-1 rounded-md border ${
                          appearance.accessory === a.id
                            ? 'border-[#6BA894] bg-[#2F5D50]/50 text-white'
                            : 'border-white/10 bg-white/5 text-white/75'
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between pt-2 border-t border-white/10 cursor-pointer">
                  <span>Auto expressions &amp; gestures</span>
                  <input
                    type="checkbox"
                    checked={appearance.autoGestures}
                    onChange={(e) => updateAppearance({ autoGestures: e.target.checked })}
                    className="accent-[#6BA894]"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Live subtitles</span>
                  <input
                    type="checkbox"
                    checked={appearance.showSubtitles}
                    onChange={(e) => updateAppearance({ showSubtitles: e.target.checked })}
                    className="accent-[#6BA894]"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Mirror local camera</span>
                  <input
                    type="checkbox"
                    checked={appearance.cameraMirror}
                    onChange={(e) => updateAppearance({ cameraMirror: e.target.checked })}
                    className="accent-[#6BA894]"
                  />
                </label>
              </>
            )}

            {customTab === 'background' && (
              <div className="grid grid-cols-2 gap-2">
                {VIDEO_BACKGROUNDS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateAppearance({ backgroundId: preset.id })}
                    className={`rounded-xl overflow-hidden border text-left transition-all ${
                      appearance.backgroundId === preset.id
                        ? 'border-[#6BA894] ring-1 ring-[#6BA894]'
                        : 'border-white/15 hover:border-white/35'
                    }`}
                  >
                    <div className="h-16 w-full" style={{ background: preset.swatchCss }} />
                    <div className="p-2 bg-white/5">
                      <p className="font-medium text-white flex items-center justify-between">
                        {preset.label}
                        {appearance.backgroundId === preset.id && <Check className="w-3 h-3 text-[#6BA894]" />}
                      </p>
                      <p className="text-[10px] text-white/55 truncate">{preset.description}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {customTab === 'voice' && (
              <div className="space-y-3">
                <div>
                  <label className="text-white/65 block mb-1">Gemini Live Voice</label>
                  <select
                    value={selectedVoice}
                    onChange={(e) => setSelectedVoice(e.target.value as TtsVoice)}
                    className="w-full px-3 py-2 rounded-lg bg-white/10 border border-white/15 text-white"
                  >
                    {TTS_VOICES.map((v) => (
                      <option key={v.value} value={v.value} className="text-black">
                        {v.value} — {v.desc}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-white/65 block mb-1">Speaking Tone</label>
                  <select
                    value={selectedTone}
                    onChange={(e) => setSelectedTone(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-white/10 border border-white/15 text-white"
                  >
                    {VOICE_TONES.map((t) => (
                      <option key={t.value} value={t.value} className="text-black">
                        {t.value} — {t.desc}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleSavePreferences}
                  className="w-full py-2 rounded-lg bg-[#2F5D50] hover:bg-[#3A7061] text-white font-medium"
                >
                  Save voice settings
                </button>
                <p className="text-[11px] text-white/55 leading-relaxed">
                  Changes to voice and tone take effect the next time you start or reconnect the call.
                </p>
              </div>
            )}

            {customTab === 'personality' && (
              <div className="space-y-3">
                <div>
                  <label className="text-white/65 block mb-1">Companion Personality</label>
                  <select
                    value={selectedPersonality}
                    onChange={(e) => setSelectedPersonality(e.target.value as PersonalityType)}
                    className="w-full px-3 py-2 rounded-lg bg-white/10 border border-white/15 text-white"
                  >
                    {PERSONALITIES.map((p) => (
                      <option key={p.value} value={p.value} className="text-black">
                        {p.value} — {p.desc}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center justify-between cursor-pointer pt-2 border-t border-white/10">
                  <span>Use approved memories</span>
                  <input
                    type="checkbox"
                    checked={memoryEnabled}
                    onChange={(e) => setMemoryEnabled(e.target.checked)}
                    className="accent-[#6BA894]"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Use recent journal context</span>
                  <input
                    type="checkbox"
                    checked={journalContextEnabled}
                    onChange={(e) => setJournalContextEnabled(e.target.checked)}
                    className="accent-[#6BA894]"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleSavePreferences}
                  className="w-full py-2 rounded-lg bg-[#2F5D50] hover:bg-[#3A7061] text-white font-medium"
                >
                  Save personality &amp; privacy
                </button>
              </div>
            )}

            {customTab === 'sdk' && (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                  <p className="font-medium text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#6BA894]" />
                    100% Free &amp; Open-Source Stack
                  </p>
                  <p className="text-[11px] text-white/65 leading-relaxed">
                    Uses Three.js (MIT), @met4citizen/talkinghead (MIT), @met4citizen/headaudio (MIT AudioWorklet Oculus visemes), and Gemini Live API free tier. Zero paid avatar SDKs.
                  </p>
                  {engineNote && (
                    <p className="text-[10px] text-[#6BA894]">{engineNote}</p>
                  )}
                </div>

                <div>
                  <p className="text-white/65 mb-1.5">Avatar Engine</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateAppearance({ engine: 'procedural' })}
                      className={`p-2 rounded-lg border text-left ${
                        appearance.engine === 'procedural'
                          ? 'border-[#6BA894] bg-[#2F5D50]/50'
                          : 'border-white/10 bg-white/5'
                      }`}
                    >
                      <p className="font-medium">Built-in 3D</p>
                      <p className="text-[10px] text-white/60">Zero downloads</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateAppearance({ engine: 'talkinghead-glb' })}
                      className={`p-2 rounded-lg border text-left ${
                        appearance.engine === 'talkinghead-glb'
                          ? 'border-[#6BA894] bg-[#2F5D50]/50'
                          : 'border-white/10 bg-white/5'
                      }`}
                    >
                      <p className="font-medium">TalkingHead GLB</p>
                      <p className="text-[10px] text-white/60">Custom rigged model</p>
                    </button>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <label className="text-white/65 block">Custom GLB Avatar URL (ARKit/Oculus rig)</label>
                  <input
                    value={appearance.customGlbUrl || ''}
                    onChange={(e) => updateAppearance({ customGlbUrl: e.target.value })}
                    placeholder="https://.../avatar.glb"
                    className="w-full px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-white text-[11px]"
                  />
                  <label className="flex items-center justify-center gap-1.5 w-full py-2 rounded-lg border border-dashed border-white/25 hover:bg-white/10 cursor-pointer text-[11px]">
                    <Upload className="w-3.5 h-3.5" />
                    Load local .glb file (Avaturn / MPFB2 / RPM)
                    <input type="file" accept=".glb,.gltf" onChange={handlePickLocalGlb} className="hidden" />
                  </label>
                </div>

                <div className="space-y-2 pt-2 border-t border-white/10">
                  <label className="text-white/65 block">Mixamo Gesture Animation (.fbx / .glb)</label>
                  <input
                    value={appearance.customAnimationUrl || ''}
                    onChange={(e) => updateAppearance({ customAnimationUrl: e.target.value })}
                    placeholder="https://.../waving.fbx"
                    className="w-full px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-white text-[11px]"
                  />
                  <label className="flex items-center justify-center gap-1.5 w-full py-2 rounded-lg border border-dashed border-white/25 hover:bg-white/10 cursor-pointer text-[11px]">
                    <Upload className="w-3.5 h-3.5" />
                    Load local Mixamo .fbx / .glb animation
                    <input type="file" accept=".fbx,.glb" onChange={handlePickLocalAnim} className="hidden" />
                  </label>
                </div>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Bottom Live Subtitles + Unified Control Dock */}
      <div className="relative z-20 mt-auto flex flex-col items-center gap-2.5 pb-4 sm:pb-5 px-3 pointer-events-none">
        {appearance.showSubtitles && subtitleText && (
          <div className="max-w-2xl px-4 py-2 rounded-xl bg-[#121513]/82 border border-white/12 text-white text-xs sm:text-sm text-center leading-relaxed shadow-lg">
            {subtitleText}
          </div>
        )}

        {/* Quick Gesture Strip (compact, collapsible) */}
        <div className="pointer-events-auto flex items-center gap-1 overflow-x-auto max-w-full px-2 py-1 rounded-xl bg-[#121513]/78 border border-white/10">
          {QUICK_GESTURES.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => triggerManualGesture(g.id)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-white/85 hover:text-white hover:bg-white/15 whitespace-nowrap transition-colors"
            >
              {g.label}
            </button>
          ))}
        </div>

        {/* Main Call Control Bar */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 px-3 py-2 rounded-2xl bg-[#121513]/90 border border-white/14 shadow-2xl">
          {!isCallActive ? (
            <button
              type="button"
              onClick={startCall}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2F5D50] hover:bg-[#3A7061] text-white text-sm font-medium transition-colors"
            >
              <Phone className="w-4 h-4" />
              <span>Start Live Call</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
              title={muted ? 'Unmute microphone' : 'Mute microphone'}
              className={`p-2.5 sm:p-3 rounded-xl transition-colors ${
                muted ? 'bg-[#9F1239] text-white' : 'bg-white/12 hover:bg-white/22 text-white'
              }`}
            >
              {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}

          {/* Speaker + Volume */}
          <div className="relative">
            <button
              type="button"
              onClick={toggleSpeaker}
              onContextMenu={(e) => {
                e.preventDefault();
                setShowVolume((v) => !v);
              }}
              aria-label={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
              title="Toggle speaker"
              className={`p-2.5 sm:p-3 rounded-xl transition-colors ${
                speakerMuted ? 'bg-[#9F1239] text-white' : 'bg-white/12 hover:bg-white/22 text-white'
              }`}
            >
              {speakerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            {showVolume && (
              <div className="absolute bottom-14 left-1/2 -translate-x-1/2 p-2.5 rounded-xl bg-[#121513] border border-white/15">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={speakerMuted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  className="w-24 accent-[#6BA894]"
                />
              </div>
            )}
          </div>

          {/* User Camera Toggle */}
          <button
            type="button"
            onClick={toggleCamera}
            aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
            title={cameraOn ? 'Turn camera off' : 'Turn camera on'}
            className={`p-2.5 sm:p-3 rounded-xl transition-colors ${
              cameraOn ? 'bg-[#2F5D50] text-white' : 'bg-white/12 hover:bg-white/22 text-white'
            }`}
          >
            {cameraOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
          </button>

          {/* Natural Interrupt button when AI is speaking */}
          {callState === 'speaking' && (
            <button
              type="button"
              onClick={handleInterrupt}
              title="Interrupt & speak"
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#B45309] hover:bg-[#D97706] text-white text-xs font-medium transition-colors"
            >
              <Hand className="w-4 h-4" />
              <span className="hidden sm:inline">Interrupt</span>
            </button>
          )}

          {/* Customize Toggle */}
          <button
            type="button"
            onClick={() => setShowCustomize((s) => !s)}
            aria-label="Customize avatar and background"
            title="Customize avatar, voice & studio"
            className={`p-2.5 sm:p-3 rounded-xl transition-colors ${
              showCustomize ? 'bg-[#2F5D50] text-white' : 'bg-white/12 hover:bg-white/22 text-white'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          {/* Mobile Mode Switch to Text */}
          <button
            type="button"
            onClick={async () => {
              const cid = convIdRef.current;
              await endCall();
              onSwitchToText(cid);
              onClose();
            }}
            aria-label="Switch to text chat"
            title="Switch to text chat"
            className="sm:hidden p-2.5 rounded-xl bg-white/12 hover:bg-white/22 text-white transition-colors"
          >
            <MessageSquareText className="w-4 h-4" />
          </button>

          {/* End Call */}
          {isCallActive && (
            <button
              type="button"
              onClick={endCall}
              aria-label="End video call"
              title="End call"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 sm:py-3 rounded-xl bg-[#9F1239] hover:bg-[#BE123C] text-white text-xs font-medium transition-colors"
            >
              <PhoneOff className="w-4 h-4" />
              <span className="hidden sm:inline">End</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
