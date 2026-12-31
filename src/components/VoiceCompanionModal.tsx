import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BookOpen,
  Check,
  Hand,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Pause,
  Pencil,
  Phone,
  PhoneOff,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { auth } from '../lib/firebase';
import {
  addMessage,
  createConversation,
  saveJournal,
  saveJournalRevision,
  updateConversationMeta,
  updateMessageContent,
  upsertMediaItem,
} from '../lib/firestore';
import {
  fetchLiveVoiceInfo,
  generateChatTitle,
  generateJournalFromChat,
  updateJournalFromChat,
} from '../lib/api';
import { uploadUserMedia } from '../lib/mediaStorage';
import { safeId } from '../lib/validation';
import { MOODS, todayISO, TTS_VOICES, VOICE_TONES } from '../lib/constants';
import { LiveVoiceClient, type LiveVoiceState } from '../lib/liveVoiceClient';
import { setLocalVoiceConsent } from './VoiceInputButton';
import type { ChatMessage, Conversation, MoodType, TtsVoice } from '../types';

interface VoiceCompanionModalProps {
  open: boolean;
  conversation: Conversation | null;
  messages: ChatMessage[];
  onClose: () => void;
  onConversationCreated: (conversationId: string) => void;
  onMessagesChanged: (nextMessages: ChatMessage[]) => void;
  onOpenJournal?: (journalId: string) => void;
  onSwitchToText: (conversationId: string | null) => void;
  onSwitchToVideo?: (conversationId: string | null) => void;
  autoStart?: boolean;
}

const STATE_LABELS: Record<LiveVoiceState, string> = {
  idle: 'Ready to talk',
  connecting: 'Connecting to Solis...',
  ready: 'Listening',
  listening: 'Listening',
  processing: 'Processing...',
  speaking: 'Solis is speaking',
  interrupted: 'Interrupted — listening',
  paused: 'Paused',
  reconnecting: 'Reconnecting...',
  ended: 'Conversation ended',
  error: 'Unable to connect',
};

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatTurnTime(value?: unknown): string {
  if (!value) {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  let d: Date | null = null;
  if (typeof value === 'string' || typeof value === 'number') {
    d = new Date(value);
  } else if (typeof value === 'object' && value !== null) {
    if ('toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
      d = (value as { toDate: () => Date }).toDate();
    } else if ('seconds' in value && typeof (value as { seconds?: unknown }).seconds === 'number') {
      d = new Date((value as { seconds: number }).seconds * 1000);
    }
  }
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function VoiceCompanionModal({
  open,
  conversation,
  messages,
  onClose,
  onConversationCreated,
  onMessagesChanged,
  onOpenJournal,
  onSwitchToText,
  onSwitchToVideo,
  autoStart = false,
}: VoiceCompanionModalProps) {
  const { user, profile, settings, saveSettings, appName } = useAuth();
  const { journals, memories, moods, refreshConversations, refreshJournals, refreshMedia } = useData();
  const { showToast } = useToast();

  const [callState, setCallState] = useState<LiveVoiceState>('idle');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [volume, setVolume] = useState(0.92);
  const [showVolume, setShowVolume] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showTranscript, setShowTranscript] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [activeModel, setActiveModel] = useState<string>('gemini-4-live');

  // Voice quick settings (synced with global settings)
  const [selectedVoice, setSelectedVoice] = useState<TtsVoice>(settings.ttsVoice || 'Kore');
  const [selectedTone, setSelectedTone] = useState<string>(settings.voiceTone || 'Warm and gentle');
  const [selectedSpeed, setSelectedSpeed] = useState<number>(settings.voiceSpeed ?? 1.0);
  const [recordAudioOptIn, setRecordAudioOptIn] = useState<boolean>(false);
  const [availableVoices, setAvailableVoices] = useState<
    Array<{ name: string; label: string; desc: string }>
  >(TTS_VOICES.map((v) => ({ name: v.value, label: v.value, desc: v.desc })));

  // Live audio visualizer levels
  const [audioLevels, setAudioLevels] = useState<{ mic: number; ai: number; bars: number[] }>({
    mic: 0,
    ai: 0,
    bars: new Array(18).fill(0.1),
  });

  // Live transcript state
  const [localMessages, setLocalMessages] = useState<ChatMessage[]>(messages);
  const [interimUserText, setInterimUserText] = useState('');
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [liveAiDraft, setLiveAiDraft] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  // Journal generation / update modal
  const [generatingJournal, setGeneratingJournal] = useState(false);
  const [savingJournal, setSavingJournal] = useState(false);
  const [journalModal, setJournalModal] = useState<{
    mode: 'create' | 'update';
    existingJournalId?: string;
    previousTitle?: string;
    previousContent?: string;
    previousMood?: MoodType;
    previousMoodIntensity?: number;
    previousSummary?: string;
    changeSummary?: string;
    title: string;
    content: string;
    summary: string;
    mood: MoodType;
    moodIntensity: number;
    tags: string[];
    date: string;
  } | null>(null);

  // Mutable refs to avoid stale closures in real-time callbacks
  const clientRef = useRef<LiveVoiceClient | null>(null);
  const convIdRef = useRef<string | null>(conversation?.id || null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const userDraftRef = useRef('');
  const aiDraftRef = useRef('');
  const interimUserRef = useRef('');
  const startedAtIsoRef = useRef<string | null>(null);
  const durationRef = useRef(0);
  const titleGeneratedRef = useRef(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const autoStartedRef = useRef(false);
  const persistingRef = useRef<Promise<void>>(Promise.resolve());

  // Sync props when opened
  useEffect(() => {
    if (!open) return;
    convIdRef.current = conversation?.id || null;
    setLocalMessages(messages);
    messagesRef.current = messages;
    titleGeneratedRef.current = Boolean(
      conversation?.title &&
        conversation.title !== 'New reflection' &&
        conversation.title !== 'Voice conversation'
    );
    setSelectedVoice(settings.ttsVoice || 'Kore');
    setSelectedTone(settings.voiceTone || 'Warm and gentle');
    setSelectedSpeed(settings.voiceSpeed ?? 1.0);
  }, [open, conversation, messages, settings.ttsVoice, settings.voiceTone, settings.voiceSpeed]);

  // Query verified Live API voices/availability when modal opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchLiveVoiceInfo()
      .then((info) => {
        if (cancelled) return;
        setActiveModel(info.model);
        if (info.voices?.length) {
          setAvailableVoices(info.voices.map((v) => ({ name: v.name, label: v.label, desc: v.desc })));
        }
        if (!info.configured) {
          setErrorBanner(
            'GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to enable real-time voice calls.'
          );
        }
      })
      .catch(() => {
        // Non-fatal; keep default verified voices list
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Call duration timer
  useEffect(() => {
    const active =
      callState === 'listening' ||
      callState === 'speaking' ||
      callState === 'processing' ||
      callState === 'interrupted' ||
      callState === 'ready';
    if (!active) return;
    const id = window.setInterval(() => {
      durationRef.current += 1;
      setElapsedSec(durationRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [callState]);

  // Auto-scroll live transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [localMessages.length, liveUserDraft, liveAiDraft, interimUserText]);

  const linkedJournal = useMemo(() => {
    if (!conversation?.journalId) return null;
    return journals.find((j) => j.id === conversation.journalId) || null;
  }, [conversation?.journalId, journals]);

  const ensureConversation = useCallback(async (): Promise<string> => {
    if (!user) throw new Error('Not signed in.');
    if (convIdRef.current) {
      // If an existing text conversation switches to voice, mark it mixed
      if (conversation?.sessionMode !== 'voice' && conversation?.sessionMode !== 'mixed') {
        void updateConversationMeta(user.uid, convIdRef.current, {
          sessionMode: messagesRef.current.length > 0 ? 'mixed' : 'voice',
          voiceName: selectedVoice,
          voiceStartedAt: startedAtIsoRef.current || new Date().toISOString(),
        }).catch(() => {});
      }
      return convIdRef.current;
    }
    const nowIso = new Date().toISOString();
    startedAtIsoRef.current = nowIso;
    const newId = await createConversation(user.uid, 'Voice conversation', {
      sessionMode: 'voice',
      voiceStartedAt: nowIso,
      voiceName: selectedVoice,
    });
    convIdRef.current = newId;
    onConversationCreated(newId);
    void refreshConversations();
    return newId;
  }, [user, conversation?.sessionMode, selectedVoice, onConversationCreated, refreshConversations]);

  const enqueuePersistTurn = useCallback(
    (role: 'user' | 'assistant', rawText: string) => {
      const text = rawText.trim();
      if (!text || !user) return;

      persistingRef.current = persistingRef.current
        .then(async () => {
          const convId = await ensureConversation();
          const savedId = await addMessage(user.uid, convId, role, text, true);
          const now = new Date().toISOString();
          const nextMsg: ChatMessage = {
            id: savedId,
            ownerId: user.uid,
            role,
            content: text,
            isVoice: true,
            createdAt: now,
            updatedAt: now,
          };
          const updatedList = [...messagesRef.current, nextMsg];
          messagesRef.current = updatedList;
          setLocalMessages(updatedList);
          onMessagesChanged(updatedList);

          await updateConversationMeta(user.uid, convId, {
            lastMessagePreview: text.slice(0, 200),
            messageCount: updatedList.length,
            voiceName: selectedVoice,
            voiceDurationSec: durationRef.current,
          });

          // Generate a natural AI title once we have the first complete exchange
          if (!titleGeneratedRef.current && updatedList.length >= 2) {
            titleGeneratedRef.current = true;
            void generateChatTitle(
              updatedList.slice(0, 4).map((m) => ({ role: m.role, content: m.content }))
            )
              .then(async (res) => {
                if (res.title) {
                  await updateConversationMeta(user.uid, convId, { title: res.title });
                  await refreshConversations();
                }
              })
              .catch(() => {});
          } else {
            void refreshConversations();
          }
        })
        .catch((err) => {
          console.warn('Failed to persist voice turn:', err);
        });
    },
    [user, ensureConversation, onMessagesChanged, selectedVoice, refreshConversations]
  );

  const flushOpenDrafts = useCallback(() => {
    const pendingUser = (userDraftRef.current || interimUserRef.current).trim();
    const pendingAi = aiDraftRef.current.trim();
    userDraftRef.current = '';
    interimUserRef.current = '';
    aiDraftRef.current = '';
    setLiveUserDraft('');
    setInterimUserText('');
    setLiveAiDraft('');
    if (pendingUser) enqueuePersistTurn('user', pendingUser);
    if (pendingAi) enqueuePersistTurn('assistant', pendingAi);
  }, [enqueuePersistTurn]);

  const startCall = useCallback(async () => {
    if (!user) return;
    setErrorBanner(null);
    setMuted(false);
    setPaused(false);
    durationRef.current = 0;
    setElapsedSec(0);
    startedAtIsoRef.current = new Date().toISOString();
    userDraftRef.current = '';
    aiDraftRef.current = '';
    interimUserRef.current = '';
    setLiveUserDraft('');
    setLiveAiDraft('');
    setInterimUserText('');

    // Save consent once user initiates talking to companion
    if (settings.voiceAccessConsent !== 'granted') {
      setLocalVoiceConsent(user.uid, 'granted');
      void saveSettings({ voiceAccessConsent: 'granted' }).catch(() => {});
    }

    const client = new LiveVoiceClient({
      onStateChange: (next) => {
        setCallState(next);
      },
      onReady: (info) => {
        setActiveModel(info.model);
        void ensureConversation().catch(() => {});
      },
      onInputInterim: (text) => {
        interimUserRef.current = text;
        setInterimUserText(text);
      },
      onInputTranscript: (text) => {
        // When user final transcript arrives, append smoothly
        const combined = userDraftRef.current ? `${userDraftRef.current} ${text}` : text;
        userDraftRef.current = combined.trim();
        interimUserRef.current = '';
        setInterimUserText('');
        setLiveUserDraft(userDraftRef.current);
      },
      onOutputTranscript: (text) => {
        // First assistant chunk finalizes any pending user spoken draft cleanly
        if (userDraftRef.current.trim() || interimUserRef.current.trim()) {
          const toSave = (userDraftRef.current || interimUserRef.current).trim();
          userDraftRef.current = '';
          interimUserRef.current = '';
          setLiveUserDraft('');
          setInterimUserText('');
          if (toSave) enqueuePersistTurn('user', toSave);
        }
        aiDraftRef.current = aiDraftRef.current ? `${aiDraftRef.current}${text}` : text;
        setLiveAiDraft(aiDraftRef.current.trim());
      },
      onInterrupted: () => {
        // Save what Solis already spoke before interruption
        if (aiDraftRef.current.trim()) {
          const partial = aiDraftRef.current.trim();
          aiDraftRef.current = '';
          setLiveAiDraft('');
          enqueuePersistTurn('assistant', partial);
        }
      },
      onTurnComplete: () => {
        flushOpenDrafts();
      },
      onError: (err) => {
        setErrorBanner(err.message);
        if (err.fatal) {
          showToast(err.message, 'error');
        }
      },
      onAudioLevel: (levels) => {
        setAudioLevels(levels);
      },
      onRecordingReady: async (blob) => {
        if (!user || !recordAudioOptIn) return;
        try {
          const mediaId = safeId('med');
          const dateStr = todayISO();
          const mimeType = blob.type || 'audio/webm';
          const uploaded = await uploadUserMedia({
            uid: user.uid,
            mediaId,
            mediaType: 'audio',
            file: blob,
            fileName: `solis-call-${Date.now()}.webm`,
            contentType: mimeType,
          });
          await upsertMediaItem(user.uid, mediaId, {
            type: 'audio',
            title: `Voice conversation (${dateStr})`,
            description: 'Explicitly saved call recording from Solis Voice Companion',
            mimeType: uploaded.contentType || mimeType,
            sizeBytes: uploaded.sizeBytes || blob.size,
            storageUrl: uploaded.storageUrl,
            storagePath: uploaded.storagePath,
            storageProvider: 'cloudinary',
            cloudinaryAssetId: uploaded.cloudinaryAssetId,
            cloudinaryPublicId: uploaded.cloudinaryPublicId,
            cloudinaryResourceType: uploaded.cloudinaryResourceType,
            cloudinaryFormat: uploaded.cloudinaryFormat,
            date: dateStr,
            monthKey: dateStr.slice(0, 7),
            year: Number(dateStr.slice(0, 4)),
            isFavorite: false,
            durationSeconds: durationRef.current,
            processingStatus: 'none',
          });
          void refreshMedia();
          showToast('Voice recording saved to your media library.', 'success');
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : 'Could not save optional call recording.',
            'error'
          );
        }
      },
    });

    clientRef.current = client;

    await client.start({
      getIdToken: async () => {
        const current = auth.currentUser;
        if (!current) throw new Error('Please sign in again to start a voice call.');
        return current.getIdToken();
      },
      conversationId: convIdRef.current || undefined,
      voiceName: selectedVoice,
      voiceSpeed: selectedSpeed,
      voiceTone: selectedTone,
      initialVolume: volume,
      recordUserAudio: recordAudioOptIn,
      context: {
        displayName: profile?.displayName || undefined,
        personality: settings.personality,
        writingStyle: settings.writingStyle,
        language: settings.language,
        customInstructions: settings.customInstructions || undefined,
        appName,
        memories: settings.memoryEnabled
          ? memories.filter((m) => m.approved).slice(0, 20).map((m) => ({
              category: m.category,
              content: m.content,
            }))
          : [],
        recentJournals: settings.journalContextEnabled
          ? journals.slice(0, 6).map((j) => ({
              date: j.date,
              title: j.title,
              mood: j.mood,
              summary: j.summary || j.content.slice(0, 180),
            }))
          : [],
        recentMoods: moods.slice(0, 5).map((m) => ({
          date: m.date,
          mood: m.mood,
          intensity: m.intensity,
        })),
      },
      recentMessages: messagesRef.current.slice(-14).map((m) => ({
        role: m.role,
        content: m.content,
      })),
    });
  }, [
    user,
    settings,
    saveSettings,
    selectedVoice,
    selectedSpeed,
    selectedTone,
    volume,
    recordAudioOptIn,
    profile?.displayName,
    appName,
    memories,
    journals,
    moods,
    ensureConversation,
    enqueuePersistTurn,
    flushOpenDrafts,
    showToast,
    refreshMedia,
  ]);

  const endCall = useCallback(async () => {
    flushOpenDrafts();
    clientRef.current?.stop();
    clientRef.current = null;
    await persistingRef.current;
    if (user && convIdRef.current) {
      await updateConversationMeta(user.uid, convIdRef.current, {
        voiceEndedAt: new Date().toISOString(),
        voiceDurationSec: durationRef.current,
        voiceName: selectedVoice,
      }).catch(() => {});
      void refreshConversations();
    }
  }, [user, flushOpenDrafts, selectedVoice, refreshConversations]);

  // Clean up on modal close / unmount
  useEffect(() => {
    if (!open) {
      autoStartedRef.current = false;
      if (clientRef.current) {
        flushOpenDrafts();
        clientRef.current.stop();
        clientRef.current = null;
      }
      setCallState('idle');
      setErrorBanner(null);
      return;
    }
    if (autoStart && !autoStartedRef.current) {
      autoStartedRef.current = true;
      void startCall();
    }
  }, [open, autoStart, startCall, flushOpenDrafts]);

  useEffect(() => {
    return () => {
      clientRef.current?.stop();
      clientRef.current = null;
    };
  }, []);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    clientRef.current?.setMuted(next);
  };

  const handleTogglePause = () => {
    const next = !paused;
    setPaused(next);
    clientRef.current?.setPaused(next);
  };

  const handleVolumeChange = (next: number) => {
    setVolume(next);
    clientRef.current?.setVolume(next);
  };

  const handleInterrupt = () => {
    clientRef.current?.interruptPlayback(true);
  };

  const handleSwitchToText = async () => {
    await endCall();
    onSwitchToText(convIdRef.current);
    onClose();
  };

  const handleCloseModal = async () => {
    await endCall();
    onClose();
  };

  const handleSaveTranscriptEdit = async (msg: ChatMessage) => {
    const clean = editingText.trim();
    if (!user || !convIdRef.current || !clean) {
      setEditingMsgId(null);
      return;
    }
    try {
      await updateMessageContent(user.uid, convIdRef.current, msg.id, clean);
      const updated = localMessages.map((m) => (m.id === msg.id ? { ...m, content: clean } : m));
      setLocalMessages(updated);
      messagesRef.current = updated;
      onMessagesChanged(updated);
      setEditingMsgId(null);
      showToast('Transcript message updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update transcript.', 'error');
    }
  };

  const handleSaveQuickVoicePrefs = async () => {
    try {
      await saveSettings({
        ttsVoice: selectedVoice,
        voiceTone: selectedTone,
        voiceSpeed: selectedSpeed,
      });
      setShowSettings(false);
      showToast('Voice preferences saved. Restart call to apply voice changes.', 'success');
    } catch {
      showToast('Could not save voice preferences.', 'error');
    }
  };

  const handleTurnIntoJournal = async (forceNew = false) => {
    if (!user) return;
    flushOpenDrafts();
    await persistingRef.current;

    const transcript = messagesRef.current;
    if (transcript.length === 0) {
      showToast('Have a short voice exchange first to turn it into a journal entry.', 'info');
      return;
    }

    setGeneratingJournal(true);
    try {
      if (linkedJournal && !forceNew) {
        const res = await updateJournalFromChat({
          existingJournal: {
            title: linkedJournal.title,
            content: linkedJournal.content,
            summary: linkedJournal.summary,
            mood: linkedJournal.mood,
            moodIntensity: linkedJournal.moodIntensity,
            tags: linkedJournal.tags,
          },
          messages: transcript.map((m) => ({ role: m.role, content: m.content })),
          writingStyle: settings.writingStyle,
          language: settings.language,
        });
        setJournalModal({
          mode: 'update',
          existingJournalId: linkedJournal.id,
          previousTitle: linkedJournal.title,
          previousContent: linkedJournal.content,
          previousMood: linkedJournal.mood,
          previousMoodIntensity: linkedJournal.moodIntensity || 5,
          previousSummary: linkedJournal.summary || '',
          changeSummary: res.changeSummary,
          title: res.title,
          content: res.content,
          summary: res.summary,
          mood: res.mood,
          moodIntensity: res.moodIntensity,
          tags: res.tags,
          date: linkedJournal.date,
        });
      } else {
        const draft = await generateJournalFromChat({
          messages: transcript.map((m) => ({ role: m.role, content: m.content })),
          writingStyle: settings.writingStyle,
          language: settings.language,
          date: todayISO(),
        });
        setJournalModal({
          mode: 'create',
          title: draft.title,
          content: draft.content,
          summary: draft.summary,
          mood: draft.mood,
          moodIntensity: draft.moodIntensity,
          tags: draft.tags,
          date: draft.date,
        });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not prepare journal entry.', 'error');
    } finally {
      setGeneratingJournal(false);
    }
  };

  const handleConfirmSaveJournal = async () => {
    if (!user || !journalModal) return;
    setSavingJournal(true);
    try {
      const convId = await ensureConversation();
      let savedId: string;
      if (journalModal.mode === 'update' && journalModal.existingJournalId) {
        await saveJournalRevision(user.uid, journalModal.existingJournalId, {
          title: journalModal.previousTitle || journalModal.title,
          content: journalModal.previousContent || '',
          summary: journalModal.previousSummary || '',
          mood: journalModal.previousMood || 'neutral',
          moodIntensity: journalModal.previousMoodIntensity || 5,
          note: `Before voice update: ${journalModal.changeSummary || 'Updated from voice call'}`.slice(0, 290),
        });
        savedId = await saveJournal(
          user.uid,
          {
            title: journalModal.title,
            content: journalModal.content,
            summary: journalModal.summary,
            date: journalModal.date,
            mood: journalModal.mood,
            moodIntensity: journalModal.moodIntensity,
            tags: journalModal.tags,
            mediaIds: linkedJournal?.mediaIds || [],
            sourceConversationId: convId,
            isDraft: linkedJournal?.isDraft ?? false,
            isFavorite: linkedJournal?.isFavorite ?? false,
            isMemory: linkedJournal?.isMemory,
          },
          journalModal.existingJournalId
        );
      } else {
        savedId = await saveJournal(user.uid, {
          title: journalModal.title,
          content: journalModal.content,
          summary: journalModal.summary,
          date: journalModal.date,
          mood: journalModal.mood,
          moodIntensity: journalModal.moodIntensity,
          tags: journalModal.tags,
          mediaIds: [],
          sourceConversationId: convId,
          isDraft: false,
          isFavorite: false,
        });
      }
      await updateConversationMeta(user.uid, convId, { journalId: savedId });
      await Promise.all([refreshJournals(), refreshConversations()]);
      setJournalModal(null);
      showToast(
        journalModal.mode === 'update'
          ? 'Journal updated (previous version saved in history).'
          : 'Journal entry saved and linked to this voice call.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save journal entry.', 'error');
    } finally {
      setSavingJournal(false);
    }
  };

  if (!open) return null;

  const isCallActive =
    callState === 'connecting' ||
    callState === 'ready' ||
    callState === 'listening' ||
    callState === 'processing' ||
    callState === 'speaking' ||
    callState === 'interrupted' ||
    callState === 'paused' ||
    callState === 'reconnecting';

  const orbEnergy =
    callState === 'speaking'
      ? 0.25 + audioLevels.ai * 0.95
      : callState === 'listening' && !muted
        ? 0.1 + audioLevels.mic * 0.85
        : callState === 'processing'
          ? 0.35
          : 0;

  const liveCaption =
    callState === 'speaking' && liveAiDraft
      ? liveAiDraft
      : interimUserText || liveUserDraft || '';

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22 }}
        className="fixed inset-0 z-50 flex flex-col bg-[#FAF9F6] dark:bg-[#0D100F] text-[#1C1917] dark:text-[#F3F2EE]"
        role="dialog"
        aria-modal="true"
        aria-label="Live voice conversation with Solis"
      >
        {/* Ambient seasonal glow */}
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden"
          aria-hidden="true"
        >
          <motion.div
            animate={{
              scale: 1 + orbEnergy * 0.35,
              opacity: isCallActive ? 0.24 + orbEnergy * 0.22 : 0.12,
            }}
            transition={{ duration: 0.28, ease: 'easeOut' }}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[38rem] h-[38rem] rounded-full blur-[110px]"
            style={{ backgroundColor: 'var(--solis-accent, #2F5D50)' }}
          />
        </div>

        {/* Top Bar */}
        <header className="relative z-10 flex items-center justify-between gap-3 px-4 sm:px-6 h-16 border-b border-[#E6E2DA]/80 dark:border-[#2A302C]/80 bg-[#FAF9F6]/80 dark:bg-[#0D100F]/80 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 transition-colors"
              style={{
                backgroundColor:
                  callState === 'speaking' || callState === 'listening'
                    ? 'var(--solis-accent, #2F5D50)'
                    : callState === 'error'
                      ? '#9F1239'
                      : '#9EA39C',
              }}
            />
            <div className="min-w-0">
              <p className="font-serif-display text-base sm:text-lg font-medium truncate leading-tight">
                {conversation?.title || `Live voice with ${appName}`}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-[#6E6A63] dark:text-[#9EA39C]">
                {formatClock(elapsedSec)} · {selectedVoice} · {activeModel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {linkedJournal && (
              <button
                type="button"
                onClick={async () => {
                  await endCall();
                  onOpenJournal?.(linkedJournal.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894] text-xs font-medium hover:opacity-90 whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span className="hidden md:inline">View Associated Journal</span>
              </button>
            )}

            <button
              type="button"
              disabled={generatingJournal || (localMessages.length === 0 && !liveUserDraft && !liveAiDraft)}
              onClick={() => void handleTurnIntoJournal(false)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-white text-xs font-medium disabled:opacity-45 hover:opacity-90 whitespace-nowrap"
              style={{ backgroundColor: 'var(--solis-accent, #2F5D50)' }}
            >
              {generatingJournal ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : linkedJournal ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <BookOpen className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {linkedJournal ? 'Update Journal' : 'Turn into Journal'}
              </span>
            </button>

            {onSwitchToVideo && (
              <button
                type="button"
                onClick={async () => {
                  const cid = convIdRef.current;
                  await endCall();
                  onClose();
                  onSwitchToVideo(cid);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] whitespace-nowrap"
              >
                <Video className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Video</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSwitchToText}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] whitespace-nowrap"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Switch to Text</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              aria-label="Voice settings"
              className={`p-2 rounded-lg border transition-colors ${
                showSettings
                  ? 'border-[#2F5D50] bg-[#E6EFEC] dark:bg-[#1C2E28]'
                  : 'border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleCloseModal}
              aria-label="Close voice view"
              className="p-2 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Split Body */}
        <div className="relative z-10 flex-1 flex min-h-0 overflow-hidden">
          {/* Center Voice Sanctuary */}
          <div className="flex-1 flex flex-col items-center justify-center px-6 py-6 relative overflow-y-auto">
            {errorBanner && (
              <div className="mb-6 max-w-md w-full p-3.5 rounded-xl border border-[#FECACA] dark:border-[#5B2127] bg-[#FFF5F5] dark:bg-[#2A1517] text-xs text-[#991B1B] dark:text-[#FCA5A5] leading-relaxed text-center">
                {errorBanner}
              </div>
            )}

            {/* Animated Central Orb */}
            <div className="relative flex items-center justify-center w-64 h-64 sm:w-72 sm:h-72 mb-6">
              {/* Outer pulse ring 1 */}
              <motion.div
                animate={{
                  scale:
                    callState === 'speaking'
                      ? 1.08 + audioLevels.ai * 0.45
                      : callState === 'listening' && !muted
                        ? 1.04 + audioLevels.mic * 0.35
                        : callState === 'processing' || callState === 'connecting'
                          ? [1, 1.12, 1]
                          : 1,
                  opacity: isCallActive && !paused ? 0.25 + orbEnergy * 0.35 : 0.08,
                }}
                transition={
                  callState === 'processing' || callState === 'connecting'
                    ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
                    : { duration: 0.14, ease: 'easeOut' }
                }
                className="absolute inset-4 rounded-full border"
                style={{ borderColor: 'var(--solis-accent, #2F5D50)' }}
              />

              {/* Outer pulse ring 2 */}
              <motion.div
                animate={{
                  scale:
                    callState === 'speaking'
                      ? 1.14 + audioLevels.ai * 0.62
                      : callState === 'listening' && !muted
                        ? 1.08 + audioLevels.mic * 0.48
                        : 1,
                  opacity: isCallActive && !paused ? 0.12 + orbEnergy * 0.24 : 0.04,
                }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="absolute inset-0 rounded-full border"
                style={{ borderColor: 'var(--solis-accent, #2F5D50)' }}
              />

              {/* Core Solis Orb */}
              <motion.button
                type="button"
                onClick={() => {
                  if (callState === 'speaking') {
                    handleInterrupt();
                  } else if (!isCallActive) {
                    void startCall();
                  }
                }}
                aria-label={
                  callState === 'speaking'
                    ? 'Tap to interrupt Solis'
                    : isCallActive
                      ? STATE_LABELS[callState]
                      : 'Tap to start live voice conversation'
                }
                animate={{
                  scale:
                    callState === 'speaking'
                      ? 1 + audioLevels.ai * 0.18
                      : callState === 'listening' && !muted
                        ? 1 + audioLevels.mic * 0.12
                        : callState === 'processing'
                          ? [0.98, 1.04, 0.98]
                          : 1,
                }}
                transition={
                  callState === 'processing'
                    ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
                    : { duration: 0.12, ease: 'easeOut' }
                }
                className="relative w-44 h-44 sm:w-52 sm:h-52 rounded-full shadow-2xl flex items-center justify-center focus:outline-none cursor-pointer"
                style={{
                  background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.45) 0%, var(--solis-accent, #2F5D50) 56%, #162B25 100%)`,
                  opacity: paused ? 0.55 : 1,
                }}
              >
                <div className="absolute inset-3 rounded-full bg-white/10 backdrop-blur-[2px]" />
                {callState === 'connecting' || callState === 'reconnecting' ? (
                  <Loader2 className="w-8 h-8 text-white animate-spin relative z-10" />
                ) : muted && isCallActive ? (
                  <MicOff className="w-8 h-8 text-white/90 relative z-10" />
                ) : paused ? (
                  <Pause className="w-8 h-8 text-white/90 relative z-10" />
                ) : callState === 'speaking' ? (
                  <Volume2 className="w-8 h-8 text-white/95 relative z-10" />
                ) : (
                  <Mic className="w-8 h-8 text-white/95 relative z-10" />
                )}
              </motion.button>
            </div>

            {/* Live Waveform Bars */}
            <div className="flex items-center justify-center gap-1 h-9 mb-3" aria-hidden="true">
              {audioLevels.bars.map((val, idx) => (
                <motion.span
                  key={idx}
                  animate={{
                    height: isCallActive && !paused ? Math.max(5, Math.round(val * 34)) : 5,
                    opacity: isCallActive && !paused ? 0.45 + val * 0.55 : 0.25,
                  }}
                  transition={{ duration: 0.08 }}
                  className="w-1 rounded-full"
                  style={{ backgroundColor: 'var(--solis-accent, #2F5D50)' }}
                />
              ))}
            </div>

            {/* Status Headline */}
            <p className="font-serif-display text-2xl sm:text-3xl font-normal tracking-tight text-center">
              {STATE_LABELS[callState]}
            </p>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-1.5 text-center max-w-sm">
              {!isCallActive
                ? 'Tap the orb or Start Call to speak naturally—no need to press send.'
                : callState === 'speaking'
                  ? 'Speak anytime to interrupt naturally.'
                  : muted
                    ? 'Microphone is muted. Unmute when you’re ready.'
                    : paused
                      ? 'Call paused. Resume to continue speaking.'
                      : 'Speak freely. Solis listens and replies in real time.'}
            </p>

            {/* Live Caption */}
            {liveCaption && (
              <div className="mt-5 max-w-lg px-4 py-2.5 rounded-2xl bg-white/75 dark:bg-[#161917]/75 border border-[#E6E2DA] dark:border-[#2A302C] text-sm text-center leading-relaxed backdrop-blur-sm">
                <span className="text-[11px] uppercase tracking-wide text-[#6E6A63] dark:text-[#9EA39C] block mb-0.5">
                  {callState === 'speaking' && liveAiDraft ? appName : 'You'}
                </span>
                <p className={interimUserText && callState !== 'speaking' ? 'italic opacity-80' : ''}>
                  {liveCaption}
                </p>
              </div>
            )}

            {/* Quick Voice Settings Popover */}
            {showSettings && (
              <div className="mt-6 w-full max-w-md rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 shadow-lg space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif-display text-base font-medium">Voice quick settings</h3>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    className="p-1 text-[#6E6A63] hover:text-[#1C1917]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-[#6E6A63] block mb-1">Voice</label>
                    <select
                      value={selectedVoice}
                      onChange={(e) => setSelectedVoice(e.target.value as TtsVoice)}
                      className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513]"
                    >
                      {availableVoices.map((v) => (
                        <option key={v.name} value={v.name}>
                          {v.label} — {v.desc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[#6E6A63] block mb-1">Conversation tone</label>
                    <select
                      value={selectedTone}
                      onChange={(e) => setSelectedTone(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513]"
                    >
                      {VOICE_TONES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.value}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="text-xs">
                  <div className="flex justify-between mb-1">
                    <span className="text-[#6E6A63]">Speaking pace</span>
                    <span className="font-mono tabular-nums">{selectedSpeed.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.25}
                    step={0.05}
                    value={selectedSpeed}
                    onChange={(e) => setSelectedSpeed(Number(e.target.value))}
                    className="w-full accent-[#2F5D50]"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recordAudioOptIn}
                    onChange={(e) => setRecordAudioOptIn(e.target.checked)}
                    className="mt-0.5 accent-[#2F5D50]"
                  />
                  <span className="text-[#6E6A63] dark:text-[#9EA39C]">
                    Save my microphone audio to Media library when this call ends (off by default—only the transcript is saved otherwise).
                  </span>
                </label>

                <div className="flex justify-end gap-2 pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C]">
                  <button
                    type="button"
                    onClick={handleSaveQuickVoicePrefs}
                    className="px-4 py-1.5 rounded-xl bg-[#2F5D50] text-white text-xs font-medium"
                  >
                    Save defaults
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Live Transcript Panel */}
          {showTranscript && (
            <aside className="hidden lg:flex flex-col w-96 border-l border-[#E6E2DA] dark:border-[#2A302C] bg-white/80 dark:bg-[#131715]/90 backdrop-blur-md">
              <div className="px-4 py-3 border-b border-[#E6E2DA] dark:border-[#2A302C] flex items-center justify-between">
                <h3 className="font-serif-display text-sm font-medium">Live transcript</h3>
                <span className="text-[11px] font-mono tabular-nums text-[#6E6A63]">
                  {localMessages.length} turns
                </span>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 text-xs">
                {localMessages.length === 0 && !liveUserDraft && !interimUserText && !liveAiDraft ? (
                  <p className="text-[#6E6A63] dark:text-[#9EA39C] text-center py-8 leading-relaxed">
                    Your live spoken transcript will appear here as you talk. Every turn is saved privately inside this conversation.
                  </p>
                ) : (
                  <>
                    {localMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl p-3 border group ${
                          m.role === 'user'
                            ? 'bg-[#E6EFEC]/60 dark:bg-[#1C2E28]/60 border-[#2F5D50]/20 ml-4'
                            : 'bg-[#FAF9F6] dark:bg-[#161917] border-[#E6E2DA] dark:border-[#2A302C] mr-4'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1 text-[10px] text-[#6E6A63] dark:text-[#9EA39C]">
                          <span className="font-medium uppercase tracking-wide">
                            {m.role === 'user' ? 'You' : appName}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono tabular-nums">{formatTurnTime(m.createdAt)}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsgId(m.id);
                                setEditingText(m.content);
                              }}
                              aria-label="Edit transcript message"
                              className="opacity-0 group-hover:opacity-100 hover:text-[#2F5D50] transition-opacity"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {editingMsgId === m.id ? (
                          <div className="space-y-2 mt-1">
                            <textarea
                              rows={3}
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              className="w-full p-2 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#0D100F] text-xs"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingMsgId(null)}
                                className="px-2 py-1 rounded text-[11px] text-[#6E6A63]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveTranscriptEdit(m)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#2F5D50] text-white text-[11px]"
                              >
                                <Check className="w-3 h-3" /> Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="leading-relaxed whitespace-pre-wrap">{m.content}</p>
                        )}
                      </div>
                    ))}

                    {(liveUserDraft || interimUserText) && (
                      <div className="rounded-xl p-3 border border-dashed border-[#2F5D50]/40 bg-[#E6EFEC]/40 dark:bg-[#1C2E28]/35 ml-4">
                        <span className="text-[10px] font-medium uppercase tracking-wide text-[#2F5D50] dark:text-[#6BA894] block mb-1">
                          You · speaking...
                        </span>
                        <p className="italic leading-relaxed">
                          {liveUserDraft || interimUserText}
                        </p>
                      </div>
                    )}

                    {liveAiDraft && (
                      <div className="rounded-xl p-3 border border-dashed border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#161917] mr-4">
                        <span className="text-[10px] font-medium uppercase tracking-wide text-[#6E6A63] block mb-1">
                          {appName} · speaking...
                        </span>
                        <p className="leading-relaxed">{liveAiDraft}</p>
                      </div>
                    )}
                    <div ref={transcriptEndRef} />
                  </>
                )}
              </div>
            </aside>
          )}
        </div>

        {/* Bottom Control Dock */}
        <footer className="relative z-10 px-4 py-5 border-t border-[#E6E2DA]/80 dark:border-[#2A302C]/80 bg-[#FAF9F6]/85 dark:bg-[#0D100F]/85 backdrop-blur-md shrink-0">
          <div className="max-w-xl mx-auto flex items-center justify-center gap-3 sm:gap-5 relative">
            {/* Volume Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowVolume((v) => !v)}
                aria-label="Output volume"
                className="w-11 h-11 rounded-full border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] flex items-center justify-center hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors"
              >
                {volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>
              {showVolume && (
                <div className="absolute bottom-14 left-1/2 -translate-x-1/2 p-3 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] shadow-lg flex items-center gap-2 w-40">
                  <VolumeX className="w-3.5 h-3.5 text-[#6E6A63] shrink-0" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    className="w-full accent-[#2F5D50]"
                  />
                  <Volume2 className="w-3.5 h-3.5 text-[#6E6A63] shrink-0" />
                </div>
              )}
            </div>

            {/* Mute Mic */}
            <button
              type="button"
              disabled={!isCallActive}
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
              title={muted ? 'Unmute microphone' : 'Mute microphone'}
              className={`w-12 h-12 rounded-full border flex items-center justify-center transition-colors disabled:opacity-40 ${
                muted
                  ? 'bg-[#9F1239]/12 border-[#9F1239]/40 text-[#9F1239]'
                  : 'border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
              }`}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {/* Primary Start / End Call */}
            {isCallActive ? (
              <button
                type="button"
                onClick={() => void endCall()}
                aria-label="End voice conversation"
                title="End conversation"
                className="w-16 h-16 rounded-full bg-[#9F1239] hover:bg-[#881337] text-white shadow-lg flex items-center justify-center transition-colors"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startCall()}
                aria-label="Start live voice conversation"
                title="Start live voice call"
                className="w-16 h-16 rounded-full text-white shadow-lg flex items-center justify-center hover:opacity-92 transition-opacity"
                style={{ backgroundColor: 'var(--solis-accent, #2F5D50)' }}
              >
                <Phone className="w-6 h-6" />
              </button>
            )}

            {/* Pause / Resume */}
            <button
              type="button"
              disabled={!isCallActive}
              onClick={handleTogglePause}
              aria-label={paused ? 'Resume conversation' : 'Pause conversation'}
              title={paused ? 'Resume' : 'Pause'}
              className={`w-12 h-12 rounded-full border flex items-center justify-center transition-colors disabled:opacity-40 ${
                paused
                  ? 'bg-[#E6EFEC] dark:bg-[#1C2E28] border-[#2F5D50] text-[#2F5D50] dark:text-[#6BA894]'
                  : 'border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
              }`}
            >
              {paused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
            </button>

            {/* Interrupt while speaking OR Toggle Transcript */}
            {callState === 'speaking' ? (
              <button
                type="button"
                onClick={handleInterrupt}
                aria-label="Interrupt Solis"
                title="Interrupt Solis"
                className="w-11 h-11 rounded-full border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] flex items-center justify-center hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
              >
                <Hand className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowTranscript((v) => !v)}
                aria-label="Toggle transcript"
                title="Toggle transcript"
                className="hidden lg:flex w-11 h-11 rounded-full border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] items-center justify-center hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
              >
                <MessageSquareText className="w-4 h-4" />
              </button>
            )}
          </div>
        </footer>

        {/* Turn into Journal / Update Journal Review Modal */}
        {journalModal && (
          <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-4 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-serif-display text-xl font-medium">
                    {journalModal.mode === 'update'
                      ? 'Update linked journal entry'
                      : 'Review journal entry from voice call'}
                  </h3>
                  <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
                    {journalModal.mode === 'update'
                      ? journalModal.changeSummary || 'Your previous version will be saved in revision history.'
                      : 'Grounded strictly in your spoken conversation. Edit anything before saving.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setJournalModal(null)}
                  className="p-1.5 rounded-lg text-[#6E6A63] hover:bg-[#F2F0EB]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#6E6A63] block mb-1">Title</label>
                  <input
                    value={journalModal.title}
                    onChange={(e) => setJournalModal((p) => (p ? { ...p, title: e.target.value } : p))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#6E6A63] block mb-1">Mood</label>
                  <select
                    value={journalModal.mood}
                    onChange={(e) =>
                      setJournalModal((p) => (p ? { ...p, mood: e.target.value as MoodType } : p))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
                  >
                    {MOODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs text-[#6E6A63] block mb-1">Journal entry</label>
                <textarea
                  rows={10}
                  value={journalModal.content}
                  onChange={(e) =>
                    setJournalModal((p) => (p ? { ...p, content: e.target.value } : p))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E6E2DA] dark:border-[#2A302C]">
                {journalModal.mode === 'update' ? (
                  <button
                    type="button"
                    disabled={generatingJournal || savingJournal}
                    onClick={() => void handleTurnIntoJournal(true)}
                    className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                  >
                    Create New Journal instead
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setJournalModal(null)}
                    className="px-4 py-2 rounded-xl text-xs text-[#6E6A63] hover:bg-[#F2F0EB]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingJournal}
                    onClick={() => void handleConfirmSaveJournal()}
                    className="px-5 py-2 rounded-xl text-white text-xs font-medium disabled:opacity-60"
                    style={{ backgroundColor: 'var(--solis-accent, #2F5D50)' }}
                  >
                    {savingJournal
                      ? 'Saving...'
                      : journalModal.mode === 'update'
                        ? 'Update Journal'
                        : 'Save Journal'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
