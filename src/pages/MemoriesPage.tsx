import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  Film,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  MessageCircle,
  Play,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import {
  deleteCollection,
  deleteEvent,
  deleteMemory,
  deleteRecap,
  getUserFriendlyError,
  saveCollection,
  saveEvent,
  saveMemory,
  saveRecap,
  toggleJournalFavorite,
  toggleRecapFavorite,
  updateConversationMeta,
  updateJournalFlags,
  updateMediaItemFields,
} from '../lib/firestore';
import {
  generateMemoryReel,
  generatePeriodRecap,
  suggestMemoriesAndConnections,
  type MemoryReelPlan,
} from '../lib/api';
import { ASSETS, formatDateShort, MOOD_MAP, todayISO } from '../lib/constants';
import { SafeImage } from '../components/SafeImage';
import { MemoryReelPlayer } from '../components/MemoryReelPlayer';
import { SendToVaultButton } from '../components/vault/SendToVaultButton';
import type { MemoryCategory, MemoryCollection, RecapItem } from '../types';

type MemoriesTab =
  | 'all'
  | 'chats'
  | 'journals'
  | 'videos'
  | 'photos'
  | 'ai'
  | 'collections';

type RecapPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly';

interface MemoriesPageProps {
  initialMonth?: string;
  onConsumeInitialMonth?: () => void;
  onOpenJournal?: (journalId: string) => void;
  onOpenConversation?: (conversationId: string) => void;
  onOpenVideoDiary?: () => void;
}

function getWeekBounds(dateStr: string): { start: string; end: string; key: string; label: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const day = dt.getDay();
  const startDt = new Date(dt);
  startDt.setDate(dt.getDate() - day);
  const endDt = new Date(startDt);
  endDt.setDate(startDt.getDate() + 6);
  const fmt = (x: Date) =>
    `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const start = fmt(startDt);
  const end = fmt(endDt);
  return {
    start,
    end,
    key: `w_${start}`,
    label: `${formatDateShort(start)} – ${formatDateShort(end)}`,
  };
}

export function MemoriesPage({
  initialMonth,
  onConsumeInitialMonth,
  onOpenJournal,
  onOpenConversation,
  onOpenVideoDiary,
}: MemoriesPageProps) {
  const { user, settings } = useAuth();
  const {
    journals,
    conversations,
    memories,
    moods,
    media,
    events,
    recaps,
    collections,
    refreshJournals,
    refreshConversations,
    refreshMemories,
    refreshMedia,
    refreshEvents,
    refreshRecaps,
    refreshCollections,
  } = useData();
  const { showToast } = useToast();

  const today = todayISO();
  const todayMonthDay = today.slice(5);
  const currentYear = today.slice(0, 4);

  const [tab, setTab] = useState<MemoriesTab>('all');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [favOnly, setFavOnly] = useState(false);

  // Video reel state
  const [recapMonth, setRecapMonth] = useState(initialMonth || today.slice(0, 7));
  const [reelScope, setReelScope] = useState<'month' | 'all'>('month');
  const [creatingReel, setCreatingReel] = useState(false);
  const [activeReel, setActiveReel] = useState<{
    plan: MemoryReelPlan;
    monthLabel: string;
    periodKey: string;
  } | null>(null);

  // Multi-period recap builder state
  const [recapPeriodType, setRecapPeriodType] = useState<RecapPeriod>('monthly');
  const [recapDate, setRecapDate] = useState(today);
  const [recapYear, setRecapYear] = useState(currentYear);
  const [generating, setGenerating] = useState(false);
  const [draftRecap, setDraftRecap] = useState<{
    id?: string;
    periodType: RecapPeriod;
    periodKey: string;
    title: string;
    story: string;
    events: string[];
    highlights: string[];
    achievements: string[];
    moodSummary: string;
    reflectionPrompt: string;
    mediaIds: string[];
  } | null>(null);
  const [savingRecap, setSavingRecap] = useState(false);

  // AI memory suggestions & cross-date connections
  const [suggestingMemories, setSuggestingMemories] = useState(false);
  const [pendingSuggestions, setPendingSuggestions] = useState<
    Array<{
      category: MemoryCategory;
      content: string;
      date: string;
      sourceType: 'chat' | 'journal' | 'video' | 'photo' | 'ai';
      sourceId?: string;
    }>
  >([]);
  const [connections, setConnections] = useState<
    Array<{ title: string; description: string; dates: string[] }>
  >([]);

  // Life events
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState(today);
  const [eventDesc, setEventDesc] = useState('');

  // Collections / Albums (references only — no duplication)
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [colName, setColName] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [activeColId, setActiveColId] = useState<string | null>(null);
  const [addingItemOpen, setAddingItemOpen] = useState(false);

  useEffect(() => {
    if (initialMonth) {
      setRecapMonth(initialMonth);
      setReelScope('month');
      setTab('ai');
      onConsumeInitialMonth?.();
    }
  }, [initialMonth, onConsumeInitialMonth]);

  const q = search.trim().toLowerCase();
  const matchText = (...parts: Array<string | undefined>) =>
    !q || parts.some((p) => (p || '').toLowerCase().includes(q));
  const matchMonth = (dateStr?: string) => !monthFilter || (dateStr || '').startsWith(monthFilter);

  const savedChats = useMemo(
    () =>
      conversations.filter(
        (c) =>
          c.isMemory &&
          matchText(c.title, c.lastMessagePreview) &&
          matchMonth(c.dateKey)
      ),
    [conversations, q, monthFilter]
  );

  const savedJournals = useMemo(
    () =>
      journals.filter(
        (j) =>
          (j.isMemory || j.isFavorite) &&
          (!favOnly || j.isFavorite) &&
          matchText(j.title, j.content, (j.tags || []).join(' ')) &&
          matchMonth(j.date)
      ),
    [journals, favOnly, q, monthFilter]
  );

  const savedVideos = useMemo(
    () =>
      media.filter(
        (m) =>
          m.type === 'video' &&
          (m.isMemory || m.isFavorite) &&
          (!favOnly || m.isFavorite) &&
          matchText(m.title, m.description, m.aiSummary) &&
          matchMonth(m.date)
      ),
    [media, favOnly, q, monthFilter]
  );

  const savedPhotos = useMemo(
    () =>
      media.filter(
        (m) =>
          m.type === 'photo' &&
          (m.isMemory || m.isFavorite) &&
          (!favOnly || m.isFavorite) &&
          matchText(m.title, m.description) &&
          matchMonth(m.date)
      ),
    [media, favOnly, q, monthFilter]
  );

  const filteredMemories = useMemo(
    () =>
      memories.filter(
        (m) =>
          (!favOnly || m.isFavorite) &&
          matchText(m.content, m.category, m.collectionName) &&
          matchMonth(m.date)
      ),
    [memories, favOnly, q, monthFilter]
  );

  const filteredRecaps = useMemo(
    () =>
      recaps.filter(
        (r) =>
          (!favOnly || r.isFavorite) &&
          matchText(r.title, r.story, r.periodKey) &&
          (!monthFilter || r.periodKey.includes(monthFilter))
      ),
    [recaps, favOnly, q, monthFilter]
  );

  const onThisDay = useMemo(
    () =>
      journals.filter(
        (j) => j.date.slice(5) === todayMonthDay && j.date.slice(0, 4) !== currentYear
      ),
    [journals, todayMonthDay, currentYear]
  );

  const availableMonths = useMemo(() => {
    const s = new Set<string>();
    journals.forEach((j) => j.date && s.add(j.date.slice(0, 7)));
    media.forEach((m) => m.monthKey && s.add(m.monthKey));
    conversations.forEach((c) => c.dateKey && s.add(c.dateKey.slice(0, 7)));
    return Array.from(s).sort().reverse();
  }, [journals, media, conversations]);

  const allPhotos = useMemo(
    () => media.filter((m) => m.type === 'photo' && m.storageUrl),
    [media]
  );
  const monthPhotos = useMemo(
    () => allPhotos.filter((m) => m.monthKey === recapMonth),
    [allPhotos, recapMonth]
  );
  const reelPhotos = useMemo(
    () => (reelScope === 'month' && monthPhotos.length > 0 ? monthPhotos : allPhotos).slice(0, 20),
    [reelScope, monthPhotos, allPhotos]
  );
  const selectedMonthLabel = useMemo(() => {
    if (reelScope === 'all' || monthPhotos.length === 0) return 'All Memories';
    const [y, m] = recapMonth.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [recapMonth, reelScope, monthPhotos.length]);

  const handleCreateAiMemoryVideo = async () => {
    if (reelPhotos.length === 0) {
      showToast('Upload or import at least one photo into your Gallery first.', 'info');
      return;
    }
    setCreatingReel(true);
    try {
      const mJournals = journals
        .filter((j) => (reelScope === 'all' ? true : j.date.startsWith(recapMonth)))
        .slice(0, 15)
        .map((j) => ({ date: j.date, title: j.title, mood: j.mood, excerpt: j.content.slice(0, 300) }));
      const mMoods = moods
        .filter((md) => (reelScope === 'all' ? true : md.date.startsWith(recapMonth)))
        .slice(0, 25)
        .map((md) => ({ date: md.date, mood: md.mood, intensity: md.intensity }));

      const plan = await generateMemoryReel({
        monthLabel: selectedMonthLabel,
        items: reelPhotos.map((p) => ({
          id: p.id,
          title: p.title,
          date: p.date,
          description: p.description || '',
          url: p.storageUrl,
        })),
        journals: mJournals,
        moods: mMoods,
      });
      setActiveReel({ plan, monthLabel: selectedMonthLabel, periodKey: recapMonth });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not build memory video.', 'error');
    } finally {
      setCreatingReel(false);
    }
  };

  const handleSaveReelToRecaps = async (plan: MemoryReelPlan) => {
    if (!user || !activeReel) return;
    try {
      await saveRecap(user.uid, {
        periodType: 'monthly',
        periodKey: activeReel.periodKey,
        title: plan.title,
        story: plan.narrationScript || plan.subtitle,
        events: [`theme:${plan.theme}`, `music:${plan.musicVibe}`],
        highlights: plan.slides.map((s) => `${s.dateLabel}: ${s.caption}`),
        moodSummary: plan.subtitle,
        mediaIds: plan.slides.map((s) => s.mediaId),
      });
      await refreshRecaps();
      showToast('AI memory reel saved to your recaps.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save memory reel.', 'error');
    }
  };

  const replaySavedRecapAsReel = (rec: RecapItem) => {
    const ids = rec.mediaIds || [];
    const matchedPhotos = ids
      .map((id) => media.find((m) => m.id === id && m.type === 'photo' && m.storageUrl))
      .filter((m): m is (typeof media)[number] => Boolean(m));
    if (matchedPhotos.length === 0) {
      showToast('No stored photos are linked to this recap yet.', 'info');
      return;
    }
    const label = rec.periodKey.includes('-') && rec.periodKey.length === 7
      ? (() => {
          const [y, m] = rec.periodKey.split('-').map(Number);
          return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        })()
      : rec.periodKey;
    const themeMeta = rec.events?.find((ev) => ev.startsWith('theme:'))?.replace('theme:', '') as MemoryReelPlan['theme'] | undefined;
    const musicMeta = rec.events?.find((ev) => ev.startsWith('music:'))?.replace('music:', '') as MemoryReelPlan['musicVibe'] | undefined;
    const motions: MemoryReelPlan['slides'][number]['motion'][] = ['zoom-in', 'pan-right', 'zoom-out', 'pan-left'];
    setActiveReel({
      monthLabel: label,
      periodKey: rec.periodKey,
      plan: {
        title: rec.title,
        subtitle: rec.moodSummary || `${label} · Moments kept`,
        theme: themeMeta && ['warm-film', 'botanical', 'golden-hour', 'midnight'].includes(themeMeta) ? themeMeta : 'warm-film',
        musicVibe: musicMeta && ['calm-piano', 'warm-ambient', 'lofi-breeze'].includes(musicMeta) ? musicMeta : 'warm-ambient',
        narrationScript: rec.story.slice(0, 450),
        slides: matchedPhotos.map((p, idx) => {
          const savedHighlight = rec.highlights?.[idx] || '';
          const caption = savedHighlight.includes(': ') ? savedHighlight.split(': ').slice(1).join(': ') : savedHighlight || p.title;
          return {
            mediaId: p.id,
            caption,
            dateLabel: formatDateShort(p.date),
            motion: motions[idx % motions.length],
            filter: 'warm',
          };
        }),
      },
    });
  };

  const handleGenerateRecap = async () => {
    let periodKey = recapMonth;
    let periodLabel = recapMonth;
    let inRange = (d: string) => d.startsWith(recapMonth);

    if (recapPeriodType === 'daily') {
      periodKey = recapDate;
      periodLabel = formatDateShort(recapDate);
      inRange = (d: string) => d === recapDate;
    } else if (recapPeriodType === 'weekly') {
      const bounds = getWeekBounds(recapDate);
      periodKey = bounds.key;
      periodLabel = `Week of ${bounds.label}`;
      inRange = (d: string) => d >= bounds.start && d <= bounds.end;
    } else if (recapPeriodType === 'monthly') {
      const [y, m] = recapMonth.split('-').map(Number);
      periodKey = recapMonth;
      periodLabel = new Date(y, m - 1, 1).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
      });
      inRange = (d: string) => d.startsWith(recapMonth);
    } else {
      periodKey = recapYear;
      periodLabel = `Year ${recapYear}`;
      inRange = (d: string) => d.startsWith(recapYear);
    }

    const rJournals = journals
      .filter((j) => inRange(j.date))
      .map((j) => ({ date: j.date, title: j.title, mood: j.mood, excerpt: j.content.slice(0, 600) }));
    const rMoods = moods
      .filter((md) => inRange(md.date))
      .map((md) => ({ date: md.date, mood: md.mood, intensity: md.intensity }));
    const rEvents = events
      .filter((ev) => inRange(ev.date))
      .map((ev) => ({ date: ev.date, title: ev.title, description: ev.description }));
    const rMedia = media.filter((med) => inRange(med.date));
    const rChats = conversations
      .filter((c) => inRange(c.dateKey || ''))
      .slice(0, 10)
      .map((c) => ({ title: c.title, preview: c.lastMessagePreview || '' }));

    if (rJournals.length === 0 && rMoods.length === 0 && rEvents.length === 0 && rMedia.length === 0 && rChats.length === 0) {
      showToast(`No saved activity found for ${periodLabel}.`, 'info');
      return;
    }

    // Deduplicate against an existing recap for the same periodType + periodKey
    const existing = recaps.find((r) => r.periodType === recapPeriodType && r.periodKey === periodKey);

    setGenerating(true);
    try {
      const res = await generatePeriodRecap({
        periodType: recapPeriodType,
        periodLabel,
        journals: rJournals,
        moods: rMoods,
        events: rEvents,
        mediaTitles: rMedia.map((m) => m.title),
        chatSummaries: rChats,
      });
      setDraftRecap({
        id: existing?.id,
        periodType: recapPeriodType,
        periodKey,
        ...res,
        mediaIds: rMedia.slice(0, 20).map((m) => m.id),
      });
      if (existing) {
        showToast(`Updating existing ${recapPeriodType} recap for ${periodLabel}.`, 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not generate recap.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveRecap = async () => {
    if (!user || !draftRecap) return;
    setSavingRecap(true);
    try {
      await saveRecap(
        user.uid,
        {
          periodType: draftRecap.periodType,
          periodKey: draftRecap.periodKey,
          title: draftRecap.title,
          story: draftRecap.story,
          events: draftRecap.events,
          highlights: draftRecap.highlights,
          achievements: draftRecap.achievements,
          moodSummary: draftRecap.moodSummary,
          reflectionPrompt: draftRecap.reflectionPrompt,
          mediaIds: draftRecap.mediaIds,
        },
        draftRecap.id
      );
      await refreshRecaps();
      setDraftRecap(null);
      showToast('Recap saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save recap.', 'error');
    } finally {
      setSavingRecap(false);
    }
  };

  const handleSuggestMemories = async () => {
    if (!user) return;
    if (journals.length === 0 && conversations.length === 0 && media.length === 0) {
      showToast('Add a journal, chat, or photo first so Solis can spot meaningful memories.', 'info');
      return;
    }
    setSuggestingMemories(true);
    try {
      const existingTexts = memories.map((m) => m.content.trim().toLowerCase());
      const res = await suggestMemoriesAndConnections({
        journals: journals.slice(0, 20).map((j) => ({
          id: j.id,
          date: j.date,
          title: j.title,
          mood: j.mood,
          excerpt: j.content.slice(0, 350),
        })),
        conversations: conversations.slice(0, 15).map((c) => ({
          id: c.id,
          date: c.dateKey,
          title: c.title,
          preview: c.lastMessagePreview || '',
        })),
        mediaTitles: media.slice(0, 20).map((m) => ({
          id: m.id,
          date: m.date,
          title: m.title,
          type: m.type,
        })),
        existingMemories: memories.map((m) => m.content),
      });

      const deduped = (res.suggestions || []).filter(
        (s) => !existingTexts.includes(s.content.trim().toLowerCase())
      );

      setConnections(res.connections || []);

      if (settings.askBeforeSavingMemory === false && deduped.length > 0) {
        for (const s of deduped) {
          await saveMemory(user.uid, {
            category: s.category,
            content: s.content,
            approved: true,
            source: 'ai_suggested',
            sourceType: s.sourceType,
            sourceId: s.sourceId,
            date: s.date,
          });
        }
        await refreshMemories();
        setPendingSuggestions([]);
        showToast(`Saved ${deduped.length} new AI memories.`, 'success');
      } else {
        setPendingSuggestions(deduped);
        showToast(
          deduped.length > 0
            ? `Found ${deduped.length} suggested memories to review.`
            : 'No new duplicate-free memories found right now.',
          'info'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not analyze memories.', 'error');
    } finally {
      setSuggestingMemories(false);
    }
  };

  const approveSuggestion = async (idx: number) => {
    if (!user) return;
    const item = pendingSuggestions[idx];
    if (!item) return;
    try {
      await saveMemory(user.uid, {
        category: item.category,
        content: item.content,
        approved: true,
        source: 'ai_suggested',
        sourceType: item.sourceType,
        sourceId: item.sourceId,
        date: item.date,
      });
      setPendingSuggestions((prev) => prev.filter((_, i) => i !== idx));
      await refreshMemories();
      showToast('Memory saved.', 'success');
    } catch (err) {
      showToast(getUserFriendlyError(err), 'error');
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !eventTitle.trim()) return;
    try {
      await saveEvent(user.uid, {
        title: eventTitle.trim(),
        date: eventDate,
        description: eventDesc.trim(),
        isImportant: true,
      });
      setEventTitle('');
      setEventDesc('');
      await refreshEvents();
      showToast('Milestone saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add event.', 'error');
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !colName.trim()) return;
    try {
      const id = await saveCollection(user.uid, {
        name: colName.trim(),
        description: colDesc.trim(),
        journalIds: [],
        conversationIds: [],
        mediaIds: [],
        memoryIds: [],
      });
      setColName('');
      setColDesc('');
      setShowNewCollection(false);
      setActiveColId(id);
      await refreshCollections();
      showToast('Collection created.', 'success');
    } catch (err) {
      showToast(getUserFriendlyError(err), 'error');
    }
  };

  const activeCollection = useMemo(
    () => collections.find((c) => c.id === activeColId) || collections[0] || null,
    [collections, activeColId]
  );

  const toggleCollectionRef = async (
    col: MemoryCollection,
    field: 'journalIds' | 'conversationIds' | 'mediaIds' | 'memoryIds',
    refId: string
  ) => {
    if (!user) return;
    const curr = col[field] || [];
    const next = curr.includes(refId) ? curr.filter((x) => x !== refId) : [...curr, refId];
    try {
      await saveCollection(
        user.uid,
        {
          name: col.name,
          description: col.description || '',
          journalIds: field === 'journalIds' ? next : col.journalIds || [],
          conversationIds: field === 'conversationIds' ? next : col.conversationIds || [],
          mediaIds: field === 'mediaIds' ? next : col.mediaIds || [],
          memoryIds: field === 'memoryIds' ? next : col.memoryIds || [],
        },
        col.id
      );
      await refreshCollections();
    } catch (err) {
      showToast(getUserFriendlyError(err), 'error');
    }
  };

  const editSavedRecap = (rec: RecapItem) => {
    setDraftRecap({
      id: rec.id,
      periodType: rec.periodType,
      periodKey: rec.periodKey,
      title: rec.title,
      story: rec.story,
      events: rec.events || [],
      highlights: rec.highlights || [],
      achievements: rec.achievements || [],
      moodSummary: rec.moodSummary || '',
      reflectionPrompt: rec.reflectionPrompt || '',
      mediaIds: rec.mediaIds || [],
    });
    setTab('ai');
  };

  const tabItems: Array<{ id: MemoriesTab; label: string; count?: number }> = [
    { id: 'all', label: 'All' },
    { id: 'chats', label: 'Saved Chats', count: savedChats.length },
    { id: 'journals', label: 'Saved Journals', count: savedJournals.length },
    { id: 'videos', label: 'Saved Videos', count: savedVideos.length },
    { id: 'photos', label: 'Saved Photos', count: savedPhotos.length },
    { id: 'ai', label: 'AI & Recaps', count: filteredRecaps.length + filteredMemories.length },
    { id: 'collections', label: 'Collections', count: collections.length },
  ];

  return (
    <div className="space-y-6">
      <div className="relative rounded-2xl overflow-hidden min-h-[185px] flex items-end p-6 sm:p-7 border border-[#E6E2DA] dark:border-[#2A302C]">
        <SafeImage
          src={ASSETS.memoriesCover}
          alt="Instant prints and pressed fern on warm paper cloth"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#161412]/85 via-[#161412]/45 to-transparent" />
        <div className="relative z-10 text-white max-w-2xl">
          <h1 className="font-serif-display text-3xl sm:text-4xl font-normal">Memories Hub</h1>
          <p className="text-sm text-white/80 mt-1.5">
            One calm archive linking your saved chats, journals, videos, photos, AI memories, recaps, and collections—without duplicating files.
          </p>
        </div>
      </div>

      {/* Hub Tabs & Filters */}
      <div className="space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {tabItems.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors border ${
                tab === t.id
                  ? 'bg-[#2F5D50] text-white border-[#2F5D50] dark:bg-[#6BA894] dark:text-[#0F1110] dark:border-[#6BA894]'
                  : 'bg-white dark:bg-[#161917] border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
              }`}
            >
              <span>{t.label}</span>
              {typeof t.count === 'number' && (
                <span className={`text-[10px] font-mono ${tab === t.id ? 'opacity-80' : 'text-[#6E6A63]'}`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {tab !== 'collections' && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[180px] max-w-sm">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#6E6A63]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search memories..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-xs focus:outline-none focus:border-[#2F5D50]"
              />
            </div>
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-xs font-mono"
            >
              <option value="">All months</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setFavOnly((f) => !f)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium ${
                favOnly
                  ? 'border-[#B45309] bg-[#FFFBEB] dark:bg-[#241C0F] text-[#B45309]'
                  : 'border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-[#6E6A63]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${favOnly ? 'fill-current' : ''}`} />
              Favorites
            </button>
          </div>
        )}
      </div>

      {/* SAVED CHATS */}
      {(tab === 'all' || tab === 'chats') && (
        <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-serif-display text-xl font-medium flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
              Saved Chats
            </h2>
            <span className="text-xs font-mono text-[#6E6A63]">{savedChats.length}</span>
          </div>
          {savedChats.length === 0 ? (
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
              Bookmark any meaningful conversation in Companion or the Chats sidebar to keep a reference here.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {savedChats.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] flex flex-col justify-between gap-3"
                >
                  <div>
                    <p className="text-[11px] font-mono text-[#6E6A63]">
                      {c.dateKey || 'Saved chat'} · {c.messageCount || 0} messages
                    </p>
                    <p className="font-serif-display text-lg font-medium mt-0.5 truncate">{c.title}</p>
                    {c.lastMessagePreview && (
                      <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] line-clamp-2 mt-1">
                        {c.lastMessagePreview}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C]">
                    <div className="flex items-center gap-2">
                      {onOpenConversation && (
                        <button
                          type="button"
                          onClick={() => onOpenConversation(c.id)}
                          className="text-xs font-medium text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                        >
                          Open chat
                        </button>
                      )}
                      {c.journalId && onOpenJournal && (
                        <button
                          type="button"
                          onClick={() => onOpenJournal(c.journalId!)}
                          className="inline-flex items-center gap-1 text-xs text-[#6E6A63] hover:text-[#2F5D50]"
                        >
                          <Link2 className="w-3 h-3" />
                          Journal
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        await updateConversationMeta(user.uid, c.id, { isMemory: false });
                        await refreshConversations();
                        showToast('Removed from Memories (original chat kept).', 'info');
                      }}
                      title="Remove from Memories (keeps original chat)"
                      className="text-[11px] text-[#6E6A63] hover:text-[#9F1239]"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SAVED JOURNALS */}
      {(tab === 'all' || tab === 'journals') && (
        <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-serif-display text-xl font-medium flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
              Saved Journals
            </h2>
            <span className="text-xs font-mono text-[#6E6A63]">{savedJournals.length}</span>
          </div>
          {savedJournals.length === 0 ? (
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
              Bookmark or star any journal entry to keep it referenced here.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {savedJournals.map((j) => (
                <div
                  key={j.id}
                  className="p-4 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] flex flex-col justify-between gap-3"
                >
                  <div>
                    <p className="text-[11px] font-mono text-[#6E6A63]">
                      {formatDateShort(j.date)} · {MOOD_MAP[j.mood]?.label}
                    </p>
                    <p className="font-serif-display text-lg font-medium mt-0.5 truncate">{j.title}</p>
                    <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] line-clamp-2 mt-1">
                      {j.summary || j.content}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C]">
                    <div className="flex items-center gap-3">
                      {onOpenJournal && (
                        <button
                          type="button"
                          onClick={() => onOpenJournal(j.id)}
                          className="text-xs font-medium text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                        >
                          Open journal
                        </button>
                      )}
                      {j.sourceConversationId && onOpenConversation && (
                        <button
                          type="button"
                          onClick={() => onOpenConversation(j.sourceConversationId!)}
                          className="text-xs text-[#6E6A63] hover:text-[#2F5D50]"
                        >
                          Original chat
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await toggleJournalFavorite(user.uid, j.id, !j.isFavorite);
                          await refreshJournals();
                        }}
                        className="p-1"
                        title="Toggle favorite"
                      >
                        <Star className={`w-3.5 h-3.5 ${j.isFavorite ? 'fill-[#B45309] text-[#B45309]' : 'text-[#6E6A63]'}`} />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await updateJournalFlags(user.uid, j.id, { isMemory: false, isFavorite: false });
                          await refreshJournals();
                          showToast('Removed from Memories (original journal kept).', 'info');
                        }}
                        className="text-[11px] text-[#6E6A63] hover:text-[#9F1239]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SAVED VIDEOS */}
      {(tab === 'all' || tab === 'videos') && (
        <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-serif-display text-xl font-medium flex items-center gap-2">
              <Video className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
              Saved Videos
            </h2>
            <div className="flex items-center gap-3">
              {onOpenVideoDiary && (
                <button
                  type="button"
                  onClick={onOpenVideoDiary}
                  className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                >
                  Open Video Diary
                </button>
              )}
              <span className="text-xs font-mono text-[#6E6A63]">{savedVideos.length}</span>
            </div>
          </div>
          {savedVideos.length === 0 ? (
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
              Toggle &ldquo;Save to Memories&rdquo; or star any video diary to feature it here.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {savedVideos.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] overflow-hidden"
                >
                  {v.storageUrl ? (
                    <video src={v.storageUrl} controls preload="metadata" className="w-full h-44 bg-black object-cover" />
                  ) : (
                    <div className="h-32 flex items-center justify-center text-xs text-[#6E6A63]">No preview URL</div>
                  )}
                  <div className="p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{v.title}</p>
                      <p className="text-[11px] font-mono text-[#6E6A63]">{formatDateShort(v.date)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        await updateMediaItemFields(user.uid, v.id, { isMemory: false, isFavorite: false });
                        await refreshMedia();
                        showToast('Removed from Memories (video file stays intact).', 'info');
                      }}
                      className="text-[11px] text-[#6E6A63] hover:text-[#9F1239] shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SAVED PHOTOS */}
      {(tab === 'all' || tab === 'photos') && (
        <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-serif-display text-xl font-medium flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
              Saved Photos
            </h2>
            <span className="text-xs font-mono text-[#6E6A63]">{savedPhotos.length}</span>
          </div>
          {savedPhotos.length === 0 ? (
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
              Bookmark or star photos in your Gallery to surface them here.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {savedPhotos.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl overflow-hidden border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513]"
                >
                  {p.storageUrl && (
                    <SafeImage src={p.storageUrl} alt={p.title} className="w-full aspect-[4/3] object-cover" />
                  )}
                  <div className="p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{p.title}</p>
                      <p className="text-[10px] font-mono text-[#6E6A63]">{formatDateShort(p.date)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        await updateMediaItemFields(user.uid, p.id, { isMemory: false, isFavorite: false });
                        await refreshMedia();
                        showToast('Removed from Memories (photo remains in Gallery).', 'info');
                      }}
                      title="Remove from Memories"
                      className="text-[#6E6A63] hover:text-[#9F1239] p-1"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* AI MEMORIES, CONNECTIONS, VIDEO REEL & MULTI-PERIOD RECAPS */}
      {(tab === 'all' || tab === 'ai') && (
        <div className="space-y-6">
          {/* AI-Initiated Memory Suggestions & Connections */}
          <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif-display text-xl font-medium flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
                  AI-Generated Memories &amp; Connections
                </h2>
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
                  Spot recurring themes and meaningful moments across your chats, journals, and media without duplicates.
                </p>
              </div>
              <button
                type="button"
                disabled={suggestingMemories}
                onClick={() => void handleSuggestMemories()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-xs font-medium disabled:opacity-60 whitespace-nowrap"
              >
                {suggestingMemories ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {suggestingMemories ? 'Scanning...' : 'Suggest memories & connections'}
              </button>
            </div>

            {pendingSuggestions.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C]">
                <p className="text-xs font-medium text-[#2F5D50] dark:text-[#6BA894]">
                  Suggested memories awaiting your approval
                </p>
                {pendingSuggestions.map((s, idx) => (
                  <div
                    key={`${s.content}-${idx}`}
                    className="p-3 rounded-xl bg-[#E6EFEC]/50 dark:bg-[#1C2E28]/50 border border-[#2F5D50]/20 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono text-[#6E6A63]">
                        {s.category} · {s.sourceType} · {s.date}
                      </p>
                      <p className="text-sm mt-0.5">{s.content}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void approveSuggestion(idx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2F5D50] text-white text-xs font-medium"
                      >
                        <Check className="w-3 h-3" />
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingSuggestions((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 rounded-lg text-[#6E6A63] hover:bg-black/5"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {connections.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C]">
                <p className="text-xs font-medium text-[#6E6A63]">Connected moments across dates</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {connections.map((cn, idx) => (
                    <div
                      key={`${cn.title}-${idx}`}
                      className="p-3.5 rounded-xl bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C]"
                    >
                      <p className="text-sm font-medium">{cn.title}</p>
                      <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-1">{cn.description}</p>
                      {cn.dates.length > 0 && (
                        <p className="text-[11px] font-mono text-[#2F5D50] dark:text-[#6BA894] mt-1.5">
                          {cn.dates.join(' · ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {filteredMemories.length > 0 && (
              <div className="divide-y divide-[#E6E2DA] dark:divide-[#2A302C] pt-1">
                {filteredMemories.map((mem) => (
                  <div key={mem.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono text-[#6E6A63]">
                        {mem.category} · {mem.source === 'ai_suggested' ? 'AI memory' : 'Personal note'}
                        {mem.date ? ` · ${mem.date}` : ''}
                      </p>
                      <p className="text-sm mt-0.5">{mem.content}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <SendToVaultButton
                        target={{ type: 'memory', item: mem }}
                        compact
                        onMoved={() => void refreshMemories()}
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await deleteMemory(user.uid, mem.id);
                          await refreshMemories();
                          showToast('Memory removed.', 'info');
                        }}
                        className="p-1 text-[#6E6A63] hover:text-[#9F1239] shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* AI Monthly Memory Video Maker */}
          <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-serif-display text-xl font-medium flex items-center gap-2">
                  <Film className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
                  AI memory video
                </h2>
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                  Build a cinematic recap film from your uploaded photos with captions, transitions, and gentle music.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  type="month"
                  value={recapMonth}
                  onChange={(e) => {
                    setRecapMonth(e.target.value);
                    setReelScope('month');
                  }}
                  className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs font-mono"
                />
                {allPhotos.length > 0 && monthPhotos.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setReelScope('all')}
                    className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-xs hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                  >
                    Use all {allPhotos.length} photos
                  </button>
                )}
                <button
                  type="button"
                  disabled={creatingReel || reelPhotos.length === 0}
                  onClick={() => void handleCreateAiMemoryVideo()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap"
                >
                  {creatingReel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {creatingReel ? 'Editing film...' : 'Create memory video'}
                </button>
              </div>
            </div>
            {reelPhotos.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {reelPhotos.slice(0, 10).map((p) => (
                  <div key={p.id} className="shrink-0 w-24 h-16 rounded-xl overflow-hidden border border-[#E6E2DA] dark:border-[#2A302C]">
                    <SafeImage src={p.storageUrl!} alt={p.title} className="w-full h-full object-cover" />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Daily / Weekly / Monthly / Yearly Recap Builder */}
          <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif-display text-xl font-medium">Daily, Weekly, Monthly &amp; Yearly Recaps</h2>
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
                  Re-generating a recap for the same period updates it instead of creating duplicates.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={recapPeriodType}
                  onChange={(e) => setRecapPeriodType(e.target.value as RecapPeriod)}
                  className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
                {(recapPeriodType === 'daily' || recapPeriodType === 'weekly') && (
                  <input
                    type="date"
                    value={recapDate}
                    onChange={(e) => setRecapDate(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs font-mono"
                  />
                )}
                {recapPeriodType === 'monthly' && (
                  <input
                    type="month"
                    value={recapMonth}
                    onChange={(e) => setRecapMonth(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs font-mono"
                  />
                )}
                {recapPeriodType === 'yearly' && (
                  <input
                    type="number"
                    min={2020}
                    max={2100}
                    value={recapYear}
                    onChange={(e) => setRecapYear(e.target.value)}
                    className="w-24 px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs font-mono"
                  />
                )}
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void handleGenerateRecap()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-xs font-medium disabled:opacity-60 whitespace-nowrap"
                >
                  {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {generating ? 'Writing...' : 'Generate recap'}
                </button>
              </div>
            </div>

            {draftRecap && (
              <div className="p-5 rounded-xl bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C] space-y-4">
                <div className="flex items-center justify-between text-[11px] font-mono text-[#6E6A63]">
                  <span className="uppercase">{draftRecap.periodType} · {draftRecap.periodKey}</span>
                  {draftRecap.id && <span>Updating existing recap</span>}
                </div>
                <input
                  value={draftRecap.title}
                  onChange={(e) => setDraftRecap({ ...draftRecap, title: e.target.value })}
                  className="w-full font-serif-display text-xl bg-transparent border-b border-[#E6E2DA] dark:border-[#2A302C] pb-2 focus:outline-none"
                />
                <textarea
                  rows={6}
                  value={draftRecap.story}
                  onChange={(e) => setDraftRecap({ ...draftRecap, story: e.target.value })}
                  className="w-full bg-transparent text-sm leading-relaxed focus:outline-none"
                />
                {draftRecap.moodSummary && (
                  <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                    <strong>Mood summary:</strong> {draftRecap.moodSummary}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftRecap(null)}
                    className="px-3.5 py-2 text-xs text-[#6E6A63]"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    disabled={savingRecap}
                    onClick={() => void handleSaveRecap()}
                    className="px-4 py-2 rounded-lg bg-[#2F5D50] text-white text-xs font-medium"
                  >
                    {savingRecap ? 'Saving...' : 'Save recap'}
                  </button>
                </div>
              </div>
            )}

            {filteredRecaps.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredRecaps.map((rec) => (
                  <article
                    key={rec.id}
                    className="p-5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] uppercase text-[#6E6A63]">
                        {rec.periodType} · {rec.periodKey}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!user) return;
                            await toggleRecapFavorite(user.uid, rec.id, !rec.isFavorite);
                            await refreshRecaps();
                          }}
                          className="p-0.5"
                        >
                          <Star className={`w-3.5 h-3.5 ${rec.isFavorite ? 'fill-[#B45309] text-[#B45309]' : 'text-[#6E6A63]'}`} />
                        </button>
                        {(rec.mediaIds || []).some((id) => media.some((m) => m.id === id && m.type === 'photo')) && (
                          <button
                            type="button"
                            onClick={() => replaySavedRecapAsReel(rec)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Film
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => editSavedRecap(rec)}
                          className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!user) return;
                            await deleteRecap(user.uid, rec.id);
                            await refreshRecaps();
                          }}
                          className="text-[#6E6A63] hover:text-[#9F1239]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <h3 className="font-serif-display text-lg font-medium">{rec.title}</h3>
                    <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] line-clamp-4 leading-relaxed">
                      {rec.story}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* COLLECTIONS / ALBUMS */}
      {tab === 'collections' && (
        <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-serif-display text-xl font-medium flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
                Collections &amp; Albums
              </h2>
              <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
                Group related chats, journals, photos, videos, and memories using references only—no files are copied.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewCollection((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F5D50] text-white text-xs font-medium shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              New collection
            </button>
          </div>

          {showNewCollection && (
            <form
              onSubmit={handleCreateCollection}
              className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C] space-y-2.5"
            >
              <input
                value={colName}
                onChange={(e) => setColName(e.target.value)}
                placeholder="Collection name (e.g. Summer Trip, Quiet Mornings)..."
                className="w-full px-3 py-2 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-sm"
              />
              <input
                value={colDesc}
                onChange={(e) => setColDesc(e.target.value)}
                placeholder="Optional description..."
                className="w-full px-3 py-2 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewCollection(false)}
                  className="px-3 py-1.5 text-xs text-[#6E6A63]"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#2F5D50] text-white text-xs font-medium">
                  Create
                </button>
              </div>
            </form>
          )}

          {collections.length === 0 ? (
            <p className="text-sm text-[#6E6A63] py-6 text-center">
              No collections yet. Create an album to gather favorite moments together.
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-4 space-y-2">
                {collections.map((c) => {
                  const total =
                    (c.journalIds?.length || 0) +
                    (c.conversationIds?.length || 0) +
                    (c.mediaIds?.length || 0) +
                    (c.memoryIds?.length || 0);
                  const active = activeCollection?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setActiveColId(c.id);
                        setAddingItemOpen(false);
                      }}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                        active
                          ? 'border-[#2F5D50] bg-[#E6EFEC]/60 dark:bg-[#1C2E28]/60'
                          : 'border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#FAF9F6] dark:hover:bg-[#121513]'
                      }`}
                    >
                      <p className="text-sm font-medium truncate">{c.name}</p>
                      <p className="text-[11px] font-mono text-[#6E6A63] mt-0.5">{total} linked items</p>
                    </button>
                  );
                })}
              </div>

              {activeCollection && (
                <div className="lg:col-span-8 p-5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-serif-display text-2xl font-medium">{activeCollection.name}</h3>
                      {activeCollection.description && (
                        <p className="text-xs text-[#6E6A63] mt-0.5">{activeCollection.description}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setAddingItemOpen((o) => !o)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2F5D50] text-white text-xs font-medium"
                      >
                        <Bookmark className="w-3 h-3" />
                        {addingItemOpen ? 'Done' : 'Manage items'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await deleteCollection(user.uid, activeCollection.id);
                          setActiveColId(null);
                          await refreshCollections();
                          showToast('Collection removed (all original items remain safe).', 'info');
                        }}
                        className="p-1.5 rounded-lg text-[#6E6A63] hover:text-[#9F1239]"
                        title="Delete collection"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {addingItemOpen && (
                    <div className="p-4 rounded-xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] space-y-3 max-h-72 overflow-y-auto text-xs">
                      <div>
                        <p className="font-medium mb-1.5">Journals</p>
                        <div className="flex flex-wrap gap-1.5">
                          {journals.slice(0, 20).map((j) => {
                            const on = (activeCollection.journalIds || []).includes(j.id);
                            return (
                              <button
                                key={j.id}
                                type="button"
                                onClick={() => void toggleCollectionRef(activeCollection, 'journalIds', j.id)}
                                className={`px-2.5 py-1 rounded-lg border ${
                                  on ? 'bg-[#2F5D50] text-white border-[#2F5D50]' : 'border-[#E6E2DA] dark:border-[#2A302C]'
                                }`}
                              >
                                {j.title}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <p className="font-medium mb-1.5">Chats</p>
                        <div className="flex flex-wrap gap-1.5">
                          {conversations.slice(0, 20).map((c) => {
                            const on = (activeCollection.conversationIds || []).includes(c.id);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => void toggleCollectionRef(activeCollection, 'conversationIds', c.id)}
                                className={`px-2.5 py-1 rounded-lg border ${
                                  on ? 'bg-[#2F5D50] text-white border-[#2F5D50]' : 'border-[#E6E2DA] dark:border-[#2A302C]'
                                }`}
                              >
                                {c.title}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <p className="font-medium mb-1.5">Photos &amp; Videos</p>
                        <div className="flex flex-wrap gap-1.5">
                          {media.slice(0, 24).map((m) => {
                            const on = (activeCollection.mediaIds || []).includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => void toggleCollectionRef(activeCollection, 'mediaIds', m.id)}
                                className={`px-2.5 py-1 rounded-lg border ${
                                  on ? 'bg-[#2F5D50] text-white border-[#2F5D50]' : 'border-[#E6E2DA] dark:border-[#2A302C]'
                                }`}
                              >
                                {m.title}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5 text-sm">
                    {(activeCollection.journalIds || []).map((jid) => {
                      const j = journals.find((x) => x.id === jid);
                      if (!j) return null;
                      return (
                        <div key={jid} className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C]">
                          <button
                            type="button"
                            onClick={() => onOpenJournal?.(j.id)}
                            className="flex items-center gap-2 text-left min-w-0"
                          >
                            <BookOpen className="w-3.5 h-3.5 text-[#2F5D50] shrink-0" />
                            <span className="truncate font-medium">{j.title}</span>
                            <span className="text-[11px] font-mono text-[#6E6A63] shrink-0">{j.date}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleCollectionRef(activeCollection, 'journalIds', jid)}
                            className="text-[#6E6A63] hover:text-[#9F1239] p-1"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                    {(activeCollection.conversationIds || []).map((cid) => {
                      const c = conversations.find((x) => x.id === cid);
                      if (!c) return null;
                      return (
                        <div key={cid} className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C]">
                          <button
                            type="button"
                            onClick={() => onOpenConversation?.(c.id)}
                            className="flex items-center gap-2 text-left min-w-0"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-[#2F5D50] shrink-0" />
                            <span className="truncate font-medium">{c.title}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleCollectionRef(activeCollection, 'conversationIds', cid)}
                            className="text-[#6E6A63] hover:text-[#9F1239] p-1"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                    {(activeCollection.mediaIds || []).length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                        {(activeCollection.mediaIds || []).map((mid) => {
                          const m = media.find((x) => x.id === mid);
                          if (!m) return null;
                          return (
                            <div key={mid} className="relative rounded-lg overflow-hidden border border-[#E6E2DA] dark:border-[#2A302C]">
                              {m.type === 'photo' && m.storageUrl ? (
                                <SafeImage src={m.storageUrl} alt={m.title} className="w-full h-24 object-cover" />
                              ) : (
                                <div className="h-24 flex items-center justify-center p-2 bg-white dark:bg-[#161917] text-xs text-center">
                                  {m.title}
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => void toggleCollectionRef(activeCollection, 'mediaIds', mid)}
                                className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* On This Day + Important Life Events */}
      {tab === 'all' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6">
            <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6">
              <h2 className="font-serif-display text-lg font-medium mb-3">On this day</h2>
              {onThisDay.length === 0 ? (
                <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C]">
                  As the years build, past reflections from {todayMonthDay} will gently resurface here.
                </p>
              ) : (
                onThisDay.map((j) => (
                  <div key={j.id} className="py-3 border-t border-[#E6E2DA] dark:border-[#2A302C] first:border-t-0">
                    <p className="text-xs font-mono text-[#6E6A63]">
                      {j.date} · {MOOD_MAP[j.mood]?.label}
                    </p>
                    <p className="font-serif-display text-base font-medium mt-0.5">{j.title}</p>
                    <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mt-1 line-clamp-3">{j.content}</p>
                  </div>
                ))
              )}
            </section>
          </div>
          <div className="lg:col-span-6">
            <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-4">
              <h2 className="font-serif-display text-lg font-medium">Important life events</h2>
              <form onSubmit={handleAddEvent} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    value={eventTitle}
                    onChange={(e) => setEventTitle(e.target.value)}
                    placeholder="Milestone title..."
                    className="sm:col-span-2 px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
                  />
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs font-mono"
                  />
                </div>
                <textarea
                  rows={2}
                  value={eventDesc}
                  onChange={(e) => setEventDesc(e.target.value)}
                  placeholder="Why this day mattered..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
                />
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#2F5D50] text-white text-xs font-medium"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add milestone
                </button>
              </form>

              <div className="divide-y divide-[#E6E2DA] dark:divide-[#2A302C] pt-1">
                {events.length === 0 ? (
                  <p className="text-xs text-[#6E6A63] py-2">No life events added yet.</p>
                ) : (
                  events.map((ev) => (
                    <div key={ev.id} className="py-2.5 flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-mono text-[#6E6A63]">{ev.date}</p>
                        <p className="text-sm font-medium mt-0.5">{ev.title}</p>
                        {ev.description && (
                          <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">{ev.description}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await deleteEvent(user.uid, ev.id);
                          await refreshEvents();
                        }}
                        className="p-1 text-[#6E6A63] hover:text-[#9F1239]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {activeReel && (
        <MemoryReelPlayer
          plan={activeReel.plan}
          mediaItems={media}
          monthLabel={activeReel.monthLabel}
          ttsVoice={settings.ttsVoice}
          onSaveReel={handleSaveReelToRecaps}
          onClose={() => setActiveReel(null)}
        />
      )}
    </div>
  );
}
