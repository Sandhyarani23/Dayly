import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Plus,
  Send,
  Trash2,
  Pencil,
  Check,
  X,
  Copy,
  RotateCcw,
  BookOpen,
  Brain,
  Search,
  Volume2,
  Loader2,
  PanelRightOpen,
  PanelRightClose,
  Square,
  Paperclip,
  FileText,
  Film,
  Image as ImageIcon,
  SlidersHorizontal,
  History,
  Save,
  Palette,
  Bookmark,
  RefreshCw,
  Sparkles,
  Phone,
  Video,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import {
  addMessage,
  applyThemeToAllConversations,
  createConversation,
  deleteConversation,
  deleteMemory,
  deleteMessage,
  listMessages,
  saveJournal,
  saveJournalRevision,
  saveMemory,
  updateConversationMeta,
  updateMediaItemFields,
  updateMessageContent,
  upsertMediaItem,
} from '../lib/firestore';
import {
  extractMemoriesFromChat,
  generateChatTitle,
  generateJournalFromChat,
  getAvatarCapability,
  getMediaStorageStatus,
  streamCompanionChat,
  synthesizeSpeech,
  updateJournalFromChat,
} from '../lib/api';
import { parseChatThemeJson, serializeChatTheme } from '../lib/chatThemes';
import { ChatThemeModal } from '../components/ChatThemeModal';
import { SendToVaultButton } from '../components/vault/SendToVaultButton';
import { uploadUserMedia } from '../lib/mediaStorage';
import { safeId } from '../lib/validation';
import {
  ASSETS,
  formatBytes,
  LANGUAGES,
  MEMORY_CATEGORIES,
  MOODS,
  PERSONALITIES,
  RESPONSE_LENGTHS,
  todayISO,
  TTS_VOICES,
  WRITING_STYLES,
} from '../lib/constants';
import { SafeImage } from '../components/SafeImage';
import {
  getSavedVoiceConsent,
  setLocalVoiceConsent,
  VoiceInputButton,
} from '../components/VoiceInputButton';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { VoiceCompanionModal } from '../components/VoiceCompanionModal';
import { VideoConferenceModal } from '../components/video/VideoConferenceModal';
import type {
  AvatarCapability,
  ChatAttachmentKind,
  ChatMessage,
  ChatThemeConfig,
  MemoryCategory,
  MoodType,
  PersonalityType,
  ResponseLengthType,
  TtsVoice,
  VoiceAccessConsent,
  WritingStyleType,
} from '../types';

interface CompanionPageProps {
  initialPrompt?: string;
  onConsumePrompt?: () => void;
  onOpenJournal?: (journalId: string) => void;
  onOpenMemories?: () => void;
  externalConvId?: string | null;
  onSelectConvId?: (id: string | null) => void;
  openVoiceOnMount?: boolean;
  onConsumeOpenVoice?: () => void;
  openVideoOnMount?: boolean;
  onConsumeOpenVideo?: () => void;
}

export function CompanionPage({
  initialPrompt,
  onConsumePrompt,
  onOpenJournal,
  onOpenMemories,
  externalConvId,
  onSelectConvId,
  openVoiceOnMount,
  onConsumeOpenVoice,
  openVideoOnMount,
  onConsumeOpenVideo,
}: CompanionPageProps) {
  const { user, profile, settings, saveSettings, appName } = useAuth();
  const {
    conversations,
    memories,
    journals,
    moods,
    media,
    refreshConversations,
    refreshMemories,
    refreshJournals,
    refreshMedia,
  } = useData();
  const { showToast } = useToast();

  const [activeConvIdState, setActiveConvIdState] = useState<string | null>(externalConvId ?? null);
  const activeConvId = externalConvId !== undefined ? externalConvId : activeConvIdState;
  const setActiveConvId = (id: string | null) => {
    setActiveConvIdState(id);
    onSelectConvId?.(id);
  };
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [searchChat, setSearchChat] = useState('');
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceAutoStart, setVoiceAutoStart] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [videoAutoStart, setVideoAutoStart] = useState(false);
  const [suggestUpdateBanner, setSuggestUpdateBanner] = useState(false);
  const [updatingExistingJournal, setUpdatingExistingJournal] = useState(false);
  const [journalUpdatePreview, setJournalUpdatePreview] = useState<{
    journalId: string;
    previousTitle: string;
    previousContent: string;
    previousMood: MoodType;
    previousMoodIntensity: number;
    previousSummary: string;
    updatedTitle: string;
    updatedContent: string;
    updatedSummary: string;
    updatedMood: MoodType;
    updatedMoodIntensity: number;
    updatedTags: string[];
    changeSummary: string;
  } | null>(null);
  const [savingJournalUpdate, setSavingJournalUpdate] = useState(false);
  const [diffViewMode, setDiffViewMode] = useState<'side' | 'prev' | 'next'>('side');

  // Attachment state (image, video, or document)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<{
    file: File;
    kind: ChatAttachmentKind;
    mimeType: string;
    previewUrl?: string;
  } | null>(null);
  const [cloudinaryReady, setCloudinaryReady] = useState(false);
  const uploadedMediaIdByUrlRef = useRef<Map<string, string>>(new Map());

  // Rename / Delete conversation
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Message editing
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');

  // TTS playback
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Right side drawer (Memory or Companion Preferences)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'memory' | 'preferences'>('memory');
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryCat, setNewMemoryCat] = useState<MemoryCategory>('fact');
  const [extractingMemories, setExtractingMemories] = useState(false);
  const [candidateMemories, setCandidateMemories] = useState<Array<{ category: string; content: string }>>([]);

  // Live Companion Preferences form state
  const [prefPersonality, setPrefPersonality] = useState<PersonalityType>(settings.personality);
  const [prefWritingStyle, setPrefWritingStyle] = useState<WritingStyleType>(settings.writingStyle);
  const [prefResponseLength, setPrefResponseLength] = useState<ResponseLengthType>(
    settings.responseLength || 'balanced'
  );
  const [prefCustomInstructions, setPrefCustomInstructions] = useState(settings.customInstructions || '');
  const [prefLanguage, setPrefLanguage] = useState(settings.language || 'English');
  const [prefVoice, setPrefVoice] = useState<TtsVoice>(settings.ttsVoice || 'Kore');
  const [prefAutoSpeak, setPrefAutoSpeak] = useState(Boolean(settings.autoSpeakReplies));
  const [prefVoiceConsent, setPrefVoiceConsent] = useState<VoiceAccessConsent>(
    getSavedVoiceConsent(user?.uid, settings.voiceAccessConsent)
  );
  const [prefMemoryEnabled, setPrefMemoryEnabled] = useState(settings.memoryEnabled);
  const [prefJournalContextEnabled, setPrefJournalContextEnabled] = useState(settings.journalContextEnabled);
  const [savingCompanionPrefs, setSavingCompanionPrefs] = useState(false);

  // Convert-to-journal modal
  const [generatingJournal, setGeneratingJournal] = useState(false);
  const [journalDraft, setJournalDraft] = useState<{
    title: string;
    content: string;
    summary: string;
    mood: MoodType;
    moodIntensity: number;
    tags: string[];
    date: string;
    mediaIds: string[];
    attachments: Array<{ id: string; url: string; title: string; type: 'photo' | 'video' }>;
  } | null>(null);
  const [savingJournalDraft, setSavingJournalDraft] = useState(false);

  // Modular Avatar capability descriptor
  const [avatarInfo, setAvatarInfo] = useState<AvatarCapability | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPrefPersonality(settings.personality);
    setPrefWritingStyle(settings.writingStyle);
    setPrefResponseLength(settings.responseLength || 'balanced');
    setPrefCustomInstructions(settings.customInstructions || '');
    setPrefLanguage(settings.language || 'English');
    setPrefVoice(settings.ttsVoice || 'Kore');
    setPrefAutoSpeak(Boolean(settings.autoSpeakReplies));
    setPrefVoiceConsent(getSavedVoiceConsent(user?.uid, settings.voiceAccessConsent));
    setPrefMemoryEnabled(settings.memoryEnabled);
    setPrefJournalContextEnabled(settings.journalContextEnabled);
  }, [settings, user?.uid]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    getMediaStorageStatus()
      .then((s) => {
        if (!cancelled) setCloudinaryReady(Boolean(s.configured));
      })
      .catch(() => {
        if (!cancelled) setCloudinaryReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    return () => {
      if (pendingAttachment?.previewUrl) {
        URL.revokeObjectURL(pendingAttachment.previewUrl);
      }
    };
  }, [pendingAttachment]);

  useEffect(() => {
    if (initialPrompt) {
      setInput(initialPrompt);
      onConsumePrompt?.();
    }
  }, [initialPrompt, onConsumePrompt]);

  useEffect(() => {
    if (openVoiceOnMount) {
      setVoiceAutoStart(true);
      setVoiceModalOpen(true);
      onConsumeOpenVoice?.();
    }
  }, [openVoiceOnMount, onConsumeOpenVoice]);

  useEffect(() => {
    if (openVideoOnMount) {
      setVideoAutoStart(true);
      setVideoModalOpen(true);
      onConsumeOpenVideo?.();
    }
  }, [openVideoOnMount, onConsumeOpenVideo]);

  useEffect(() => {
    if (externalConvId === undefined && conversations.length > 0 && !activeConvId) {
      setActiveConvIdState(conversations[0].id);
    }
  }, [conversations, activeConvId, externalConvId]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  const linkedJournal = useMemo(() => {
    if (!activeConv) return null;
    if (activeConv.journalId) {
      const exact = journals.find((j) => j.id === activeConv.journalId);
      if (exact) return exact;
    }
    return journals.find((j) => j.sourceConversationId === activeConv.id) || null;
  }, [activeConv, journals]);

  const activeChatTheme = useMemo(
    () => parseChatThemeJson(activeConv?.chatThemeJson),
    [activeConv?.chatThemeJson]
  );

  useEffect(() => {
    if (!user || !activeConvId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingMsgs(true);
    listMessages(user.uid, activeConvId)
      .then((list) => {
        if (!cancelled) setMessages(list);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Could not load conversation.', 'error');
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, activeConvId, showToast]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText]);

  useEffect(() => {
    if (!drawerOpen || avatarInfo) return;
    getAvatarCapability()
      .then(setAvatarInfo)
      .catch(() => {});
  }, [drawerOpen, avatarInfo]);

  const filteredConversations = useMemo(() => {
    const q = searchChat.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.lastMessagePreview || '').toLowerCase().includes(q)
    );
  }, [conversations, searchChat]);

  const approvedMemories = useMemo(() => memories.filter((m) => m.approved), [memories]);

  const buildContextPayload = () => ({
    displayName: profile?.displayName,
    personality: prefPersonality,
    writingStyle: prefWritingStyle,
    responseLength: prefResponseLength,
    customInstructions: prefCustomInstructions.trim() || undefined,
    language: prefLanguage,
    appName,
    memories: prefMemoryEnabled
      ? approvedMemories.slice(0, 25).map((m) => ({ category: m.category, content: m.content }))
      : [],
    recentJournals: prefJournalContextEnabled
      ? journals.slice(0, 8).map((j) => ({
          date: j.date,
          title: j.title,
          mood: j.mood,
          summary: j.summary || j.content.slice(0, 240),
        }))
      : [],
    recentMoods: moods.slice(0, 7).map((m) => ({ date: m.date, mood: m.mood, intensity: m.intensity })),
  });

  const handleSaveCompanionPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCompanionPrefs(true);
    try {
      setLocalVoiceConsent(user?.uid, prefVoiceConsent);
      await saveSettings({
        personality: prefPersonality,
        writingStyle: prefWritingStyle,
        responseLength: prefResponseLength,
        customInstructions: prefCustomInstructions.trim(),
        language: prefLanguage,
        ttsVoice: prefVoice,
        voiceAccessConsent: prefVoiceConsent,
        autoSpeakReplies: prefAutoSpeak,
        memoryEnabled: prefMemoryEnabled,
        journalContextEnabled: prefJournalContextEnabled,
      });
      showToast('Companion preferences saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save companion preferences.', 'error');
    } finally {
      setSavingCompanionPrefs(false);
    }
  };

  const handlePickAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const MAX_BYTES = 35 * 1024 * 1024;
    if (file.size <= 0 || file.size > MAX_BYTES) {
      showToast('Please choose a file between 1 byte and 35 MB.', 'error');
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const cleanedMime = (file.type || '').split(';')[0].trim().toLowerCase();
    const isImage = cleanedMime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'].includes(ext);
    const isVideo = cleanedMime.startsWith('video/') || ['mp4', 'm4v', 'webm', 'mov', 'mkv', 'ogg'].includes(ext);
    const isDoc =
      cleanedMime === 'application/pdf' ||
      ['text/plain', 'text/markdown', 'text/csv', 'application/json'].includes(cleanedMime) ||
      ['pdf', 'txt', 'md', 'csv', 'json'].includes(ext);

    if (!isImage && !isVideo && !isDoc) {
      showToast('Supported files: images, videos, PDF, TXT, MD, CSV, or JSON documents.', 'error');
      return;
    }

    const kind: ChatAttachmentKind = isImage ? 'image' : isVideo ? 'video' : 'document';
    const mimeType =
      cleanedMime ||
      (ext === 'pdf'
        ? 'application/pdf'
        : ext === 'md'
          ? 'text/markdown'
          : ext === 'csv'
            ? 'text/csv'
            : ext === 'json'
              ? 'application/json'
              : ext === 'txt'
                ? 'text/plain'
                : isImage
                  ? `image/${ext === 'jpg' ? 'jpeg' : ext}`
                  : `video/${ext}`);

    if (pendingAttachment?.previewUrl) {
      URL.revokeObjectURL(pendingAttachment.previewUrl);
    }

    setPendingAttachment({
      file,
      kind,
      mimeType,
      previewUrl: isImage || isVideo ? URL.createObjectURL(file) : undefined,
    });
  };

  const clearPendingAttachment = () => {
    if (pendingAttachment?.previewUrl) {
      URL.revokeObjectURL(pendingAttachment.previewUrl);
    }
    setPendingAttachment(null);
  };

  const handleNewChat = async () => {
    if (!user) return;
    try {
      const id = await createConversation(user.uid, 'New reflection');
      await refreshConversations();
      setActiveConvId(id);
      setMessages([]);
      setMobileHistoryOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start a new chat.', 'error');
    }
  };

  const runStreamTurn = async (
    convId: string,
    historyForAi: Array<{ role: 'user' | 'assistant'; content: string }>,
    attachmentFile?: File
  ) => {
    if (!user) return;
    setStreaming(true);
    setStreamingText('');
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const reply = await streamCompanionChat({
        messages: historyForAi,
        context: buildContextPayload(),
        attachment: attachmentFile,
        signal: controller.signal,
        onDelta: (chunk) => setStreamingText((prev) => prev + chunk),
      });

      const finalText = reply.trim() || 'I am here with you. Could you share a little more?';
      const msgId = await addMessage(user.uid, convId, 'assistant', finalText);
      const updatedCount = historyForAi.length + 1;

      await updateConversationMeta(user.uid, convId, {
        lastMessagePreview: finalText.slice(0, 200),
        messageCount: updatedCount,
      });

      const newAssistantMsg: ChatMessage = {
        id: msgId,
        ownerId: user.uid,
        role: 'assistant',
        content: finalText,
      };
      setMessages((prev) => [...prev, newAssistantMsg]);
      refreshConversations().catch(() => {});

      // Auto-generate a meaningful chat title after the first exchange
      if (historyForAi.length <= 2) {
        generateChatTitle([...historyForAi, { role: 'assistant', content: finalText }])
          .then(async (res) => {
            if (res.title && user) {
              await updateConversationMeta(user.uid, convId, { title: res.title });
              await refreshConversations();
            }
          })
          .catch(() => {});
      }

      // Gently offer updating linked journal if user requested journal edits in this chat
      const lastUserText = (historyForAi[historyForAi.length - 1]?.content || '').toLowerCase();
      if (
        (activeConv?.journalId || journals.some((j) => j.sourceConversationId === convId)) &&
        /\b(update|edit|add to|change|revise|rewrite)\b.*\b(journal|entry|diary)\b/.test(lastUserText)
      ) {
        setSuggestUpdateBanner(true);
      }

      if (prefAutoSpeak) {
        void handleSpeak(newAssistantMsg);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        showToast('Response stopped.', 'info');
      } else {
        showToast(err instanceof Error ? err.message : 'Unable to reach AI companion.', 'error');
      }
    } finally {
      setStreaming(false);
      setStreamingText('');
      abortRef.current = null;
    }
  };

  const handleSend = async (e?: React.FormEvent, overrideText?: string, isVoice = false) => {
    e?.preventDefault();
    if (!user || streaming) return;
    const attachmentSnapshot = pendingAttachment;
    const rawText = (overrideText ?? input).trim();
    if (!rawText && !attachmentSnapshot) return;

    const text =
      rawText ||
      (attachmentSnapshot
        ? `Please look at this ${attachmentSnapshot.kind} (${attachmentSnapshot.file.name}) and share your thoughts.`
        : '');

    setInput('');
    if (attachmentSnapshot) {
      if (attachmentSnapshot.previewUrl) URL.revokeObjectURL(attachmentSnapshot.previewUrl);
      setPendingAttachment(null);
    }

    let convId = activeConvId;
    try {
      const titleSource = rawText || attachmentSnapshot?.file.name || 'New reflection';
      if (!convId) {
        const autoTitle = titleSource.length > 48 ? `${titleSource.slice(0, 48)}...` : titleSource;
        convId = await createConversation(user.uid, autoTitle);
        setActiveConvId(convId);
        await refreshConversations();
      } else if (messages.length === 0) {
        const autoTitle = titleSource.length > 48 ? `${titleSource.slice(0, 48)}...` : titleSource;
        await updateConversationMeta(user.uid, convId, { title: autoTitle });
      }

      // Persist image/video to Cloudinary + Firestore Gallery collection so it can be viewed & saved into Journals
      let persistedUrl: string | undefined;
      if (
        cloudinaryReady &&
        attachmentSnapshot &&
        (attachmentSnapshot.kind === 'image' || attachmentSnapshot.kind === 'video')
      ) {
        try {
          const mediaId = safeId('med');
          const mediaType = attachmentSnapshot.kind === 'image' ? 'photo' : 'video';
          const uploaded = await uploadUserMedia({
            uid: user.uid,
            mediaId,
            mediaType,
            file: attachmentSnapshot.file,
            fileName: attachmentSnapshot.file.name,
            contentType: attachmentSnapshot.mimeType,
          });
          persistedUrl = uploaded.storageUrl;
          const date = todayISO();
          await upsertMediaItem(user.uid, mediaId, {
            type: mediaType,
            title: attachmentSnapshot.file.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Chat memory',
            description: 'Shared in AI companion conversation',
            mimeType: uploaded.contentType,
            sizeBytes: uploaded.sizeBytes,
            storageUrl: uploaded.storageUrl,
            storagePath: uploaded.storagePath,
            storageProvider: uploaded.storageProvider,
            cloudinaryAssetId: uploaded.cloudinaryAssetId,
            cloudinaryPublicId: uploaded.cloudinaryPublicId,
            cloudinaryResourceType: uploaded.cloudinaryResourceType,
            cloudinaryFormat: uploaded.cloudinaryFormat,
            durationSeconds:
              typeof uploaded.durationSeconds === 'number' && Number.isFinite(uploaded.durationSeconds)
                ? Math.round(uploaded.durationSeconds)
                : undefined,
            date,
            monthKey: date.slice(0, 7),
            year: Number(date.slice(0, 4)),
            isFavorite: false,
            processingStatus: 'none',
          });
          uploadedMediaIdByUrlRef.current.set(uploaded.storageUrl, mediaId);
          void refreshMedia();
        } catch (upErr) {
          showToast(
            `File sent to companion, but could not save to Gallery: ${
              upErr instanceof Error ? upErr.message : 'upload failed'
            }`,
            'info'
          );
        }
      }

      const attachmentMeta = attachmentSnapshot
        ? {
            name: attachmentSnapshot.file.name,
            mimeType: attachmentSnapshot.mimeType,
            kind: attachmentSnapshot.kind,
            url: persistedUrl,
            sizeBytes: attachmentSnapshot.file.size,
          }
        : undefined;

      const userMsgId = await addMessage(user.uid, convId, 'user', text, isVoice, attachmentMeta);
      const optimisticUser: ChatMessage = {
        id: userMsgId,
        ownerId: user.uid,
        role: 'user',
        content: text,
        isVoice,
        ...(attachmentMeta
          ? {
              attachmentName: attachmentMeta.name,
              attachmentMimeType: attachmentMeta.mimeType,
              attachmentKind: attachmentMeta.kind,
              attachmentUrl: attachmentMeta.url,
              attachmentSizeBytes: attachmentMeta.sizeBytes,
            }
          : {}),
      };
      const nextHistory = [...messages, optimisticUser];
      setMessages(nextHistory);

      await updateConversationMeta(user.uid, convId, {
        lastMessagePreview: text.slice(0, 200),
        messageCount: nextHistory.length,
      });

      await runStreamTurn(
        convId,
        nextHistory.map((m) => ({ role: m.role, content: m.content })),
        attachmentSnapshot?.file
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send message.', 'error');
    }
  };

  const handleRegenerate = async () => {
    if (!user || !activeConvId || streaming || messages.length === 0) return;
    const last = messages[messages.length - 1];
    let baseMessages = messages;
    if (last.role === 'assistant') {
      try {
        await deleteMessage(user.uid, activeConvId, last.id);
        baseMessages = messages.slice(0, -1);
        setMessages(baseMessages);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not regenerate.', 'error');
        return;
      }
    }
    if (baseMessages.length === 0) return;
    await runStreamTurn(
      activeConvId,
      baseMessages.map((m) => ({ role: m.role, content: m.content }))
    );
  };

  const handleSaveEditedMessage = async (msg: ChatMessage) => {
    if (!user || !activeConvId || !editingMsgText.trim()) return;
    try {
      await updateMessageContent(user.uid, activeConvId, msg.id, editingMsgText.trim());
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, content: editingMsgText.trim() } : m))
      );
      setEditingMsgId(null);
      showToast('Message updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not edit message.', 'error');
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied to clipboard.', 'success');
    } catch {
      showToast('Could not copy text.', 'error');
    }
  };

  const handleSpeak = async (msg: ChatMessage) => {
    if (speakingMsgId === msg.id) {
      audioRef.current?.pause();
      setSpeakingMsgId(null);
      return;
    }
    setSpeakingMsgId(msg.id);
    try {
      const res = await synthesizeSpeech(msg.content.slice(0, 3200), settings.ttsVoice || 'Kore');
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      audioRef.current?.pause();
      audioRef.current = audio;
      audio.onended = () => setSpeakingMsgId(null);
      audio.onerror = () => setSpeakingMsgId(null);
      await audio.play();
    } catch (err) {
      setSpeakingMsgId(null);
      showToast(err instanceof Error ? err.message : 'Could not play spoken response.', 'error');
    }
  };

  const handleRenameSubmit = async (id: string) => {
    if (!user || !renameValue.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      await updateConversationMeta(user.uid, id, { title: renameValue.trim() });
      await refreshConversations();
      setRenamingId(null);
      showToast('Conversation renamed.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not rename chat.', 'error');
    }
  };

  const handleDeleteConversation = async () => {
    if (!user || !deleteTargetId) return;
    try {
      await deleteConversation(user.uid, deleteTargetId);
      if (activeConvId === deleteTargetId) {
        setActiveConvId(null);
        setMessages([]);
      }
      await refreshConversations();
      showToast('Conversation deleted.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete chat.', 'error');
    } finally {
      setDeleteTargetId(null);
    }
  };

  const handleConvertToJournal = async () => {
    if (!user) return;
    if (messages.length === 0) {
      showToast('Start a conversation first to turn it into a journal entry.', 'info');
      return;
    }
    setGeneratingJournal(true);
    try {
      const draft = await generateJournalFromChat({
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        writingStyle: settings.writingStyle,
        language: settings.language,
        date: todayISO(),
      });

      // Resolve all image/video attachments from this chat into Gallery mediaIds (auto-backfilling older chat uploads if missing)
      const resolvedAttachments: Array<{ id: string; url: string; title: string; type: 'photo' | 'video' }> = [];
      const seenUrls = new Set<string>();
      let backfilledAny = false;

      for (const msg of messages) {
        if (
          !msg.attachmentUrl ||
          (msg.attachmentKind !== 'image' && msg.attachmentKind !== 'video') ||
          seenUrls.has(msg.attachmentUrl)
        ) {
          continue;
        }
        seenUrls.add(msg.attachmentUrl);
        const url = msg.attachmentUrl;
        const type: 'photo' | 'video' = msg.attachmentKind === 'image' ? 'photo' : 'video';
        const title = (msg.attachmentName || 'Chat memory').replace(/\.[^.]+$/, '').slice(0, 120);

        let foundId = uploadedMediaIdByUrlRef.current.get(url);
        if (!foundId) {
          const existingMedia = media.find((m) => m.storageUrl === url);
          foundId = existingMedia?.id;
        }
        if (!foundId && url.startsWith('https://')) {
          try {
            const newId = safeId('med');
            const dateStr = draft.date || todayISO();
            await upsertMediaItem(user.uid, newId, {
              type,
              title,
              description: 'Saved from AI companion conversation',
              mimeType: msg.attachmentMimeType || (type === 'photo' ? 'image/jpeg' : 'video/mp4'),
              sizeBytes: msg.attachmentSizeBytes || 0,
              storageUrl: url,
              storageProvider: url.includes('res.cloudinary.com') ? 'cloudinary' : undefined,
              cloudinaryResourceType: type === 'photo' ? 'image' : 'video',
              date: dateStr,
              monthKey: dateStr.slice(0, 7),
              year: Number(dateStr.slice(0, 4)),
              isFavorite: false,
              processingStatus: 'none',
            });
            uploadedMediaIdByUrlRef.current.set(url, newId);
            foundId = newId;
            backfilledAny = true;
          } catch {
            // Skip silently if unable to register legacy attachment
          }
        }
        if (foundId) {
          resolvedAttachments.push({ id: foundId, url, title, type });
        }
      }

      if (backfilledAny) {
        void refreshMedia();
      }

      setJournalDraft({
        ...draft,
        mediaIds: resolvedAttachments.map((a) => a.id),
        attachments: resolvedAttachments,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not generate journal entry.', 'error');
    } finally {
      setGeneratingJournal(false);
    }
  };

  const handleSaveJournalDraft = async () => {
    if (!user || !journalDraft) return;
    setSavingJournalDraft(true);
    try {
      const id = await saveJournal(user.uid, {
        title: journalDraft.title,
        content: journalDraft.content,
        summary: journalDraft.summary,
        date: journalDraft.date,
        mood: journalDraft.mood,
        moodIntensity: journalDraft.moodIntensity,
        tags: journalDraft.tags,
        mediaIds: journalDraft.mediaIds,
        sourceConversationId: activeConvId || '',
        isDraft: false,
        isFavorite: false,
      });
      // Persist permanent bidirectional link on the conversation document
      if (activeConvId) {
        await updateConversationMeta(user.uid, activeConvId, { journalId: id }).catch(() => {});
      }
      // Link journalId back onto attached media items (best-effort)
      for (const mId of journalDraft.mediaIds) {
        await updateMediaItemFields(user.uid, mId, { journalId: id }).catch(() => {});
      }
      await Promise.all([refreshJournals(), refreshMedia(), refreshConversations()]);
      setJournalDraft(null);
      showToast(
        journalDraft.mediaIds.length > 0
          ? `Journal entry saved with ${journalDraft.mediaIds.length} attached ${
              journalDraft.mediaIds.length === 1 ? 'memory' : 'memories'
            }.`
          : 'Journal entry saved and linked to this chat.',
        'success'
      );
      onOpenJournal?.(id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save entry.', 'error');
    } finally {
      setSavingJournalDraft(false);
    }
  };

  const handlePrepareUpdateLinkedJournal = async () => {
    if (!user || !linkedJournal || messages.length === 0) return;
    setUpdatingExistingJournal(true);
    setSuggestUpdateBanner(false);
    try {
      const updated = await updateJournalFromChat({
        existingJournal: {
          title: linkedJournal.title,
          content: linkedJournal.content,
          summary: linkedJournal.summary,
          mood: linkedJournal.mood,
          moodIntensity: linkedJournal.moodIntensity,
          tags: linkedJournal.tags,
        },
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        writingStyle: settings.writingStyle,
        language: settings.language,
      });
      setJournalUpdatePreview({
        journalId: linkedJournal.id,
        previousTitle: linkedJournal.title,
        previousContent: linkedJournal.content,
        previousMood: linkedJournal.mood,
        previousMoodIntensity: linkedJournal.moodIntensity || 5,
        previousSummary: linkedJournal.summary || '',
        updatedTitle: updated.title,
        updatedContent: updated.content,
        updatedSummary: updated.summary,
        updatedMood: updated.mood,
        updatedMoodIntensity: updated.moodIntensity,
        updatedTags: updated.tags,
        changeSummary: updated.changeSummary,
      });
      setDiffViewMode('side');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not prepare journal update.', 'error');
    } finally {
      setUpdatingExistingJournal(false);
    }
  };

  const handleConfirmJournalUpdate = async () => {
    if (!user || !journalUpdatePreview || !linkedJournal) return;
    setSavingJournalUpdate(true);
    try {
      // Save snapshot to immutable revisions subcollection before updating
      await saveJournalRevision(user.uid, linkedJournal.id, {
        title: journalUpdatePreview.previousTitle,
        content: journalUpdatePreview.previousContent,
        summary: journalUpdatePreview.previousSummary,
        mood: journalUpdatePreview.previousMood,
        moodIntensity: journalUpdatePreview.previousMoodIntensity,
        note: `Before chat update: ${journalUpdatePreview.changeSummary}`.slice(0, 290),
      });
      await saveJournal(
        user.uid,
        {
          title: journalUpdatePreview.updatedTitle,
          content: journalUpdatePreview.updatedContent,
          summary: journalUpdatePreview.updatedSummary,
          date: linkedJournal.date,
          mood: journalUpdatePreview.updatedMood,
          moodIntensity: journalUpdatePreview.updatedMoodIntensity,
          tags: journalUpdatePreview.updatedTags,
          mediaIds: linkedJournal.mediaIds || [],
          sourceConversationId: activeConvId || linkedJournal.sourceConversationId || '',
          isDraft: linkedJournal.isDraft,
          isFavorite: linkedJournal.isFavorite,
          isMemory: linkedJournal.isMemory,
        },
        linkedJournal.id
      );
      if (activeConvId) {
        await updateConversationMeta(user.uid, activeConvId, { journalId: linkedJournal.id }).catch(() => {});
      }
      await Promise.all([refreshJournals(), refreshConversations()]);
      setJournalUpdatePreview(null);
      showToast('Linked journal updated (previous version saved in history).', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update journal.', 'error');
    } finally {
      setSavingJournalUpdate(false);
    }
  };

  const handleToggleChatMemory = async () => {
    if (!user || !activeConv) return;
    try {
      const next = !activeConv.isMemory;
      await updateConversationMeta(user.uid, activeConv.id, { isMemory: next });
      await refreshConversations();
      showToast(next ? 'Chat saved to Memories.' : 'Chat removed from Memories.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update memory flag.', 'error');
    }
  };

  const handleApplyThemeToThis = async (cfg: ChatThemeConfig) => {
    if (!user || !activeConvId) return;
    await updateConversationMeta(user.uid, activeConvId, {
      chatThemeJson: serializeChatTheme(cfg),
    });
    await refreshConversations();
    showToast('Chat theme applied to this conversation.', 'success');
  };

  const handleApplyThemeToAll = async (cfg: ChatThemeConfig) => {
    if (!user) return;
    const ids = conversations.map((c) => c.id);
    if (ids.length === 0) return;
    await applyThemeToAllConversations(user.uid, serializeChatTheme(cfg), ids);
    await refreshConversations();
    showToast('Chat theme applied to all conversations.', 'success');
  };

  const handleExtractMemories = async () => {
    if (messages.length === 0) {
      showToast('Discuss your day first so candidate memories can be suggested.', 'info');
      return;
    }
    setExtractingMemories(true);
    try {
      const res = await extractMemoriesFromChat({
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        existingMemories: memories.map((m) => m.content),
      });
      setCandidateMemories(res.suggestions || []);
      setDrawerTab('memory');
      setDrawerOpen(true);
      if (!res.suggestions?.length) {
        showToast('No new durable memories found in this chat.', 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Memory extraction failed.', 'error');
    } finally {
      setExtractingMemories(false);
    }
  };

  const handleApproveMemory = async (mem: { category: string; content: string }, idx: number) => {
    if (!user) return;
    try {
      await saveMemory(user.uid, {
        category: mem.category as MemoryCategory,
        content: mem.content,
        approved: true,
        source: 'ai_suggested',
      });
      setCandidateMemories((prev) => prev.filter((_, i) => i !== idx));
      await refreshMemories();
      showToast('Memory saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save memory.', 'error');
    }
  };

  const handleAddManualMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newMemoryText.trim()) return;
    try {
      await saveMemory(user.uid, {
        category: newMemoryCat,
        content: newMemoryText.trim(),
        approved: true,
        source: 'manual',
      });
      setNewMemoryText('');
      await refreshMemories();
      showToast('Memory added.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add memory.', 'error');
    }
  };

  return (
    <div className="relative flex h-[calc(100vh-5.5rem)] lg:h-[calc(100vh-3rem)] rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] overflow-hidden">
      {/* Mobile Conversation History Overlay */}
      {mobileHistoryOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileHistoryOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] h-full flex flex-col bg-[#F8F6F2] dark:bg-[#121513] border-r border-[#E6E2DA] dark:border-[#2A302C] shadow-xl">
            <div className="p-3 border-b border-[#E6E2DA] dark:border-[#2A302C] flex items-center justify-between gap-2">
              <span className="font-serif-display text-base font-medium">Conversations</span>
              <button
                type="button"
                onClick={() => setMobileHistoryOpen(false)}
                aria-label="Close conversation list"
                className="p-1.5 rounded-lg hover:bg-[#EFEDE7] dark:hover:bg-[#1F2421]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b border-[#E6E2DA] dark:border-[#2A302C] space-y-2">
              <button
                type="button"
                onClick={handleNewChat}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#2F5D50] text-white text-sm font-medium"
              >
                <Plus className="w-4 h-4" />
                New conversation
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredConversations.length === 0 ? (
                <p className="text-xs text-[#6E6A63] p-3 text-center">No conversations yet.</p>
              ) : (
                filteredConversations.map((conv) => {
                  const active = conv.id === activeConvId;
                  return (
                    <div
                      key={conv.id}
                      className={`flex items-center gap-1 px-2.5 py-2 rounded-lg ${
                        active ? 'bg-[#E6EFEC] dark:bg-[#1C2E28]' : 'hover:bg-[#EFEDE7] dark:hover:bg-[#1F2421]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveConvId(conv.id);
                          setMobileHistoryOpen(false);
                        }}
                        className="flex-1 min-w-0 text-left"
                      >
                        <p className="text-xs font-medium truncate">{conv.title}</p>
                        <p className="text-[11px] truncate text-[#6E6A63] dark:text-[#9EA39C]">
                          {conv.lastMessagePreview || 'Empty chat'}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTargetId(conv.id)}
                        aria-label="Delete conversation"
                        className="p-1.5 rounded text-[#9F1239] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Left Conversation History (Desktop) */}
      <aside className="hidden md:flex flex-col w-64 border-r border-[#E6E2DA] dark:border-[#2A302C] bg-[#F8F6F2] dark:bg-[#121513] shrink-0">
        <div className="p-3 border-b border-[#E6E2DA] dark:border-[#2A302C] space-y-2">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            New conversation
          </button>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6E6A63] dark:text-[#9EA39C]" />
            <input
              type="text"
              value={searchChat}
              onChange={(e) => setSearchChat(e.target.value)}
              placeholder="Search chats..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] text-xs focus:outline-none focus:border-[#2F5D50]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredConversations.length === 0 ? (
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] p-3 text-center">
              No conversations yet.
            </p>
          ) : (
            filteredConversations.map((conv) => {
              const active = conv.id === activeConvId;
              return (
                <div
                  key={conv.id}
                  className={`group rounded-lg transition-colors ${
                    active ? 'bg-[#E6EFEC] dark:bg-[#1C2E28]' : 'hover:bg-[#EFEDE7] dark:hover:bg-[#1F2421]'
                  }`}
                >
                  {renamingId === conv.id ? (
                    <div className="flex items-center gap-1 p-1.5">
                      <input
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleRenameSubmit(conv.id)}
                        className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C]"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameSubmit(conv.id)}
                        aria-label="Save name"
                        className="p-1 text-[#2F5D50]"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        aria-label="Cancel rename"
                        className="p-1 text-[#6E6A63]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 px-2.5 py-2">
                      <button
                        type="button"
                        onClick={() => setActiveConvId(conv.id)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <p className="text-xs font-medium truncate text-[#1C1917] dark:text-[#F3F2EE]">
                          {conv.title}
                        </p>
                        <p className="text-[11px] truncate text-[#6E6A63] dark:text-[#9EA39C]">
                          {conv.lastMessagePreview || 'Empty chat'}
                        </p>
                      </button>
                      <div
                        className={`items-center gap-0.5 shrink-0 ${
                          active ? 'flex' : 'flex opacity-60 group-hover:opacity-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(conv.id);
                            setRenameValue(conv.title);
                          }}
                          aria-label="Rename conversation"
                          title="Rename"
                          className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#6E6A63]"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTargetId(conv.id)}
                          aria-label="Delete conversation"
                          title="Delete conversation"
                          className="p-1 rounded hover:bg-[#FFF5F5] dark:hover:bg-[#2A1517] text-[#9F1239]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Chat Pane */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Action Bar */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-6 h-14 border-b border-[#E6E2DA] dark:border-[#2A302C] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              className="md:hidden p-2 rounded-lg text-[#6E6A63] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
              aria-label="Open conversations"
            >
              <History className="w-4 h-4" />
            </button>
            <h2 className="font-serif-display text-lg font-medium truncate">Personal companion</h2>
            <span className="hidden lg:inline text-xs text-[#6E6A63] dark:text-[#9EA39C] truncate">
              {prefPersonality} · {prefWritingStyle}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
            <button
              type="button"
              onClick={handleNewChat}
              className="md:hidden p-2 rounded-lg text-[#6E6A63] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
              aria-label="New conversation"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setVoiceAutoStart(true);
                setVoiceModalOpen(true);
              }}
              title="Start live two-way voice conversation"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#2F5D50] dark:bg-[#6BA894] text-white dark:text-[#0F1110] text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Voice Call</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setVideoAutoStart(true);
                setVideoModalOpen(true);
              }}
              title="Start face-to-face 3D AI video conference"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#2F5D50]/40 dark:border-[#6BA894]/40 bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894] text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Video className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Video Call</span>
            </button>
            {activeConv && (
              <>
                <button
                  type="button"
                  onClick={() => setThemeModalOpen(true)}
                  title="Customize chat theme & wallpaper"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors whitespace-nowrap"
                >
                  <Palette className="w-3.5 h-3.5 text-[#2F5D50] dark:text-[#6BA894]" />
                  <span className="hidden lg:inline">Theme</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleChatMemory}
                  title={activeConv.isMemory ? 'Remove chat from Memories' : 'Save chat to Memories'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    activeConv.isMemory
                      ? 'border-[#2F5D50] bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894]'
                      : 'border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
                  }`}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${activeConv.isMemory ? 'fill-current' : ''}`} />
                  <span className="hidden xl:inline">{activeConv.isMemory ? 'In Memories' : 'Save Memory'}</span>
                </button>
              </>
            )}
            {linkedJournal && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenJournal?.(linkedJournal.id)}
                  title={`Open linked journal: ${linkedJournal.title}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894] text-xs font-medium hover:opacity-90 transition-colors whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">View Journal</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrepareUpdateLinkedJournal}
                  disabled={updatingExistingJournal || messages.length === 0}
                  title="Update linked journal with new messages from this chat"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#2F5D50] dark:bg-[#6BA894] text-white dark:text-[#0F1110] text-xs font-medium hover:opacity-90 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {updatingExistingJournal ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">Update Journal</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleConvertToJournal}
              disabled={generatingJournal || messages.length === 0}
              title={linkedJournal ? 'Create a separate new journal entry' : 'Create journal from this chat'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {generatingJournal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{linkedJournal ? 'New Journal' : 'Create Journal'}</span>
            </button>
            <button
              type="button"
              onClick={handleExtractMemories}
              disabled={extractingMemories || messages.length === 0}
              title="Extract AI memory suggestions from this chat"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {extractingMemories ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Brain className="w-3.5 h-3.5" />}
              <span className="hidden xl:inline">Suggest Memories</span>
            </button>
            {onOpenMemories && (
              <button
                type="button"
                onClick={onOpenMemories}
                title="Create recap in Memories"
                className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Recap
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (drawerOpen && drawerTab === 'preferences') {
                  setDrawerOpen(false);
                } else {
                  setDrawerTab('preferences');
                  setDrawerOpen(true);
                }
              }}
              aria-label="Companion preferences"
              title="Companion preferences"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                drawerOpen && drawerTab === 'preferences'
                  ? 'border-[#2F5D50] bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894]'
                  : 'border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Customize</span>
            </button>
            {activeConvId && activeConv && (
              <>
                <SendToVaultButton
                  target={{ type: 'conversation', item: activeConv }}
                  compact
                  onMoved={async () => {
                    await refreshConversations();
                    setActiveConvId(null);
                  }}
                />
                <button
                  type="button"
                  onClick={() => setDeleteTargetId(activeConvId)}
                  aria-label="Delete current conversation"
                  title="Delete conversation"
                  className="p-1.5 rounded-lg border border-[#FECACA] dark:border-[#5B2127] text-[#9F1239] dark:text-[#FCA5A5] hover:bg-[#FFF5F5] dark:hover:bg-[#2A1517] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setDrawerOpen((o) => !o)}
              aria-label="Toggle side panel"
              className="p-2 rounded-lg text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors"
            >
              {drawerOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Linked Journal Context & Update Suggestion Banner */}
        {suggestUpdateBanner && linkedJournal && (
          <div className="px-4 py-2.5 bg-[#E6EFEC]/90 dark:bg-[#1C2E28]/90 border-b border-[#E6E2DA] dark:border-[#2A302C] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>
              Want to update your linked journal <strong>&ldquo;{linkedJournal.title}&rdquo;</strong> with these new details?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrepareUpdateLinkedJournal}
                className="px-3 py-1 rounded-lg bg-[#2F5D50] text-white font-medium"
              >
                Preview update
              </button>
              <button
                type="button"
                onClick={() => setSuggestUpdateBanner(false)}
                className="text-[#6E6A63] hover:underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Messages Area with Instagram-style per-conversation theme */}
        <div className="relative flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-6">
          {activeChatTheme && (
            <div className="pointer-events-none sticky top-0 -mt-6 -mx-4 sm:-mx-6 h-0 z-0">
              {activeChatTheme.bgType === 'image' && activeChatTheme.bgImageUrl ? (
                <div className="fixed lg:absolute inset-0 h-[100vh] pointer-events-none overflow-hidden">
                  <div
                    className="absolute inset-0 bg-cover bg-center scale-105"
                    style={{
                      backgroundImage: `url("${activeChatTheme.bgImageUrl}")`,
                      filter: `blur(${activeChatTheme.bgBlur ?? 4}px)`,
                      opacity: activeChatTheme.bgOpacity ?? 0.72,
                    }}
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      backgroundColor: activeChatTheme.bgColor,
                      opacity: Math.max(0.08, 1 - (activeChatTheme.bgOpacity ?? 0.72)),
                    }}
                  />
                </div>
              ) : (
                <div
                  className="absolute inset-x-0 top-0 h-[2000px]"
                  style={
                    activeChatTheme.bgType === 'gradient'
                      ? {
                          background: `linear-gradient(${activeChatTheme.bgGradientAngle ?? 150}deg, ${activeChatTheme.bgColor}, ${activeChatTheme.bgColor2 || activeChatTheme.bgColor})`,
                        }
                      : { backgroundColor: activeChatTheme.bgColor }
                  }
                />
              )}
            </div>
          )}
          <div className="relative z-10 space-y-6">
          {loadingMsgs ? (
            <div className="flex items-center justify-center h-40 text-sm text-[#6E6A63]">
              <Loader2 className="w-4 h-4 animate-spin mr-2" />
              Loading conversation...
            </div>
          ) : messages.length === 0 && !streaming ? (
            <div className="max-w-lg mx-auto py-10 text-center">
              <div className="w-20 h-20 rounded-2xl overflow-hidden mx-auto mb-5 border border-[#E6E2DA] dark:border-[#2A302C]">
                <SafeImage
                  src={ASSETS.companionEmblem}
                  alt="Calm ceramic vessel representing your reflective companion"
                  className="w-full h-full object-cover"
                />
              </div>
              <h3 className="font-serif-display text-2xl font-normal mb-2">
                What is on your mind today?
              </h3>
              <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mb-6 leading-relaxed">
                Share a quiet moment, unpack a difficult conversation, or talk through your day—and turn
                it into a journal entry whenever you wish.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                {[
                  'Help me unpack how my day actually felt.',
                  'I feel stretched thin and want to sort my thoughts.',
                  'Let me tell you about a small win from today.',
                  'Ask me one gentle question to reflect on tonight.',
                ].map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => handleSend(undefined, starter)}
                    className="p-3.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] text-xs leading-relaxed text-[#1C1917] dark:text-[#F3F2EE] transition-colors"
                  >
                    {starter}
                  </button>
                ))}
              </div>
              <div className="mt-5 pt-5 border-t border-[#E6E2DA] dark:border-[#2A302C]">
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mb-3">
                  Prefer to talk out loud?
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                  <button
                    type="button"
                    onClick={() => {
                      setVoiceAutoStart(true);
                      setVoiceModalOpen(true);
                    }}
                    className="flex items-center gap-3 p-3.5 rounded-xl bg-[#2F5D50] dark:bg-[#234339] hover:opacity-95 text-white transition-opacity"
                  >
                    <span className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                      <Phone className="w-4 h-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium leading-tight">Start voice call</span>
                      <span className="block text-xs text-white/75 mt-0.5 truncate">Live two-way audio</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVideoAutoStart(true);
                      setVideoModalOpen(true);
                    }}
                    className="flex items-center gap-3 p-3.5 rounded-xl border border-[#2F5D50]/35 dark:border-[#6BA894]/35 bg-[#E6EFEC]/70 dark:bg-[#1C2E28]/80 hover:bg-[#E6EFEC] dark:hover:bg-[#1C2E28] text-[#1C1917] dark:text-[#F3F2EE] transition-colors"
                  >
                    <span className="w-9 h-9 rounded-lg bg-[#2F5D50]/12 dark:bg-[#6BA894]/18 text-[#2F5D50] dark:text-[#6BA894] flex items-center justify-center shrink-0">
                      <Video className="w-4 h-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium leading-tight">Start video call</span>
                      <span className="block text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5 truncate">Face-to-face 3D companion</span>
                    </span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-6">
              {messages.map((msg, index) => {
                const isUser = msg.role === 'user';
                const isLastAssistant = !isUser && index === messages.length - 1;
                return (
                  <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[88%] sm:max-w-[80%] rounded-2xl px-4 py-3 shadow-xs ${
                        !activeChatTheme
                          ? isUser
                            ? 'bg-[#2F5D50] dark:bg-[#234339] text-white'
                            : 'bg-[#F5F3EE] dark:bg-[#1F2421] text-[#1C1917] dark:text-[#F3F2EE]'
                          : ''
                      }`}
                      style={
                        activeChatTheme
                          ? isUser
                            ? {
                                backgroundColor: activeChatTheme.userBubbleColor,
                                color: activeChatTheme.userTextColor,
                              }
                            : {
                                backgroundColor: activeChatTheme.aiBubbleColor,
                                color: activeChatTheme.aiTextColor,
                              }
                          : undefined
                      }
                    >
                      {editingMsgId === msg.id ? (
                        <div className="space-y-2 min-w-[240px]">
                          <textarea
                            rows={3}
                            value={editingMsgText}
                            onChange={(e) => setEditingMsgText(e.target.value)}
                            className="w-full p-2 rounded-lg text-sm bg-white text-[#1C1917] dark:bg-[#161917] dark:text-[#F3F2EE] focus:outline-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingMsgId(null)}
                              className="text-xs px-2.5 py-1 rounded hover:bg-black/10"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEditedMessage(msg)}
                              className="text-xs px-2.5 py-1 rounded bg-white text-[#1C1917] font-medium"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ) : isUser ? (
                        <div className="space-y-2">
                          {msg.attachmentName && (
                            <div className="rounded-xl overflow-hidden bg-black/15">
                              {msg.attachmentKind === 'image' && msg.attachmentUrl ? (
                                <SafeImage
                                  src={msg.attachmentUrl}
                                  alt={msg.attachmentName}
                                  className="max-h-56 w-auto rounded-lg object-cover"
                                />
                              ) : msg.attachmentKind === 'video' && msg.attachmentUrl ? (
                                <video
                                  src={msg.attachmentUrl}
                                  controls
                                  preload="metadata"
                                  className="max-h-56 rounded-lg bg-black"
                                />
                              ) : (
                                <div className="flex items-center gap-2 px-3 py-2 text-xs text-white/95">
                                  {msg.attachmentKind === 'image' ? (
                                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                                  ) : msg.attachmentKind === 'video' ? (
                                    <Film className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <FileText className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span className="truncate max-w-[220px]">{msg.attachmentName}</span>
                                  {msg.attachmentSizeBytes ? (
                                    <span className="text-[10px] opacity-75 shrink-0">
                                      {formatBytes(msg.attachmentSizeBytes)}
                                    </span>
                                  ) : null}
                                </div>
                              )}
                            </div>
                          )}
                          <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                        </div>
                      ) : (
                        <div className="solis-prose">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 mt-1.5 px-1 text-[#6E6A63] dark:text-[#9EA39C]">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.content)}
                        title="Copy"
                        className="p-1 rounded hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {isUser && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(msg.id);
                            setEditingMsgText(msg.content);
                          }}
                          title="Edit message"
                          className="p-1 rounded hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {!isUser && (
                        <button
                          type="button"
                          onClick={() => handleSpeak(msg)}
                          title={speakingMsgId === msg.id ? 'Stop speaking' : 'Listen'}
                          className="p-1 rounded hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                        >
                          {speakingMsgId === msg.id ? (
                            <Square className="w-3 h-3 fill-current text-[#2F5D50]" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      {isLastAssistant && !streaming && (
                        <button
                          type="button"
                          onClick={handleRegenerate}
                          title="Regenerate response"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Regenerate
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {streaming && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[88%] sm:max-w-[80%] rounded-2xl px-4 py-3 bg-[#F5F3EE] dark:bg-[#1F2421] text-[#1C1917] dark:text-[#F3F2EE]">
                    {streamingText ? (
                      <div className="solis-prose">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamingText}</ReactMarkdown>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Thinking thoughtfully...
                      </div>
                    )}
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          )}
          </div>
        </div>

        {/* Composer */}
        <form onSubmit={handleSend} className="p-3 sm:p-4 border-t border-[#E6E2DA] dark:border-[#2A302C]">
          {pendingAttachment && (
            <div className="max-w-3xl mx-auto mb-2 flex items-center gap-3 p-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#F8F6F2] dark:bg-[#121513]">
              {pendingAttachment.kind === 'image' && pendingAttachment.previewUrl ? (
                <img
                  src={pendingAttachment.previewUrl}
                  alt={pendingAttachment.file.name}
                  className="w-11 h-11 rounded-lg object-cover shrink-0"
                />
              ) : pendingAttachment.kind === 'video' ? (
                <div className="w-11 h-11 rounded-lg bg-[#E6EFEC] dark:bg-[#1C2E28] flex items-center justify-center shrink-0">
                  <Film className="w-5 h-5 text-[#2F5D50] dark:text-[#6BA894]" />
                </div>
              ) : (
                <div className="w-11 h-11 rounded-lg bg-[#E6EFEC] dark:bg-[#1C2E28] flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5 text-[#2F5D50] dark:text-[#6BA894]" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium truncate">{pendingAttachment.file.name}</p>
                <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] capitalize">
                  {pendingAttachment.kind} · {formatBytes(pendingAttachment.file.size)}
                </p>
              </div>
              <button
                type="button"
                onClick={clearPendingAttachment}
                aria-label="Remove attachment"
                className="p-1.5 rounded-lg hover:bg-[#EFEDE7] dark:hover:bg-[#1F2421] text-[#6E6A63]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="max-w-3xl mx-auto flex items-end gap-1.5 rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] px-2.5 py-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,.pdf,.txt,.md,.csv,.json"
              onChange={handlePickAttachment}
              className="hidden"
            />
            <button
              type="button"
              disabled={streaming}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload image, video, or document"
              title="Attach image, video, or document (PDF, TXT, MD, CSV, JSON)"
              className="p-2 rounded-lg text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] hover:text-[#1C1917] dark:hover:text-[#F3F2EE] disabled:opacity-50 shrink-0"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <VoiceInputButton
              disabled={streaming}
              onTranscript={(text) => setInput((prev) => (prev ? `${prev} ${text}` : text))}
            />
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Write freely, attach a file, or tap the mic to talk..."
              className="flex-1 bg-transparent resize-none max-h-36 py-2 text-sm focus:outline-none text-[#1C1917] dark:text-[#F3F2EE] placeholder:text-[#6E6A63]/70"
            />
            {streaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                aria-label="Stop generating"
                className="p-2.5 rounded-xl bg-[#9F1239] text-white hover:bg-[#881337] transition-colors shrink-0"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() && !pendingAttachment}
                aria-label="Send message"
                className="p-2.5 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white disabled:opacity-40 transition-colors shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="max-w-3xl mx-auto mt-2 text-[11px] text-center text-[#6E6A63] dark:text-[#9EA39C]">
            {approvedMemories.length} approved memories active · Attach images, videos, or docs · Reflections are supportive, not medical advice
          </p>
        </form>
      </div>

      {/* Right Side Drawer: Memory & Companion Preferences */}
      {drawerOpen && (
        <aside className="fixed xl:static inset-y-0 right-0 z-40 w-80 max-w-[90vw] flex flex-col border-l border-[#E6E2DA] dark:border-[#2A302C] bg-[#F8F6F2] dark:bg-[#121513] p-4 overflow-y-auto shrink-0 space-y-5 shadow-2xl xl:shadow-none">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFEDE7] dark:bg-[#1F2421] flex-1">
              <button
                type="button"
                onClick={() => setDrawerTab('memory')}
                className={`flex-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  drawerTab === 'memory' ? 'bg-white dark:bg-[#161917] shadow-sm' : 'text-[#6E6A63]'
                }`}
              >
                Memory
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('preferences')}
                className={`flex-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  drawerTab === 'preferences' ? 'bg-white dark:bg-[#161917] shadow-sm' : 'text-[#6E6A63]'
                }`}
              >
                AI Style
              </button>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close panel"
              className="xl:hidden p-1.5 rounded-lg hover:bg-[#EFEDE7] dark:hover:bg-[#1F2421]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {drawerTab === 'preferences' ? (
            <form onSubmit={handleSaveCompanionPrefs} className="space-y-4">
              <div>
                <h3 className="font-serif-display text-base font-medium">Companion preferences</h3>
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-1 leading-relaxed">
                  Choose how your AI companion talks, responds, and uses voice.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="text-[#6E6A63] block mb-1">Personality</label>
                  <select
                    value={prefPersonality}
                    onChange={(e) => setPrefPersonality(e.target.value as PersonalityType)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C]"
                  >
                    {PERSONALITIES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.value} — {p.desc}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[#6E6A63] block mb-1">Writing style</label>
                  <select
                    value={prefWritingStyle}
                    onChange={(e) => setPrefWritingStyle(e.target.value as WritingStyleType)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C]"
                  >
                    {WRITING_STYLES.map((w) => (
                      <option key={w.value} value={w.value}>
                        {w.value}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[#6E6A63] block mb-1">Response length</label>
                  <select
                    value={prefResponseLength}
                    onChange={(e) => setPrefResponseLength(e.target.value as ResponseLengthType)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C]"
                  >
                    {RESPONSE_LENGTHS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label} — {r.desc}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[#6E6A63] block mb-1">Language</label>
                  <select
                    value={prefLanguage}
                    onChange={(e) => setPrefLanguage(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C]"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[#6E6A63] block mb-1">Spoken voice (TTS)</label>
                  <select
                    value={prefVoice}
                    onChange={(e) => setPrefVoice(e.target.value as TtsVoice)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C]"
                  >
                    {TTS_VOICES.map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.value} — {v.desc}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[#6E6A63] block mb-1">Voice / microphone access</label>
                  <select
                    value={prefVoiceConsent}
                    onChange={(e) => setPrefVoiceConsent(e.target.value as VoiceAccessConsent)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C]"
                  >
                    <option value="unset">Ask once on voice chat</option>
                    <option value="granted">Allowed &amp; remembered</option>
                    <option value="denied">Off (do not prompt)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[#6E6A63] block mb-1">How you want your AI to behave</label>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={prefCustomInstructions}
                    onChange={(e) => setPrefCustomInstructions(e.target.value)}
                    placeholder="e.g. Be honest and calm, ask one thoughtful follow-up question..."
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] leading-relaxed"
                  />
                </div>

                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={prefAutoSpeak}
                    onChange={(e) => setPrefAutoSpeak(e.target.checked)}
                    className="accent-[#2F5D50]"
                  />
                  <span>Auto-read replies aloud</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefMemoryEnabled}
                    onChange={(e) => setPrefMemoryEnabled(e.target.checked)}
                    className="accent-[#2F5D50]"
                  />
                  <span>Use approved memories</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefJournalContextEnabled}
                    onChange={(e) => setPrefJournalContextEnabled(e.target.checked)}
                    className="accent-[#2F5D50]"
                  />
                  <span>Use recent journal summaries</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={savingCompanionPrefs}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-xs font-medium disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingCompanionPrefs ? 'Saving...' : 'Save AI preferences'}
              </button>
            </form>
          ) : (
            <>
              <div>
                <h3 className="font-serif-display text-base font-medium">Persistent memory</h3>
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-1 leading-relaxed">
                  Only facts you approve here are shared with your companion.
                </p>
              </div>

              {candidateMemories.length > 0 && (
                <div className="space-y-2 pb-4 border-b border-[#E6E2DA] dark:border-[#2A302C]">
                  <p className="text-xs font-medium text-[#2F5D50] dark:text-[#6BA894]">
                    Suggested from this chat
                  </p>
                  {candidateMemories.map((cand, idx) => (
                    <div
                      key={`${cand.content}-${idx}`}
                      className="p-3 rounded-xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] space-y-2"
                    >
                      <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C]">{cand.category}</p>
                      <p className="text-xs leading-relaxed">{cand.content}</p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleApproveMemory(cand, idx)}
                          className="text-xs font-medium text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                        >
                          Approve &amp; save
                        </button>
                        <button
                          type="button"
                          onClick={() => setCandidateMemories((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-xs text-[#6E6A63] hover:underline"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleAddManualMemory} className="space-y-2">
                <select
                  value={newMemoryCat}
                  onChange={(e) => setNewMemoryCat(e.target.value as MemoryCategory)}
                  className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C]"
                >
                  {MEMORY_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  value={newMemoryText}
                  onChange={(e) => setNewMemoryText(e.target.value)}
                  placeholder="Add a fact, goal, or preference to remember..."
                  className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] focus:outline-none focus:border-[#2F5D50]"
                />
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-[#2F5D50] text-white dark:bg-[#6BA894] dark:text-[#0F1110] text-xs font-medium"
                >
                  Save memory
                </button>
              </form>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C]">
                  Saved ({memories.length})
                </p>
                {memories.length === 0 ? (
                  <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">No saved memories yet.</p>
                ) : (
                  memories.map((mem) => (
                    <div
                      key={mem.id}
                      className="p-3 rounded-xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C]">{mem.category}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!user) return;
                            await deleteMemory(user.uid, mem.id);
                            await refreshMemories();
                            showToast('Memory removed.', 'info');
                          }}
                          aria-label="Delete memory"
                          className="text-[#6E6A63] hover:text-[#9F1239]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <p className="text-xs leading-relaxed">{mem.content}</p>
                    </div>
                  ))
                )}
              </div>

              <div className="pt-4 border-t border-[#E6E2DA] dark:border-[#2A302C]">
                <p className="text-xs font-medium mb-1">Expressive avatar interface</p>
                <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] leading-relaxed">
                  {avatarInfo?.notes ||
                    'Voice input and spoken replies are active. Real-time animated avatar support can be connected when an external live avatar service is configured.'}
                </p>
              </div>
            </>
          )}
        </aside>
      )}

      {/* Editable AI Journal Draft Modal */}
      {journalDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/45" onClick={() => setJournalDraft(null)} />
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-xl font-medium">Review journal entry</h3>
              <button
                type="button"
                onClick={() => setJournalDraft(null)}
                className="p-1.5 rounded-lg hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
              Edit anything below before saving. This draft is drawn strictly from your conversation.
            </p>
            <input
              value={journalDraft.title}
              onChange={(e) => setJournalDraft({ ...journalDraft, title: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] font-serif-display text-lg"
            />
            <textarea
              rows={9}
              value={journalDraft.content}
              onChange={(e) => setJournalDraft({ ...journalDraft, content: e.target.value })}
              className="w-full px-3.5 py-3 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm leading-relaxed"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[#6E6A63] block mb-1">Suggested mood</label>
                <select
                  value={journalDraft.mood}
                  onChange={(e) => setJournalDraft({ ...journalDraft, mood: e.target.value as MoodType })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
                >
                  {MOODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-[#6E6A63] block mb-1">Tags (comma separated)</label>
                <input
                  value={journalDraft.tags.join(', ')}
                  onChange={(e) =>
                    setJournalDraft({
                      ...journalDraft,
                      tags: e.target.value
                        .split(',')
                        .map((t) => t.trim())
                        .filter(Boolean),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
                />
              </div>
            </div>
            {journalDraft.attachments.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C]">
                  Attached chat media ({journalDraft.mediaIds.length} of {journalDraft.attachments.length} selected)
                </p>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {journalDraft.attachments.map((att) => {
                    const selected = journalDraft.mediaIds.includes(att.id);
                    return (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() =>
                          setJournalDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  mediaIds: selected
                                    ? prev.mediaIds.filter((i) => i !== att.id)
                                    : [...prev.mediaIds, att.id],
                                }
                              : prev
                          )
                        }
                        className={`relative rounded-xl overflow-hidden border-2 transition-all ${
                          selected
                            ? 'border-[#2F5D50] opacity-100'
                            : 'border-[#E6E2DA] dark:border-[#2A302C] opacity-45'
                        }`}
                      >
                        {att.type === 'photo' ? (
                          <SafeImage src={att.url} alt={att.title} className="w-full h-20 object-cover" />
                        ) : (
                          <div className="w-full h-20 bg-[#F2F0EB] dark:bg-[#1F2421] flex flex-col items-center justify-center p-2">
                            <Film className="w-5 h-5 text-[#2F5D50]" />
                            <span className="text-[10px] truncate w-full mt-1">{att.title}</span>
                          </div>
                        )}
                        <span
                          className={`absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center ${
                            selected ? 'bg-[#2F5D50] text-white' : 'bg-black/40 text-white/70'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setJournalDraft(null)}
                className="px-4 py-2 rounded-xl text-sm text-[#6E6A63] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingJournalDraft}
                onClick={handleSaveJournalDraft}
                className="px-5 py-2 rounded-xl bg-[#2F5D50] text-white dark:bg-[#6BA894] dark:text-[#0F1110] text-sm font-medium disabled:opacity-60"
              >
                {savingJournalDraft ? 'Saving...' : 'Save to journal'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Update Existing Linked Journal Diff & Confirmation Modal */}
      {journalUpdatePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/50" onClick={() => setJournalUpdatePreview(null)} />
          <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-serif-display text-xl font-medium">Review journal update</h3>
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-1">
                  {journalUpdatePreview.changeSummary} · Your previous version will be saved automatically in Version History so you can restore it anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setJournalUpdatePreview(null)}
                className="p-1.5 rounded-lg hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F2F0EB] dark:bg-[#1F2421] w-fit text-xs">
              {[
                { id: 'side' as const, label: 'Compare side by side' },
                { id: 'prev' as const, label: 'Previous version' },
                { id: 'next' as const, label: 'Updated version' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDiffViewMode(tab.id)}
                  className={`px-3 py-1.5 rounded-md font-medium ${
                    diffViewMode === tab.id ? 'bg-white dark:bg-[#161917] shadow-xs' : 'text-[#6E6A63]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className={`grid gap-4 ${diffViewMode === 'side' ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
              {diffViewMode !== 'next' && (
                <div className="rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] p-4 space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[#6E6A63]">
                    Previous version
                  </p>
                  <p className="font-serif-display text-base font-medium">
                    {journalUpdatePreview.previousTitle}
                  </p>
                  <p className="text-xs whitespace-pre-wrap leading-relaxed text-[#6E6A63] dark:text-[#9EA39C] max-h-72 overflow-y-auto">
                    {journalUpdatePreview.previousContent}
                  </p>
                </div>
              )}

              {diffViewMode !== 'prev' && (
                <div className="rounded-xl border border-[#2F5D50]/50 bg-[#E6EFEC]/30 dark:bg-[#1C2E28]/30 p-4 space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[#2F5D50] dark:text-[#6BA894]">
                    Updated version (editable)
                  </p>
                  <input
                    value={journalUpdatePreview.updatedTitle}
                    onChange={(e) =>
                      setJournalUpdatePreview((p) => (p ? { ...p, updatedTitle: e.target.value } : p))
                    }
                    className="w-full font-serif-display text-base font-medium bg-transparent border-b border-[#E6E2DA] dark:border-[#2A302C] pb-1 focus:outline-none"
                  />
                  <textarea
                    rows={10}
                    value={journalUpdatePreview.updatedContent}
                    onChange={(e) =>
                      setJournalUpdatePreview((p) => (p ? { ...p, updatedContent: e.target.value } : p))
                    }
                    className="w-full text-xs leading-relaxed bg-transparent focus:outline-none resize-y"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C]">
              <button
                type="button"
                onClick={() => setJournalUpdatePreview(null)}
                className="px-4 py-2 rounded-xl text-xs text-[#6E6A63] hover:bg-[#F2F0EB]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingJournalUpdate}
                onClick={handleConfirmJournalUpdate}
                className="px-5 py-2 rounded-xl bg-[#2F5D50] dark:bg-[#6BA894] text-white dark:text-[#0F1110] text-xs font-medium disabled:opacity-60"
              >
                {savingJournalUpdate ? 'Updating...' : 'Confirm & update journal'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Instagram-style Chat Theme Modal */}
      <ChatThemeModal
        open={themeModalOpen}
        currentTheme={activeChatTheme}
        onClose={() => setThemeModalOpen(false)}
        onApplyToThis={handleApplyThemeToThis}
        onApplyToAll={handleApplyThemeToAll}
      />

      <VoiceCompanionModal
        open={voiceModalOpen}
        conversation={activeConv}
        messages={messages}
        autoStart={voiceAutoStart}
        onClose={() => {
          setVoiceModalOpen(false);
          setVoiceAutoStart(false);
        }}
        onConversationCreated={(cid) => {
          setActiveConvId(cid);
          void refreshConversations();
        }}
        onMessagesChanged={(nextMsgs) => {
          setMessages(nextMsgs);
        }}
        onOpenJournal={onOpenJournal}
        onSwitchToText={(cid) => {
          if (cid) setActiveConvId(cid);
        }}
        onSwitchToVideo={(cid) => {
          if (cid) setActiveConvId(cid);
          setVideoAutoStart(true);
          setVideoModalOpen(true);
        }}
      />

      <VideoConferenceModal
        open={videoModalOpen}
        conversation={activeConv}
        messages={messages}
        autoStart={videoAutoStart}
        onClose={() => {
          setVideoModalOpen(false);
          setVideoAutoStart(false);
        }}
        onConversationCreated={(cid) => {
          setActiveConvId(cid);
          void refreshConversations();
        }}
        onMessagesChanged={(nextMsgs) => {
          setMessages(nextMsgs);
        }}
        onOpenJournal={onOpenJournal}
        onSwitchToText={(cid) => {
          if (cid) setActiveConvId(cid);
        }}
        onSwitchToVoice={(cid) => {
          if (cid) setActiveConvId(cid);
          setVoiceAutoStart(true);
          setVoiceModalOpen(true);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        title="Delete conversation?"
        description="This permanently removes this conversation and all of its messages."
        confirmLabel="Delete"
        destructive
        onConfirm={handleDeleteConversation}
        onCancel={() => setDeleteTargetId(null)}
      />
    </div>
  );
}
