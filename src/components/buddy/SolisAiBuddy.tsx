import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Compass,
  History,
  Lock,
  Maximize2,
  MessageCircle,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  Palette,
  Phone,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useVault } from '../../contexts/VaultContext';
import { useToast } from '../../contexts/ToastContext';
import { askSolisBuddy, synthesizeSpeech } from '../../lib/api';
import { saveJournal, saveMemory, saveReminder } from '../../lib/firestore';
import { searchPersonalRecords } from '../../lib/buddySearch';
import { buildRegistryPromptSummary, getRouteInfo } from '../../lib/solisNavRegistry';
import {
  DEFAULT_BUDDY_PREFS,
  loadBuddyCache,
  loadBuddyState,
  persistBuddyState,
} from '../../lib/buddyStore';
import { safeId } from '../../lib/validation';
import { todayISO } from '../../lib/constants';
import type {
  BuddyActionProposal,
  BuddyExpression,
  BuddyMessage,
  BuddyPosition,
  BuddyPrefs,
  BuddyRecordCard,
  BuddyThemePreset,
  MemoryCategory,
  MoodType,
  NavSection,
} from '../../types';
import { BuddyRobotMascot } from './BuddyRobotMascot';

interface SolisAiBuddyProps {
  activeSection: NavSection;
  onNavigate: (
    target: NavSection,
    payload?: {
      openJournalDate?: string;
      openJournalId?: string;
      openConversationId?: string;
      prompt?: string;
      monthKey?: string;
      openVoice?: boolean;
      openVideo?: boolean;
    }
  ) => void;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const VALID_ROUTES = new Set<NavSection>([
  'dashboard', 'companion', 'journal', 'video-diary', 'gallery', 'community',
  'moods', 'memories', 'insights', 'reminders', 'search', 'vault', 'settings',
]);

const VALID_MOODS = new Set<MoodType>([
  'happy', 'excited', 'peaceful', 'grateful', 'neutral', 'sad', 'anxious', 'stressed', 'angry', 'confused',
]);

const VALID_MEM_CATEGORIES = new Set<MemoryCategory>([
  'preference', 'event', 'goal', 'topic', 'relationship', 'fact', 'summary',
]);

function kindBadgeLabel(kind: BuddyRecordCard['kind']): string {
  switch (kind) {
    case 'conversation': return 'Chat';
    case 'journal': return 'Journal';
    case 'memory': return 'Memory';
    case 'event': return 'Calendar';
    case 'video-diary': return 'Video Diary';
    case 'goal': return 'Goal';
    case 'reminder': return 'Reminder';
    case 'vault': return 'Vault';
  }
}

export function SolisAiBuddy({ activeSection, onNavigate }: SolisAiBuddyProps) {
  const { user, profile, settings } = useAuth();
  const {
    journals,
    conversations,
    memories,
    events,
    media,
    goals,
    reminders,
    moods,
    refreshJournals,
    refreshMemories,
    refreshReminders,
  } = useData();
  const { isUnlocked: vaultUnlocked, items: unlockedVaultItems } = useVault();
  const { showToast } = useToast();

  const uid = user?.uid;

  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [unread, setUnread] = useState(false);

  const [messages, setMessages] = useState<BuddyMessage[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [prefs, setPrefs] = useState<BuddyPrefs>({ ...DEFAULT_BUDDY_PREFS });
  const [stateLoaded, setStateLoaded] = useState(false);

  // Explicit per-session consent before Buddy ever touches unlocked vault entries
  const [includeUnlockedVault, setIncludeUnlockedVault] = useState(false);

  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [happyFlash, setHappyFlash] = useState(false);
  const [executingActionId, setExecutingActionId] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  // Reset vault opt-in immediately whenever vault locks
  useEffect(() => {
    if (!vaultUnlocked) setIncludeUnlockedVault(false);
  }, [vaultUnlocked]);

  // Load persisted buddy history + prefs
  useEffect(() => {
    if (!uid) {
      setMessages([]);
      setRecentSearches([]);
      setPrefs({ ...DEFAULT_BUDDY_PREFS });
      setStateLoaded(false);
      return;
    }
    const instant = loadBuddyCache(uid);
    if (instant) {
      setMessages(instant.messages);
      setRecentSearches(instant.recentSearches);
      setPrefs(instant.prefs);
    }
    let cancelled = false;
    loadBuddyState(uid).then((snap) => {
      if (cancelled) return;
      setMessages(snap.messages);
      setRecentSearches(snap.recentSearches);
      setPrefs(snap.prefs);
      setStateLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  // Expose custom window event so Settings or other buttons can re-open Buddy even when disabled
  useEffect(() => {
    const handleOpenEvent = () => {
      setPrefs((prev) => {
        const next = { ...prev, enabled: true };
        if (uid) void persistBuddyState(uid, { messages, recentSearches, prefs: next });
        return next;
      });
      setOpen(true);
      setUnread(false);
    };
    const handleToggleEnabled = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<BuddyPrefs>>).detail;
      if (!detail) return;
      setPrefs((prev) => {
        const next = { ...prev, ...detail };
        if (uid) void persistBuddyState(uid, { messages, recentSearches, prefs: next });
        return next;
      });
    };
    window.addEventListener('solis-buddy-open', handleOpenEvent);
    window.addEventListener('solis-buddy-prefs', handleToggleEnabled);
    return () => {
      window.removeEventListener('solis-buddy-open', handleOpenEvent);
      window.removeEventListener('solis-buddy-prefs', handleToggleEnabled);
    };
  }, [uid, messages, recentSearches]);

  useEffect(() => {
    if (open) {
      setUnread(false);
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length, thinking]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      recognitionRef.current?.stop();
    };
  }, []);

  const routeInfo = useMemo(() => getRouteInfo(activeSection), [activeSection]);
  const routeRegistryText = useMemo(() => buildRegistryPromptSummary(), []);

  const expression: BuddyExpression = listening
    ? 'listening'
    : thinking
      ? 'thinking'
      : speaking
        ? 'speaking'
        : happyFlash
          ? 'happy'
          : 'idle';

  const saveSnapshot = useCallback(
    (nextMessages: BuddyMessage[], nextSearches: string[], nextPrefs: BuddyPrefs) => {
      if (!uid) return;
      void persistBuddyState(uid, {
        messages: nextMessages,
        recentSearches: nextSearches,
        prefs: nextPrefs,
      });
    },
    [uid]
  );

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }, []);

  const speakText = useCallback(
    async (text: string) => {
      const clean = (text || '').replace(/[*_`#]/g, '').trim().slice(0, 600);
      if (!clean) return;
      stopSpeaking();
      setSpeaking(true);
      try {
        const res = await synthesizeSpeech(clean, settings.ttsVoice || 'Kore');
        const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
        audioRef.current = audio;
        audio.onended = () => setSpeaking(false);
        audio.onerror = () => setSpeaking(false);
        await audio.play();
      } catch {
        // Fallback to browser SpeechSynthesis if Gemini TTS is unavailable
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          const utt = new SpeechSynthesisUtterance(clean);
          utt.onend = () => setSpeaking(false);
          utt.onerror = () => setSpeaking(false);
          window.speechSynthesis.speak(utt);
        } else {
          setSpeaking(false);
        }
      }
    },
    [settings.ttsVoice, stopSpeaking]
  );

  const flashHappy = useCallback(() => {
    setHappyFlash(true);
    window.setTimeout(() => setHappyFlash(false), 1800);
  }, []);

  const handleSend = useCallback(
    async (overrideText?: string, viaVoice = false) => {
      const queryText = (overrideText ?? input).trim();
      if (!queryText || !uid || thinking) return;

      stopSpeaking();
      setInput('');

      const userMsg: BuddyMessage = {
        id: safeId('bmsg'),
        role: 'user',
        content: queryText,
        createdAtIso: new Date().toISOString(),
        spoken: viaVoice,
      };
      const withUser = [...messages, userMsg].slice(-40);
      const nextSearches = [queryText, ...recentSearches.filter((s) => s.toLowerCase() !== queryText.toLowerCase())].slice(0, 8);
      setMessages(withUser);
      setRecentSearches(nextSearches);
      setThinking(true);

      try {
        // Retrieve ONLY the signed-in user's non-vault records (plus vault ONLY if unlocked & user explicitly toggled consent)
        const allowVault = Boolean(vaultUnlocked && includeUnlockedVault);
        const searchRes = await searchPersonalRecords({
          uid,
          query: queryText,
          journals,
          conversations,
          memories,
          events,
          media,
          goals,
          reminders,
          moods,
          memoryEnabled: Boolean(settings.memoryEnabled && prefs.includeMemories),
          journalContextEnabled: settings.journalContextEnabled !== false,
          unlockedVaultItems: allowVault ? unlockedVaultItems : undefined,
          maxResults: 8,
        });

        const apiRes = await askSolisBuddy({
          query: queryText,
          currentRoute: activeSection,
          routeRegistry: routeRegistryText,
          displayName: profile?.displayName,
          personality: settings.personality,
          language: settings.language,
          todayDate: todayISO(),
          history: messages.slice(-8).map((m) => ({
            role: m.role,
            content: m.content.slice(0, 800),
          })),
          evidence: searchRes.records.map((r) => ({
            id: r.id,
            kind: r.kind,
            title: r.title,
            date: r.date,
            timestampLabel: r.timestampLabel,
            excerpt: r.excerpt,
            conversationId: r.conversationId,
            journalId: r.journalId,
            monthKey: r.monthKey,
          })),
          asksForEarliest: searchRes.asksForEarliest,
          vaultIncludedByUser: allowVault,
        });

        // Only attach cards whose IDs exist in verified search results (prevents any hallucinated cards)
        const citedSet = new Set(apiRes.citedRecordIds || []);
        const displayCards =
          citedSet.size > 0
            ? searchRes.records.filter((r) => citedSet.has(r.id))
            : searchRes.records.slice(0, 4);

        const actions: BuddyActionProposal[] = (apiRes.proposedActions || []).map((a) => ({
          id: safeId('bact'),
          type: a.type,
          label: a.label,
          description: a.description,
          // Always enforce confirmation on mutating actions regardless of model output
          requiresConfirmation:
            a.requiresConfirmation ||
            a.type === 'create_journal_draft' ||
            a.type === 'create_reminder' ||
            a.type === 'save_memory',
          params: {
            route: a.route && VALID_ROUTES.has(a.route as NavSection) ? (a.route as NavSection) : undefined,
            conversationId: a.conversationId,
            journalId: a.journalId,
            date: a.date,
            time: a.time,
            monthKey: a.monthKey,
            title: a.title,
            content: a.content,
            mood: a.mood && VALID_MOODS.has(a.mood as MoodType) ? (a.mood as MoodType) : undefined,
            category:
              a.category && VALID_MEM_CATEGORIES.has(a.category as MemoryCategory)
                ? (a.category as MemoryCategory)
                : undefined,
            prompt: a.prompt,
          },
        }));

        const botMsg: BuddyMessage = {
          id: safeId('bmsg'),
          role: 'assistant',
          content: apiRes.verifiedAnswer,
          aiReflection: apiRes.aiReflection || undefined,
          confidence: apiRes.confidence,
          createdAtIso: new Date().toISOString(),
          records: displayCards.length > 0 ? displayCards : undefined,
          actions: actions.length > 0 ? actions : undefined,
          followUpSuggestions: apiRes.followUpSuggestions?.slice(0, 3),
        };

        const finalMsgs = [...withUser, botMsg].slice(-40);
        setMessages(finalMsgs);
        saveSnapshot(finalMsgs, nextSearches, prefs);
        flashHappy();

        if (!openRef.current) setUnread(true);
        if (prefs.autoSpeak || viaVoice) {
          void speakText(apiRes.speechReply || apiRes.verifiedAnswer);
        }
      } catch (err) {
        const errText = err instanceof Error ? err.message : 'Something went wrong reaching Solis AI Buddy.';
        const fallbackMsg: BuddyMessage = {
          id: safeId('bmsg'),
          role: 'assistant',
          content: errText,
          confidence: 'not_found',
          createdAtIso: new Date().toISOString(),
        };
        const finalMsgs = [...withUser, fallbackMsg].slice(-40);
        setMessages(finalMsgs);
        saveSnapshot(finalMsgs, nextSearches, prefs);
      } finally {
        setThinking(false);
      }
    },
    [
      input,
      uid,
      thinking,
      stopSpeaking,
      messages,
      recentSearches,
      vaultUnlocked,
      includeUnlockedVault,
      journals,
      conversations,
      memories,
      events,
      media,
      goals,
      reminders,
      moods,
      settings.memoryEnabled,
      settings.journalContextEnabled,
      settings.personality,
      settings.language,
      prefs,
      unlockedVaultItems,
      activeSection,
      routeRegistryText,
      profile?.displayName,
      saveSnapshot,
      flashHappy,
      speakText,
    ]
  );

  const toggleVoiceInput = () => {
    stopSpeaking();
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Speech recognition is unavailable in this browser. Try opening Live Voice Call instead.', 'error');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = settings.language === 'English' ? 'en-US' : 'en-US';
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          void handleSend(transcript, true);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      showToast('Could not access microphone for quick voice query.', 'error');
    }
  };

  const markActionState = (msgId: string, actionId: string, patch: Partial<BuddyActionProposal>) => {
    setMessages((prev) => {
      const next = prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              actions: m.actions?.map((a) => (a.id === actionId ? { ...a, ...patch } : a)),
            }
      );
      saveSnapshot(next, recentSearches, prefs);
      return next;
    });
  };

  const executeAction = async (msgId: string, action: BuddyActionProposal) => {
    if (!uid) return;
    setExecutingActionId(action.id);
    try {
      switch (action.type) {
        case 'navigate': {
          const target = action.params.route || 'dashboard';
          onNavigate(target, action.params.monthKey ? { monthKey: action.params.monthKey } : undefined);
          markActionState(msgId, action.id, { executed: true });
          showToast(`Opened ${getRouteInfo(target).label}.`, 'success');
          break;
        }
        case 'open_conversation': {
          if (!action.params.conversationId) break;
          onNavigate('companion', { openConversationId: action.params.conversationId });
          markActionState(msgId, action.id, { executed: true });
          break;
        }
        case 'open_journal': {
          if (!action.params.journalId) break;
          onNavigate('journal', { openJournalId: action.params.journalId });
          markActionState(msgId, action.id, { executed: true });
          break;
        }
        case 'open_date': {
          onNavigate('journal', { openJournalDate: action.params.date || todayISO() });
          markActionState(msgId, action.id, { executed: true });
          break;
        }
        case 'open_theme_studio': {
          onNavigate('settings');
          markActionState(msgId, action.id, { executed: true });
          showToast('Opened Settings — scroll to Colour Studio.', 'info');
          break;
        }
        case 'open_voice': {
          onNavigate('companion', { openVoice: true, prompt: action.params.prompt });
          markActionState(msgId, action.id, { executed: true });
          setOpen(false);
          break;
        }
        case 'open_video': {
          onNavigate('companion', { openVideo: true, prompt: action.params.prompt });
          markActionState(msgId, action.id, { executed: true });
          setOpen(false);
          break;
        }
        case 'create_journal_draft': {
          const id = await saveJournal(uid, {
            title: action.params.title || 'New Reflection Draft',
            content: action.params.content || '',
            date: action.params.date && /^\d{4}-\d{2}-\d{2}$/.test(action.params.date) ? action.params.date : todayISO(),
            mood: action.params.mood || 'peaceful',
            isDraft: true,
            isFavorite: false,
          });
          await refreshJournals();
          markActionState(msgId, action.id, { executed: true });
          showToast('Journal draft created.', 'success');
          onNavigate('journal', { openJournalId: id });
          break;
        }
        case 'create_reminder': {
          await saveReminder(uid, {
            title: action.params.title || 'Gentle check-in',
            type: 'journal',
            date: action.params.date && /^\d{4}-\d{2}-\d{2}$/.test(action.params.date) ? action.params.date : todayISO(),
            time: action.params.time && /^\d{2}:\d{2}$/.test(action.params.time) ? action.params.time : '20:00',
            repeat: 'none',
            completed: false,
            note: action.params.content,
          });
          await refreshReminders();
          markActionState(msgId, action.id, { executed: true });
          showToast('Reminder scheduled.', 'success');
          break;
        }
        case 'save_memory': {
          if (!action.params.content) break;
          await saveMemory(uid, {
            category: action.params.category || 'fact',
            content: action.params.content.slice(0, 580),
            approved: true,
            source: 'manual',
            sourceType: 'ai',
            date: todayISO(),
          });
          await refreshMemories();
          markActionState(msgId, action.id, { executed: true });
          showToast('Saved to your approved Memories.', 'success');
          break;
        }
      }
      flashHappy();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not run that action.', 'error');
    } finally {
      setExecutingActionId(null);
    }
  };

  const updatePref = (patch: Partial<BuddyPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveSnapshot(messages, recentSearches, next);
      return next;
    });
  };

  const clearHistory = () => {
    setMessages([]);
    setRecentSearches([]);
    saveSnapshot([], [], prefs);
    showToast('Solis AI Buddy history cleared.', 'info');
  };

  if (!uid || !prefs.enabled) return null;

  const sideClass = prefs.position === 'bottom-left' ? 'left-4 sm:left-6' : 'right-4 sm:right-6';
  const panelSizeClass = expanded
    ? 'w-[calc(100vw-2rem)] sm:w-[540px] h-[calc(100vh-7rem)] max-h-[760px]'
    : 'w-[calc(100vw-2rem)] sm:w-[390px] h-[540px] max-h-[calc(100vh-7rem)]';

  return (
    <div className={`fixed bottom-4 sm:bottom-6 ${sideClass} z-40 flex flex-col items-end gap-3 pointer-events-none`}>
      <AnimatePresence>
        {open && (
          <motion.section
            initial={{ opacity: 0, y: 18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.95 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={`pointer-events-auto ${panelSizeClass} ${prefs.position === 'bottom-left' ? 'self-start' : 'self-end'} flex flex-col rounded-3xl border border-[#DFD3EE] dark:border-[#3A2E4F] bg-gradient-to-b from-[#FCF9FF] via-[#F9F5FC] to-[#F6F1EA] dark:from-[#1A1424] dark:via-[#16111F] dark:to-[#120E18] shadow-[0_22px_60px_rgba(46,31,71,0.22)] overflow-hidden text-[#2E1F47] dark:text-[#F4EEFC]`}
            aria-label="Solis AI Buddy"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#E6DAF2] dark:border-[#2E2340] bg-white/75 dark:bg-[#1E1729]/85 backdrop-blur-sm shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <BuddyRobotMascot
                  expression={expression}
                  size={36}
                  themePreset={prefs.themePreset}
                  floating={false}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-serif-display text-base font-medium leading-none truncate">
                      Solis AI Buddy
                    </h2>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EFE7F8] dark:bg-[#2C203F] text-[#5C438B] dark:text-[#CCB8EE] shrink-0">
                      {routeInfo.label}
                    </span>
                  </div>
                  <p className="text-[10px] text-[#7A6894] dark:text-[#B4A2D0] mt-0.5 truncate">
                    {thinking
                      ? 'Searching your records...'
                      : listening
                        ? 'Listening to you...'
                        : speaking
                          ? 'Speaking reply...'
                          : 'Your grounded personal assistant'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('companion', { openVoice: true });
                    setOpen(false);
                  }}
                  title="Open Real-Time Live Voice Call"
                  aria-label="Start Live Voice Call"
                  className="p-1.5 rounded-lg text-[#5C438B] dark:text-[#CCB8EE] hover:bg-[#EFE7F8] dark:hover:bg-[#2C203F]"
                >
                  <Phone className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrefs((v) => !v)}
                  title="Buddy settings"
                  aria-label="Buddy settings"
                  className={`p-1.5 rounded-lg hover:bg-[#EFE7F8] dark:hover:bg-[#2C203F] ${
                    showPrefs ? 'bg-[#EFE7F8] dark:bg-[#2C203F] text-[#4B2E83]' : 'text-[#6B5B82] dark:text-[#BFAFD6]'
                  }`}
                >
                  <Settings2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  title={expanded ? 'Shrink panel' : 'Expand panel'}
                  aria-label={expanded ? 'Shrink panel' : 'Expand panel'}
                  className="p-1.5 rounded-lg text-[#6B5B82] dark:text-[#BFAFD6] hover:bg-[#EFE7F8] dark:hover:bg-[#2C203F] hidden sm:flex"
                >
                  {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  title="Minimize"
                  aria-label="Minimize Buddy"
                  className="p-1.5 rounded-lg text-[#6B5B82] dark:text-[#BFAFD6] hover:bg-[#EFE7F8] dark:hover:bg-[#2C203F]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Settings Drawer */}
            {showPrefs && (
              <div className="px-4 py-3 border-b border-[#E6DAF2] dark:border-[#2E2340] bg-[#F5EEFA] dark:bg-[#221A30] text-xs space-y-2.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">Position</span>
                  <div className="flex gap-1">
                    {(['bottom-left', 'bottom-right'] as BuddyPosition[]).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => updatePref({ position: pos })}
                        className={`px-2 py-1 rounded-lg border text-[11px] ${
                          prefs.position === pos
                            ? 'border-[#4B2E83] bg-[#4B2E83] text-white'
                            : 'border-[#D4C5E8] dark:border-[#413257]'
                        }`}
                      >
                        {pos === 'bottom-left' ? 'Left' : 'Right'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium flex items-center gap-1">
                    <Palette className="w-3 h-3" /> Mascot Look
                  </span>
                  <div className="flex gap-1">
                    {(
                      [
                        { id: 'pastel', label: 'Lavender' },
                        { id: 'cream', label: 'Cream' },
                        { id: 'match-theme', label: 'Theme' },
                      ] as Array<{ id: BuddyThemePreset; label: string }>
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => updatePref({ themePreset: t.id })}
                        className={`px-2 py-1 rounded-lg border text-[11px] ${
                          prefs.themePreset === t.id
                            ? 'border-[#4B2E83] bg-[#4B2E83] text-white'
                            : 'border-[#D4C5E8] dark:border-[#413257]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between cursor-pointer">
                  <span>Speak answers automatically</span>
                  <input
                    type="checkbox"
                    checked={prefs.autoSpeak}
                    onChange={(e) => updatePref({ autoSpeak: e.target.checked })}
                    className="accent-[#4B2E83]"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span>Use approved memories</span>
                  <input
                    type="checkbox"
                    checked={prefs.includeMemories}
                    onChange={(e) => updatePref({ includeMemories: e.target.checked })}
                    className="accent-[#4B2E83]"
                  />
                </label>

                {vaultUnlocked && (
                  <label className="flex items-center justify-between cursor-pointer text-amber-800 dark:text-amber-300">
                    <span className="flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Include unlocked Vault (opt-in)
                    </span>
                    <input
                      type="checkbox"
                      checked={includeUnlockedVault}
                      onChange={(e) => setIncludeUnlockedVault(e.target.checked)}
                      className="accent-[#4B2E83]"
                    />
                  </label>
                )}

                <div className="flex items-center justify-between pt-1 border-t border-[#DFD2EC] dark:border-[#392C4E]">
                  <button
                    type="button"
                    onClick={clearHistory}
                    className="text-[11px] text-rose-600 dark:text-rose-300 flex items-center gap-1 hover:underline"
                  >
                    <Trash2 className="w-3 h-3" /> Clear history
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updatePref({ enabled: false });
                      setOpen(false);
                      showToast('AI Buddy hidden. Re-enable anytime in Settings.', 'info');
                    }}
                    className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6] hover:underline"
                  >
                    Hide assistant
                  </button>
                </div>
              </div>
            )}

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
              {messages.length === 0 ? (
                <div className="space-y-4 py-2">
                  <div className="text-center space-y-2">
                    <BuddyRobotMascot expression={expression} size={64} themePreset={prefs.themePreset} />
                    <p className="font-serif-display text-lg text-[#2E1F47] dark:text-[#F4EEFC]">
                      Hi{profile?.displayName ? `, ${profile.displayName.split(' ')[0]}` : ''}! I'm Solis Buddy.
                    </p>
                    <p className="text-xs text-[#6B5B82] dark:text-[#BFAFD6] leading-relaxed px-2">
                      Ask about your past chats, journals, goals, or dates—or let me guide you
                      anywhere in Solis. Private Vault stays locked out unless you explicitly allow it.
                    </p>
                  </div>

                  {/* Page-contextual suggestions */}
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-medium uppercase tracking-wide text-[#7D6A97] dark:text-[#B09FC9] flex items-center gap-1">
                      <Compass className="w-3 h-3" /> Helpful on {routeInfo.label}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {routeInfo.suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void handleSend(s)}
                          className="text-left text-[11px] px-2.5 py-1.5 rounded-xl border border-[#DFD2EC] dark:border-[#392C4E] bg-white/85 dark:bg-[#21192E] hover:bg-[#F1EAF9] dark:hover:bg-[#2D223E] transition-colors"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Personal memory sample queries */}
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-medium uppercase tracking-wide text-[#7D6A97] dark:text-[#B09FC9] flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> Try asking
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {[
                        'When did I start learning DSA?',
                        'What did I write in my journal last week?',
                        'Open my December memories',
                      ].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void handleSend(s)}
                          className="text-left text-xs px-3 py-2 rounded-xl border border-[#E6DAF2] dark:border-[#312644] bg-white/70 dark:bg-[#1C1527] hover:border-[#8B72BE] flex items-center justify-between gap-2 transition-colors"
                        >
                          <span>{s}</span>
                          <ArrowRight className="w-3 h-3 opacity-50 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>

                  {recentSearches.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-[#7D6A97] dark:text-[#B09FC9] flex items-center gap-1">
                        <History className="w-3 h-3" /> Recent searches
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {recentSearches.slice(0, 4).map((rs) => (
                          <button
                            key={rs}
                            type="button"
                            onClick={() => void handleSend(rs)}
                            className="text-[11px] px-2.5 py-1 rounded-lg bg-[#EFE8F7] dark:bg-[#271E36] text-[#56417A] dark:text-[#D5C3F0] hover:opacity-85 truncate max-w-[210px]"
                          >
                            {rs}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`space-y-2 ${msg.role === 'user' ? 'flex flex-col items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#4B2E83] text-white rounded-br-sm'
                          : 'bg-white dark:bg-[#1E1729] border border-[#E6DAF2] dark:border-[#322745] text-[#2E1F47] dark:text-[#F4EEFC] rounded-bl-sm'
                      }`}
                    >
                      {msg.role === 'assistant' && msg.confidence && (
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span
                            className={`inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                              msg.confidence === 'verified'
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                : msg.confidence === 'partial'
                                  ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                  : msg.confidence === 'not_found'
                                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                    : 'bg-[#EFE7F8] dark:bg-[#2C203F] text-[#5C438B] dark:text-[#CCB8EE]'
                            }`}
                          >
                            {msg.confidence === 'verified' && <ShieldCheck className="w-2.5 h-2.5" />}
                            {msg.confidence === 'verified'
                              ? 'Verified from your records'
                              : msg.confidence === 'partial'
                                ? 'Partial match'
                                : msg.confidence === 'not_found'
                                  ? 'No record found'
                                  : 'App guidance'}
                          </span>
                          <button
                            type="button"
                            onClick={() => (speaking ? stopSpeaking() : void speakText(msg.content))}
                            title={speaking ? 'Stop speaking' : 'Read aloud'}
                            className="p-0.5 opacity-65 hover:opacity-100"
                          >
                            {speaking ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                          </button>
                        </div>
                      )}

                      <p className="whitespace-pre-wrap">{msg.content}</p>

                      {msg.aiReflection && (
                        <div className="mt-2 pt-2 border-t border-[#EEE6F6] dark:border-[#2E2340] text-[11px] text-[#635080] dark:text-[#CEBEE6] italic">
                          <span className="not-italic font-medium text-[9px] uppercase tracking-wide opacity-75 block mb-0.5">
                            AI Reflection
                          </span>
                          {msg.aiReflection}
                        </div>
                      )}
                    </div>

                    {/* Verified related record cards */}
                    {msg.records && msg.records.length > 0 && (
                      <div className="w-full space-y-1.5">
                        {msg.records.map((rec) => (
                          <div
                            key={rec.id}
                            className="rounded-2xl border border-[#DFD2EC] dark:border-[#362A4A] bg-white/90 dark:bg-[#191323] p-3 space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#EFE7F8] dark:bg-[#2C203F] text-[#5C438B] dark:text-[#CCB8EE]">
                                {kindBadgeLabel(rec.kind)}
                              </span>
                              <span className="text-[10px] tabular-nums text-[#7D6A97] dark:text-[#B09FC9]">
                                {rec.date}
                              </span>
                            </div>
                            <p className="font-medium text-[#2E1F47] dark:text-[#F4EEFC] truncate">
                              {rec.title}
                            </p>
                            <p className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6] line-clamp-2">
                              {rec.excerpt}
                            </p>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {rec.conversationId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onNavigate('companion', { openConversationId: rec.conversationId })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#4B2E83] text-white text-[10px] font-medium hover:bg-[#3B236A]"
                                >
                                  <MessageCircle className="w-2.5 h-2.5" />
                                  Open Original Chat
                                </button>
                              )}
                              {rec.journalId && (
                                <button
                                  type="button"
                                  onClick={() => onNavigate('journal', { openJournalId: rec.journalId })}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#D4C5E8] dark:border-[#413257] text-[#4B2E83] dark:text-[#D5C3F0] text-[10px] font-medium hover:bg-[#F3ECFA] dark:hover:bg-[#251C34]"
                                >
                                  <BookOpen className="w-2.5 h-2.5" />
                                  View Associated Journal
                                </button>
                              )}
                              {rec.kind === 'event' && rec.date && (
                                <button
                                  type="button"
                                  onClick={() => onNavigate('journal', { openJournalDate: rec.date })}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#D4C5E8] dark:border-[#413257] text-[#4B2E83] dark:text-[#D5C3F0] text-[10px] font-medium"
                                >
                                  <Calendar className="w-2.5 h-2.5" />
                                  Open Date
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Allow-listed action proposal cards */}
                    {msg.actions && msg.actions.length > 0 && (
                      <div className="w-full space-y-1.5">
                        {msg.actions.map((act) => (
                          <div
                            key={act.id}
                            className="rounded-xl border border-[#CFC0E5] dark:border-[#43345C] bg-[#F4EEF9] dark:bg-[#221A30] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-medium truncate">{act.label}</p>
                              <p className="text-[10px] text-[#6B5B82] dark:text-[#BFAFD6] line-clamp-1">
                                {act.description}
                              </p>
                            </div>
                            {act.executed ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 shrink-0">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Done
                              </span>
                            ) : act.dismissed ? (
                              <span className="text-[10px] opacity-60 shrink-0">Dismissed</span>
                            ) : (
                              <div className="flex items-center gap-1 shrink-0">
                                {act.requiresConfirmation && (
                                  <button
                                    type="button"
                                    onClick={() => markActionState(msg.id, act.id, { dismissed: true })}
                                    className="px-2 py-1 rounded-lg border border-[#CFC0E5] text-[10px]"
                                  >
                                    Cancel
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={executingActionId === act.id}
                                  onClick={() => void executeAction(msg.id, act)}
                                  className="px-2.5 py-1 rounded-lg bg-[#4B2E83] text-white text-[10px] font-medium inline-flex items-center gap-1"
                                >
                                  {act.requiresConfirmation ? (
                                    <>
                                      <Check className="w-3 h-3" /> Confirm
                                    </>
                                  ) : (
                                    <>
                                      Go <ArrowRight className="w-2.5 h-2.5" />
                                    </>
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Follow-up suggestions */}
                    {msg.role === 'assistant' && msg.followUpSuggestions && msg.followUpSuggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {msg.followUpSuggestions.map((fu) => (
                          <button
                            key={fu}
                            type="button"
                            onClick={() => void handleSend(fu)}
                            className="text-[10px] px-2.5 py-1 rounded-lg border border-[#DFD2EC] dark:border-[#392C4E] bg-white/75 dark:bg-[#1E1729] hover:bg-[#EFE7F8] dark:hover:bg-[#2C203F] text-[#5C438B] dark:text-[#CCB8EE]"
                          >
                            {fu}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}

              {thinking && (
                <div className="flex items-center gap-2 text-xs text-[#6B5B82] dark:text-[#BFAFD6] pl-1">
                  <motion.span
                    className="inline-block w-2 h-2 rounded-full bg-[#8B72BE]"
                    animate={{ opacity: [0.3, 1, 0.3] }}
                    transition={{ duration: 0.9, repeat: Infinity }}
                  />
                  <span>Checking your Solis memories & chats...</span>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                void handleSend();
              }}
              className="p-3 border-t border-[#E6DAF2] dark:border-[#2E2340] bg-white/80 dark:bg-[#1C1527]/90 space-y-2 shrink-0"
            >
              <div className="flex items-center justify-between text-[10px] text-[#7D6A97] dark:text-[#B09FC9] px-1">
                <span className="inline-flex items-center gap-1">
                  <Lock className="w-2.5 h-2.5" />
                  {vaultUnlocked && includeUnlockedVault
                    ? 'Unlocked Vault opt-in active'
                    : 'Private Vault excluded'}
                </span>
                {speaking && (
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    className="text-[#4B2E83] dark:text-[#D5C3F0] font-medium hover:underline"
                  >
                    Stop speaking
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  title={listening ? 'Stop listening' : 'Ask by voice'}
                  aria-label={listening ? 'Stop listening' : 'Ask by voice'}
                  className={`p-2 rounded-xl border transition-colors shrink-0 ${
                    listening
                      ? 'border-rose-400 bg-rose-500 text-white'
                      : 'border-[#D4C5E8] dark:border-[#413257] text-[#5C438B] dark:text-[#CCB8EE] hover:bg-[#EFE7F8] dark:hover:bg-[#2C203F]'
                  }`}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
                <input
                  type="text"
                  value={input}
                  disabled={!stateLoaded && messages.length === 0 && !uid}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about your memories, chats, or navigate..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-xs focus:outline-none focus:border-[#4B2E83]"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || thinking}
                  aria-label="Send message"
                  className="p-2 rounded-xl bg-[#4B2E83] hover:bg-[#3B236A] disabled:opacity-45 text-white shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Floating Robot Launcher */}
      <motion.button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setUnread(false);
        }}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        aria-label={open ? 'Close Solis AI Buddy' : 'Open Solis AI Buddy'}
        title="Solis AI Buddy"
        className={`pointer-events-auto relative rounded-full p-1.5 bg-white/85 dark:bg-[#1D1629]/90 border border-[#DFD2EC] dark:border-[#3E3154] shadow-[0_10px_28px_rgba(75,46,131,0.24)] backdrop-blur-md transition-colors ${
          prefs.position === 'bottom-left' ? 'self-start' : 'self-end'
        }`}
      >
        {open ? (
          <div className="w-12 h-12 rounded-full bg-[#4B2E83] text-white flex items-center justify-center">
            <X className="w-5 h-5" />
          </div>
        ) : (
          <BuddyRobotMascot expression={expression} size={56} themePreset={prefs.themePreset} />
        )}
        {unread && !open && (
          <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-rose-500 border-2 border-white dark:border-[#1D1629]" />
        )}
      </motion.button>
    </div>
  );
}
