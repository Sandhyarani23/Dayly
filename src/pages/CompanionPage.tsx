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
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import {
  addMessage,
  createConversation,
  deleteConversation,
  deleteMemory,
  deleteMessage,
  listMessages,
  saveJournal,
  saveMemory,
  updateConversationMeta,
  updateMessageContent,
} from '../lib/firestore';
import {
  extractMemoriesFromChat,
  generateJournalFromChat,
  getAvatarCapability,
  streamCompanionChat,
  synthesizeSpeech,
} from '../lib/api';
import { ASSETS, MEMORY_CATEGORIES, MOODS, todayISO } from '../lib/constants';
import { SafeImage } from '../components/SafeImage';
import { VoiceInputButton } from '../components/VoiceInputButton';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { AvatarCapability, ChatMessage, MemoryCategory, MoodType } from '../types';

interface CompanionPageProps {
  initialPrompt?: string;
  onConsumePrompt?: () => void;
  onOpenJournal?: (journalId: string) => void;
}

export function CompanionPage({ initialPrompt, onConsumePrompt, onOpenJournal }: CompanionPageProps) {
  const { user, profile, settings, appName } = useAuth();
  const {
    conversations,
    memories,
    journals,
    moods,
    refreshConversations,
    refreshMemories,
    refreshJournals,
  } = useData();
  const { showToast } = useToast();

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [searchChat, setSearchChat] = useState('');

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

  // Memory side drawer
  const [memoryDrawerOpen, setMemoryDrawerOpen] = useState(false);
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryCat, setNewMemoryCat] = useState<MemoryCategory>('fact');
  const [extractingMemories, setExtractingMemories] = useState(false);
  const [candidateMemories, setCandidateMemories] = useState<Array<{ category: string; content: string }>>([]);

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
  } | null>(null);
  const [savingJournalDraft, setSavingJournalDraft] = useState(false);

  // Modular Avatar capability descriptor
  const [avatarInfo, setAvatarInfo] = useState<AvatarCapability | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialPrompt) {
      setInput(initialPrompt);
      onConsumePrompt?.();
    }
  }, [initialPrompt, onConsumePrompt]);

  useEffect(() => {
    if (conversations.length > 0 && !activeConvId) {
      setActiveConvId(conversations[0].id);
    }
  }, [conversations, activeConvId]);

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
    if (!memoryDrawerOpen || avatarInfo) return;
    getAvatarCapability()
      .then(setAvatarInfo)
      .catch(() => {});
  }, [memoryDrawerOpen, avatarInfo]);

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
    personality: settings.personality,
    writingStyle: settings.writingStyle,
    language: settings.language,
    appName,
    memories: settings.memoryEnabled
      ? approvedMemories.slice(0, 25).map((m) => ({ category: m.category, content: m.content }))
      : [],
    recentJournals: settings.journalContextEnabled
      ? journals.slice(0, 8).map((j) => ({
          date: j.date,
          title: j.title,
          mood: j.mood,
          summary: j.summary || j.content.slice(0, 240),
        }))
      : [],
    recentMoods: moods.slice(0, 7).map((m) => ({ date: m.date, mood: m.mood, intensity: m.intensity })),
  });

  const handleNewChat = async () => {
    if (!user) return;
    try {
      const id = await createConversation(user.uid, 'New reflection');
      await refreshConversations();
      setActiveConvId(id);
      setMessages([]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start a new chat.', 'error');
    }
  };

  const runStreamTurn = async (convId: string, historyForAi: Array<{ role: 'user' | 'assistant'; content: string }>) => {
    if (!user) return;
    setStreaming(true);
    setStreamingText('');
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const reply = await streamCompanionChat({
        messages: historyForAi,
        context: buildContextPayload(),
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

      setMessages((prev) => [
        ...prev,
        { id: msgId, ownerId: user.uid, role: 'assistant', content: finalText },
      ]);
      refreshConversations().catch(() => {});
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
    const text = (overrideText ?? input).trim();
    if (!text) return;

    setInput('');

    let convId = activeConvId;
    try {
      if (!convId) {
        const autoTitle = text.length > 48 ? `${text.slice(0, 48)}...` : text;
        convId = await createConversation(user.uid, autoTitle);
        setActiveConvId(convId);
        await refreshConversations();
      } else if (messages.length === 0) {
        const autoTitle = text.length > 48 ? `${text.slice(0, 48)}...` : text;
        await updateConversationMeta(user.uid, convId, { title: autoTitle });
      }

      const userMsgId = await addMessage(user.uid, convId, 'user', text, isVoice);
      const optimisticUser: ChatMessage = {
        id: userMsgId,
        ownerId: user.uid,
        role: 'user',
        content: text,
        isVoice,
      };
      const nextHistory = [...messages, optimisticUser];
      setMessages(nextHistory);

      await updateConversationMeta(user.uid, convId, {
        lastMessagePreview: text.slice(0, 200),
        messageCount: nextHistory.length,
      });

      await runStreamTurn(
        convId,
        nextHistory.map((m) => ({ role: m.role, content: m.content }))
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
      setJournalDraft(draft);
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
        mediaIds: [],
        sourceConversationId: activeConvId || '',
        isDraft: false,
        isFavorite: false,
      });
      await refreshJournals();
      setJournalDraft(null);
      showToast('Journal entry saved.', 'success');
      onOpenJournal?.(id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save entry.', 'error');
    } finally {
      setSavingJournalDraft(false);
    }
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
      setMemoryDrawerOpen(true);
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
    <div className="flex h-[calc(100vh-5.5rem)] lg:h-[calc(100vh-3rem)] rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] overflow-hidden">
      {/* Left Conversation History */}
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
                      <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(conv.id);
                            setRenameValue(conv.title);
                          }}
                          aria-label="Rename conversation"
                          className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#6E6A63]"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTargetId(conv.id)}
                          aria-label="Delete conversation"
                          className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#9F1239]"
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
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 h-14 border-b border-[#E6E2DA] dark:border-[#2A302C] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="font-serif-display text-lg font-medium truncate">Personal companion</h2>
            <span className="hidden sm:inline text-xs text-[#6E6A63] dark:text-[#9EA39C] truncate">
              {settings.personality} · {settings.writingStyle}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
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
              onClick={handleConvertToJournal}
              disabled={generatingJournal || messages.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {generatingJournal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Turn into journal</span>
            </button>
            <button
              type="button"
              onClick={handleExtractMemories}
              disabled={extractingMemories || messages.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {extractingMemories ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Brain className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Save memories</span>
            </button>
            <button
              type="button"
              onClick={() => setMemoryDrawerOpen((o) => !o)}
              aria-label="Toggle memory panel"
              className="p-2 rounded-lg text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors"
            >
              {memoryDrawerOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-6">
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
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-6">
              {messages.map((msg, index) => {
                const isUser = msg.role === 'user';
                const isLastAssistant = !isUser && index === messages.length - 1;
                return (
                  <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[88%] sm:max-w-[80%] rounded-2xl px-4 py-3 ${
                        isUser
                          ? 'bg-[#2F5D50] dark:bg-[#234339] text-white'
                          : 'bg-[#F5F3EE] dark:bg-[#1F2421] text-[#1C1917] dark:text-[#F3F2EE]'
                      }`}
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
                        <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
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

        {/* Composer */}
        <form onSubmit={handleSend} className="p-3 sm:p-4 border-t border-[#E6E2DA] dark:border-[#2A302C]">
          <div className="max-w-3xl mx-auto flex items-end gap-2 rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] px-3 py-2">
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
              placeholder="Write freely, or tap the mic to speak..."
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
                disabled={!input.trim()}
                aria-label="Send message"
                className="p-2.5 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white disabled:opacity-40 transition-colors shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="max-w-3xl mx-auto mt-2 text-[11px] text-center text-[#6E6A63] dark:text-[#9EA39C]">
            {approvedMemories.length} approved memories active · Companion reflections are supportive, not medical advice
          </p>
        </form>
      </div>

      {/* Right Memory & Avatar Interface Drawer */}
      {memoryDrawerOpen && (
        <aside className="hidden xl:flex flex-col w-80 border-l border-[#E6E2DA] dark:border-[#2A302C] bg-[#F8F6F2] dark:bg-[#121513] p-4 overflow-y-auto shrink-0 space-y-5">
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
