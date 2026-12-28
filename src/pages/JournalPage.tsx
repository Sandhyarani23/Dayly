import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Star,
  Trash2,
  Calendar as CalendarIcon,
  List,
  Loader2,
  Sparkles,
  Image as ImageIcon,
  X,
  Upload,
  Check,
  Film,
  Mic,
  Bookmark,
  History,
  MessageCircle,
  RotateCcw,
  Globe,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import {
  deleteJournal,
  getUserFriendlyError,
  listJournalRevisions,
  saveJournal,
  saveJournalRevision,
  toggleJournalFavorite,
  updateJournalFlags,
  updateJournalMedia,
  upsertMediaItem,
} from '../lib/firestore';
import {
  inferMediaKind,
  MAX_MEDIA_BYTES,
  normalizeMediaMimeType,
  uploadUserMedia,
} from '../lib/mediaStorage';
import { suggestMoodFromText } from '../lib/api';
import { countWords, formatDateLong, formatDateShort, MOOD_MAP, MOODS, todayISO } from '../lib/constants';
import { safeId } from '../lib/validation';
import { VoiceInputButton } from '../components/VoiceInputButton';
import { InteractiveCalendar } from '../components/InteractiveCalendar';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SafeImage } from '../components/SafeImage';
import { PublishJournalModal } from '../components/PublishJournalModal';
import { SendToVaultButton } from '../components/vault/SendToVaultButton';
import type { JournalEntry, JournalRevision, MoodType } from '../types';

interface JournalPageProps {
  initialDate?: string;
  initialJournalId?: string;
  onConsumeInitial?: () => void;
  onOpenConversation?: (conversationId: string) => void;
}

export function JournalPage({
  initialDate,
  initialJournalId,
  onConsumeInitial,
  onOpenConversation,
}: JournalPageProps) {
  const { user } = useAuth();
  const { journals, conversations, moods, media, reminders, memories, refreshJournals, refreshMedia } = useData();
  const { showToast } = useToast();

  const attachFileInputRef = useRef<HTMLInputElement | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [search, setSearch] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'published' | 'drafts' | 'favorites'>('all');

  const [editing, setEditing] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<JournalEntry | null>(null);

  // Editor state
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [date, setDate] = useState(todayISO());
  const [mood, setMood] = useState<MoodType>('peaceful');
  const [moodIntensity, setMoodIntensity] = useState(6);
  const [tagsInput, setTagsInput] = useState('');
  const [mediaIds, setMediaIds] = useState<string[]>([]);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isMemory, setIsMemory] = useState(false);
  const [sourceConversationId, setSourceConversationId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [savingMediaIds, setSavingMediaIds] = useState(false);
  const [suggestingMood, setSuggestingMood] = useState(false);
  const [aiMoodHint, setAiMoodHint] = useState<string | null>(null);
  const [showAttachPicker, setShowAttachPicker] = useState(false);

  // Version history modal state
  const [historyOpen, setHistoryOpen] = useState(false);
  const [loadingRevisions, setLoadingRevisions] = useState(false);
  const [revisions, setRevisions] = useState<JournalRevision[]>([]);
  const [selectedRevId, setSelectedRevId] = useState<string | null>(null);
  const [restoringRev, setRestoringRev] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);

  const openNew = (defaultDate = todayISO()) => {
    setSelectedId(null);
    setTitle('');
    setContent('');
    setDate(defaultDate);
    setMood('peaceful');
    setMoodIntensity(6);
    setTagsInput('');
    setMediaIds([]);
    setIsFavorite(false);
    setIsMemory(false);
    setSourceConversationId('');
    setAiMoodHint(null);
    setEditing(true);
  };

  const openEntry = (entry: JournalEntry) => {
    setSelectedId(entry.id);
    setTitle(entry.title);
    setContent(entry.content);
    setDate(entry.date);
    setMood(entry.mood);
    setMoodIntensity(entry.moodIntensity || 6);
    setTagsInput((entry.tags || []).join(', '));
    setMediaIds(entry.mediaIds || []);
    setIsFavorite(entry.isFavorite);
    setIsMemory(Boolean(entry.isMemory));
    setSourceConversationId(entry.sourceConversationId || '');
    setAiMoodHint(null);
    setEditing(true);
  };

  const linkedConversation = useMemo(() => {
    if (sourceConversationId) {
      return conversations.find((c) => c.id === sourceConversationId) || null;
    }
    if (selectedId) {
      return conversations.find((c) => c.journalId === selectedId) || null;
    }
    return null;
  }, [conversations, sourceConversationId, selectedId]);

  const effectiveConversationId = sourceConversationId || linkedConversation?.id || '';

  const formatRevisionTime = (val: unknown): string => {
    if (!val) return 'Just now';
    let ms = 0;
    if (typeof val === 'object' && val !== null) {
      if ('toMillis' in val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
        ms = (val as { toMillis: () => number }).toMillis();
      } else if ('seconds' in val && typeof (val as { seconds?: unknown }).seconds === 'number') {
        ms = (val as { seconds: number }).seconds * 1000;
      }
    } else if (typeof val === 'number') {
      ms = val;
    } else if (typeof val === 'string') {
      ms = Date.parse(val);
    }
    if (!ms || Number.isNaN(ms)) return 'Saved version';
    return new Date(ms).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const openVersionHistory = async () => {
    if (!user || !selectedId) return;
    setHistoryOpen(true);
    setLoadingRevisions(true);
    try {
      const list = await listJournalRevisions(user.uid, selectedId);
      setRevisions(list);
      setSelectedRevId(list[0]?.id || null);
    } catch (err) {
      showToast(getUserFriendlyError(err), 'error');
    } finally {
      setLoadingRevisions(false);
    }
  };

  const handleRestoreRevision = async (rev: JournalRevision) => {
    if (!user || !selectedId) return;
    setRestoringRev(true);
    try {
      // Save current state first so restoring is always reversible
      await saveJournalRevision(user.uid, selectedId, {
        title: title.trim() || `Reflection · ${formatDateShort(date)}`,
        content,
        summary: content.trim().slice(0, 180),
        mood,
        moodIntensity,
        note: 'Snapshot saved before restoring earlier version',
      });
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 12);
      await saveJournal(
        user.uid,
        {
          title: rev.title,
          content: rev.content,
          summary: rev.summary || rev.content.trim().slice(0, 180),
          date,
          mood: rev.mood || mood,
          moodIntensity: rev.moodIntensity || moodIntensity,
          tags,
          mediaIds,
          sourceConversationId: effectiveConversationId || undefined,
          isDraft: false,
          isFavorite,
          isMemory,
        },
        selectedId
      );
      setTitle(rev.title);
      setContent(rev.content);
      setMood(rev.mood || mood);
      setMoodIntensity(rev.moodIntensity || moodIntensity);
      await refreshJournals();
      const updatedList = await listJournalRevisions(user.uid, selectedId);
      setRevisions(updatedList);
      setSelectedRevId(updatedList[0]?.id || null);
      setHistoryOpen(false);
      showToast('Previous version restored (your previous draft was kept in history).', 'success');
    } catch (err) {
      showToast(getUserFriendlyError(err), 'error');
    } finally {
      setRestoringRev(false);
    }
  };

  const handleToggleMemory = async () => {
    const next = !isMemory;
    setIsMemory(next);
    if (!user || !selectedId) return;
    try {
      await updateJournalFlags(user.uid, selectedId, { isMemory: next });
      await refreshJournals();
      showToast(next ? 'Saved to Memories.' : 'Removed from Memories.', 'success');
    } catch (err) {
      setIsMemory(!next);
      showToast(getUserFriendlyError(err), 'error');
    }
  };

  useEffect(() => {
    if (initialJournalId) {
      const found = journals.find((j) => j.id === initialJournalId);
      if (found) {
        openEntry(found);
        onConsumeInitial?.();
      }
    } else if (initialDate) {
      openNew(initialDate);
      onConsumeInitial?.();
    }
  }, [initialJournalId, initialDate, journals, onConsumeInitial]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return journals.filter((j) => {
      if (filterType === 'published' && j.isDraft) return false;
      if (filterType === 'drafts' && !j.isDraft) return false;
      if (filterType === 'favorites' && !j.isFavorite) return false;
      if (filterDate && j.date !== filterDate) return false;
      if (!q) return true;
      return (
        j.title.toLowerCase().includes(q) ||
        j.content.toLowerCase().includes(q) ||
        (j.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [journals, search, filterDate, filterType]);

  const handleSave = async (isDraft: boolean) => {
    if (!user) return;
    if (!title.trim() && !content.trim()) {
      showToast('Write a title or a few words first.', 'info');
      return;
    }
    setSaving(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 12);
      const id = await saveJournal(
        user.uid,
        {
          title: title.trim() || `Reflection · ${formatDateShort(date)}`,
          content,
          summary: content.trim().slice(0, 180),
          date,
          mood,
          moodIntensity,
          tags,
          mediaIds,
          sourceConversationId: effectiveConversationId || undefined,
          isDraft,
          isFavorite,
          isMemory,
        },
        selectedId || undefined
      );
      setSelectedId(id);
      await refreshJournals();
      showToast(isDraft ? 'Draft saved.' : 'Journal entry saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save entry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSuggestMood = async () => {
    if (content.trim().length < 15) {
      showToast('Write a sentence or two first so a mood can be suggested.', 'info');
      return;
    }
    setSuggestingMood(true);
    try {
      const res = await suggestMoodFromText(`${title}\n${content}`);
      setMood(res.mood);
      setMoodIntensity(res.intensity);
      setAiMoodHint(`Suggested: ${MOOD_MAP[res.mood].label} (${res.intensity}/10) — ${res.note}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not suggest mood.', 'error');
    } finally {
      setSuggestingMood(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !deleteTarget) return;
    try {
      await deleteJournal(user.uid, deleteTarget.id);
      await refreshJournals();
      if (selectedId === deleteTarget.id) {
        setEditing(false);
        setSelectedId(null);
      }
      showToast('Entry deleted.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete entry.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const persistMediaIdsIfSaved = async (nextIds: string[]) => {
    setMediaIds(nextIds);
    if (!user || !selectedId) return;
    setSavingMediaIds(true);
    try {
      await updateJournalMedia(user.uid, selectedId, nextIds);
      await refreshJournals();
    } catch (err) {
      showToast(getUserFriendlyError(err), 'error');
    } finally {
      setSavingMediaIds(false);
    }
  };

  const handleToggleAttachMedia = async (itemId: string) => {
    const exists = mediaIds.includes(itemId);
    const nextIds = exists
      ? mediaIds.filter((i) => i !== itemId)
      : [...mediaIds, itemId].slice(0, 20);
    await persistMediaIdsIfSaved(nextIds);
  };

  const handleUploadAndAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!user || files.length === 0) return;
    setUploadingMedia(true);
    const addedIds: string[] = [];
    try {
      for (const file of files) {
        const contentType = normalizeMediaMimeType(file.type, file.name);
        if (
          !contentType.startsWith('image/') &&
          !contentType.startsWith('video/') &&
          !contentType.startsWith('audio/')
        ) {
          showToast(`Skipped unsupported file: ${file.name}`, 'info');
          continue;
        }
        if (file.size <= 0 || file.size > MAX_MEDIA_BYTES) {
          showToast(`Skipped ${file.name}: must be between 1 byte and 100 MB.`, 'error');
          continue;
        }
        const mediaId = safeId('med');
        const mediaKind = inferMediaKind(contentType);
        const up = await uploadUserMedia({
          uid: user.uid,
          mediaId,
          mediaType: mediaKind,
          file,
          fileName: file.name,
          contentType,
        });
        const entryDate = date || todayISO();
        await upsertMediaItem(user.uid, mediaId, {
          type: mediaKind,
          title: file.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Journal memory',
          description: '',
          mimeType: up.contentType,
          sizeBytes: up.sizeBytes,
          storageUrl: up.storageUrl,
          storagePath: up.storagePath,
          storageProvider: up.storageProvider,
          cloudinaryAssetId: up.cloudinaryAssetId,
          cloudinaryPublicId: up.cloudinaryPublicId,
          cloudinaryResourceType: up.cloudinaryResourceType,
          cloudinaryFormat: up.cloudinaryFormat,
          durationSeconds:
            typeof up.durationSeconds === 'number' && Number.isFinite(up.durationSeconds)
              ? Math.round(up.durationSeconds)
              : undefined,
          date: entryDate,
          monthKey: entryDate.slice(0, 7),
          year: Number(entryDate.slice(0, 4)),
          isFavorite: false,
          journalId: selectedId || undefined,
          processingStatus: 'none',
        });
        addedIds.push(mediaId);
      }

      if (addedIds.length > 0) {
        const nextIds = Array.from(new Set([...mediaIds, ...addedIds])).slice(0, 20);
        await refreshMedia();
        await persistMediaIdsIfSaved(nextIds);
        showToast(
          selectedId
            ? `Uploaded and attached ${addedIds.length} ${addedIds.length === 1 ? 'file' : 'files'} to this entry.`
            : `Uploaded ${addedIds.length} ${addedIds.length === 1 ? 'file' : 'files'} (will save with entry).`,
          'success'
        );
      }
    } catch (err) {
      showToast(getUserFriendlyError(err), 'error');
    } finally {
      setUploadingMedia(false);
    }
  };

  const mediaById = useMemo(() => {
    const map = new Map<string, (typeof media)[number]>();
    for (const item of media) map.set(item.id, item);
    return map;
  }, [media]);

  const attachedMedia = useMemo(
    () => mediaIds.map((id) => mediaById.get(id)).filter((m): m is (typeof media)[number] => Boolean(m)),
    [mediaIds, mediaById]
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif-display text-3xl font-normal">Journal</h1>
          <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mt-1">
            {journals.length} saved {journals.length === 1 ? 'page' : 'pages'} · private to you
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center p-1 rounded-lg bg-[#F2F0EB] dark:bg-[#1F2421]">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'list' ? 'bg-white dark:bg-[#161917] shadow-sm' : 'text-[#6E6A63]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'calendar' ? 'bg-white dark:bg-[#161917] shadow-sm' : 'text-[#6E6A63]'
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Calendar
            </button>
          </div>
          <button
            type="button"
            onClick={() => openNew()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New entry
          </button>
        </div>
      </header>

      {editing ? (
        <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="text-xs text-[#6E6A63] dark:text-[#9EA39C] hover:text-[#1C1917] dark:hover:text-[#F3F2EE]"
            >
              ← Back to entries
            </button>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setIsFavorite((f) => !f)}
                aria-label="Toggle favorite"
                title="Favorite"
                className="p-2 rounded-lg hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
              >
                <Star
                  className={`w-4 h-4 ${
                    isFavorite ? 'fill-[#B45309] text-[#B45309]' : 'text-[#6E6A63]'
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => void handleToggleMemory()}
                aria-label="Toggle Save to Memories"
                title={isMemory ? 'Saved to Memories' : 'Save to Memories'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  isMemory
                    ? 'border-[#2F5D50] bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894]'
                    : 'border-[#E6E2DA] dark:border-[#2A302C] text-[#6E6A63] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${isMemory ? 'fill-current' : ''}`} />
                <span className="hidden sm:inline">{isMemory ? 'In Memories' : 'Save to Memories'}</span>
              </button>
              {selectedId && (
                <button
                  type="button"
                  onClick={() => void openVersionHistory()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                >
                  <History className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Version history</span>
                </button>
              )}
              {selectedId && content.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setPublishOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#2F5D50]/40 dark:border-[#6BA894]/40 text-xs font-medium text-[#2F5D50] dark:text-[#6BA894] hover:bg-[#E6EFEC] dark:hover:bg-[#1C2E28]"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Publish publicly</span>
                </button>
              )}
              {selectedId && (() => {
                const found = journals.find((j) => j.id === selectedId);
                if (!found) return null;
                return (
                  <SendToVaultButton
                    target={{ type: 'journal', item: found }}
                    label="Vault"
                    onMoved={async () => {
                      await refreshJournals();
                      setSelectedId(null);
                      setTitle('');
                      setContent('');
                    }}
                  />
                );
              })()}
              {selectedId && (
                <button
                  type="button"
                  onClick={() => {
                    const found = journals.find((j) => j.id === selectedId);
                    if (found) setDeleteTarget(found);
                  }}
                  aria-label="Delete journal entry"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#FECACA] dark:border-[#5B2127] text-xs font-medium text-[#9F1239] dark:text-[#FCA5A5] hover:bg-[#FFF5F5] dark:hover:bg-[#2A1517] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="px-3.5 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
              >
                Save draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(false)}
                className="px-4 py-2 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-xs font-medium disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save entry'}
              </button>
            </div>
          </div>

          {effectiveConversationId && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#E6EFEC]/60 dark:bg-[#1C2E28]/60 border border-[#2F5D50]/20">
              <div className="flex items-start gap-2.5 min-w-0">
                <MessageCircle className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-medium truncate">
                    Connected chat: {linkedConversation?.title || 'Original companion conversation'}
                  </p>
                  <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C]">
                    {linkedConversation
                      ? `${linkedConversation.dateKey || formatDateShort(date)} · ${linkedConversation.messageCount || 0} messages`
                      : 'Linked conversation ID preserved with this entry'}
                  </p>
                </div>
              </div>
              {onOpenConversation && (
                <button
                  type="button"
                  onClick={() => onOpenConversation(effectiveConversationId)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-xs font-medium shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Continue Conversation
                </button>
              )}
            </div>
          )}

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title for today’s reflection..."
            className="w-full font-serif-display text-2xl sm:text-3xl bg-transparent focus:outline-none placeholder:text-[#6E6A63]/50"
          />

          <div className="flex flex-wrap items-center gap-3 pb-4 border-b border-[#E6E2DA] dark:border-[#2A302C] text-xs">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C] font-mono tabular-nums"
            />
            <select
              value={mood}
              onChange={(e) => setMood(e.target.value as MoodType)}
              className="px-3 py-1.5 rounded-lg bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C]"
            >
              {MOODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-[#6E6A63] dark:text-[#9EA39C]">
              <span>Intensity</span>
              <input
                type="range"
                min={1}
                max={10}
                value={moodIntensity}
                onChange={(e) => setMoodIntensity(Number(e.target.value))}
                className="accent-[#2F5D50] w-20"
              />
              <span className="font-mono tabular-nums text-[#1C1917] dark:text-[#F3F2EE]">
                {moodIntensity}/10
              </span>
            </label>
            <button
              type="button"
              onClick={handleSuggestMood}
              disabled={suggestingMood}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
            >
              {suggestingMood ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Suggest mood
            </button>
            <VoiceInputButton
              label="Dictate"
              onTranscript={(text) => setContent((prev) => (prev ? `${prev}\n\n${text}` : text))}
            />
            <button
              type="button"
              onClick={() => setShowAttachPicker((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Attach media ({mediaIds.length})
            </button>
          </div>

          {aiMoodHint && (
            <p className="text-xs text-[#2F5D50] dark:text-[#6BA894] bg-[#E6EFEC]/60 dark:bg-[#1C2E28]/60 px-3.5 py-2 rounded-lg">
              {aiMoodHint} (AI suggestion, not a medical diagnosis)
            </p>
          )}

          {showAttachPicker && (
            <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium">
                    Attach media {savingMediaIds ? '· Saving...' : selectedId ? '· Auto-saved to this entry' : ''}
                  </p>
                  <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C]">
                    Upload directly from your device or select anything from your Gallery.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={attachFileInputRef}
                    type="file"
                    multiple
                    accept="image/*,video/*,audio/*"
                    onChange={handleUploadAndAttach}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingMedia}
                    onClick={() => attachFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-xs font-medium disabled:opacity-60"
                  >
                    {uploadingMedia ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {uploadingMedia ? 'Uploading...' : 'Import from device'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAttachPicker(false)}
                    aria-label="Close media picker"
                    className="p-1.5 rounded-lg hover:bg-[#EFEDE7] dark:hover:bg-[#1F2421]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {media.length === 0 ? (
                <p className="text-xs text-[#6E6A63]">No gallery media yet. Click &ldquo;Import from device&rdquo; above to add photos, videos, or audio right now.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {media.map((item) => {
                    const checked = mediaIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void handleToggleAttachMedia(item.id)}
                        className={`relative rounded-xl overflow-hidden border-2 text-left text-xs transition-all ${
                          checked
                            ? 'border-[#2F5D50] bg-[#E6EFEC]/50 dark:bg-[#1C2E28]/50'
                            : 'border-[#E6E2DA] dark:border-[#2A302C] hover:border-[#2F5D50]/50'
                        }`}
                      >
                        <div className="h-20 w-full bg-[#F2F0EB] dark:bg-[#1F2421] flex items-center justify-center overflow-hidden">
                          {item.type === 'photo' && item.storageUrl ? (
                            <SafeImage src={item.storageUrl} alt={item.title} className="w-full h-full object-cover" />
                          ) : item.type === 'video' ? (
                            <Film className="w-5 h-5 text-[#2F5D50] dark:text-[#6BA894]" />
                          ) : (
                            <Mic className="w-5 h-5 text-[#2F5D50] dark:text-[#6BA894]" />
                          )}
                        </div>
                        <div className="p-1.5">
                          <p className="truncate font-medium text-[11px]">{item.title}</p>
                          <p className="text-[10px] text-[#6E6A63]">{item.type} · {item.date}</p>
                        </div>
                        {checked && (
                          <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#2F5D50] text-white flex items-center justify-center shadow">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <textarea
            rows={14}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write what happened, what lingered, and how it felt..."
            className="w-full bg-transparent text-[15px] leading-[1.8] resize-y focus:outline-none placeholder:text-[#6E6A63]/50"
          />

          {attachedMedia.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              {attachedMedia.map((item) => (
                <div key={item.id} className="relative rounded-xl overflow-hidden border border-[#E6E2DA] dark:border-[#2A302C]">
                  {item.type === 'photo' && item.storageUrl ? (
                    <SafeImage src={item.storageUrl} alt={item.title} className="w-full h-28 object-cover" />
                  ) : item.type === 'video' && item.storageUrl ? (
                    <video src={item.storageUrl} controls preload="metadata" className="w-full h-28 object-cover bg-black" />
                  ) : item.type === 'audio' && item.storageUrl ? (
                    <div className="h-28 flex flex-col justify-center gap-2 p-2.5 bg-[#F2F0EB] dark:bg-[#1F2421]">
                      <span className="text-xs font-medium truncate">{item.title}</span>
                      <audio src={item.storageUrl} controls preload="metadata" className="w-full h-8" />
                    </div>
                  ) : (
                    <div className="h-28 flex flex-col items-center justify-center p-2 bg-[#F2F0EB] dark:bg-[#1F2421] text-xs text-center">
                      <span className="font-medium truncate w-full">{item.title}</span>
                      <span className="text-[11px] text-[#6E6A63]">{item.type}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => void persistMediaIdsIfSaved(mediaIds.filter((id) => id !== item.id))}
                    aria-label="Remove attachment"
                    className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/60 text-white hover:bg-black/80"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#E6E2DA] dark:border-[#2A302C]">
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Tags (e.g. gratitude, family, work)"
              className="flex-1 text-xs bg-transparent focus:outline-none text-[#6E6A63] dark:text-[#9EA39C]"
            />
            <span className="text-xs font-mono tabular-nums text-[#6E6A63] dark:text-[#9EA39C]">
              {countWords(content)} words
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6E6A63]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search entries or tags..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] text-sm focus:outline-none focus:border-[#2F5D50]"
                />
              </div>
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-mono"
              />
              {filterDate && (
                <button
                  type="button"
                  onClick={() => setFilterDate('')}
                  className="text-xs text-[#6E6A63] hover:text-[#1C1917]"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F2F0EB] dark:bg-[#1F2421] self-start">
              {(['all', 'published', 'drafts', 'favorites'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterType(tab)}
                  className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                    filterType === tab ? 'bg-white dark:bg-[#161917] shadow-sm' : 'text-[#6E6A63]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {viewMode === 'calendar' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5">
                <InteractiveCalendar
                  journals={journals}
                  moods={moods}
                  media={media}
                  conversations={conversations}
                  reminders={reminders}
                  memories={memories}
                  selectedDate={filterDate || todayISO()}
                  onSelectDate={setFilterDate}
                />
              </div>
              <div className="lg:col-span-7 space-y-3">
                <p className="text-sm font-medium">{formatDateLong(filterDate || todayISO())}</p>
                {filtered.length === 0 ? (
                  <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-8 text-center">
                    <p className="text-sm text-[#6E6A63] mb-3">No journal entries match this date.</p>
                    <button
                      type="button"
                      onClick={() => openNew(filterDate || todayISO())}
                      className="text-sm font-medium text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                    >
                      Write an entry for this day
                    </button>
                  </div>
                ) : (
                  filtered.map((entry) => (
                    <article
                      key={entry.id}
                      onClick={() => openEntry(entry)}
                      className="cursor-pointer rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 hover:border-[#2F5D50]/50 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2 text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                          <span className="font-mono tabular-nums">{entry.date}</span>
                          <span aria-hidden="true">·</span>
                          <span>{MOOD_MAP[entry.mood]?.label}</span>
                          {entry.isDraft && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Draft</span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(entry);
                          }}
                          aria-label="Delete journal entry"
                          title="Delete entry"
                          className="p-1.5 rounded hover:bg-[#FFF5F5] dark:hover:bg-[#2A1517] text-[#6E6A63] hover:text-[#9F1239] shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <h3 className="font-serif-display text-xl font-medium">{entry.title}</h3>
                      <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] line-clamp-2 mt-1.5">
                        {entry.summary || entry.content}
                      </p>
                    </article>
                  ))
                )}
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-12 text-center">
              <p className="font-serif-display text-xl mb-2">No entries found</p>
              <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mb-5">
                Start writing a daily reflection or adjust your filters.
              </p>
              <button
                type="button"
                onClick={() => openNew()}
                className="px-4 py-2 rounded-xl bg-[#2F5D50] text-white text-sm font-medium"
              >
                Write your first entry
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filtered.map((entry) => (
                <article
                  key={entry.id}
                  className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 flex flex-col justify-between gap-4 hover:border-[#2F5D50]/50 transition-colors"
                >
                  <button type="button" onClick={() => openEntry(entry)} className="text-left">
                    <div className="flex items-center gap-2 text-xs text-[#6E6A63] dark:text-[#9EA39C] mb-1.5">
                      <span className="font-mono tabular-nums">{formatDateShort(entry.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{MOOD_MAP[entry.mood]?.label}</span>
                      {entry.isDraft && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Draft</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-serif-display text-xl font-medium mb-1.5">{entry.title}</h3>
                    <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] line-clamp-3 leading-relaxed">
                      {entry.content || entry.summary}
                    </p>
                    {(entry.mediaIds || []).length > 0 && (
                      <div className="flex items-center gap-1.5 mt-3 overflow-hidden">
                        {(entry.mediaIds || [])
                          .map((mid) => mediaById.get(mid))
                          .filter((m): m is (typeof media)[number] => Boolean(m && m.storageUrl))
                          .slice(0, 4)
                          .map((m) =>
                            m.type === 'photo' ? (
                              <SafeImage
                                key={m.id}
                                src={m.storageUrl!}
                                alt={m.title}
                                className="w-12 h-12 rounded-lg object-cover border border-[#E6E2DA] dark:border-[#2A302C]"
                              />
                            ) : (
                              <div
                                key={m.id}
                                className="w-12 h-12 rounded-lg bg-[#F2F0EB] dark:bg-[#1F2421] border border-[#E6E2DA] dark:border-[#2A302C] flex items-center justify-center text-[#2F5D50]"
                              >
                                {m.type === 'video' ? <Film className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                              </div>
                            )
                          )}
                      </div>
                    )}
                  </button>

                  <div className="flex items-center justify-between pt-3 border-t border-[#E6E2DA] dark:border-[#2A302C] text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                    <span className="truncate">
                      {(entry.tags || []).length > 0 ? entry.tags!.join(' · ') : `${entry.wordCount || countWords(entry.content)} words`}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {(entry.sourceConversationId || conversations.some((c) => c.journalId === entry.id)) && onOpenConversation && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const cid = entry.sourceConversationId || conversations.find((c) => c.journalId === entry.id)?.id;
                            if (cid) onOpenConversation(cid);
                          }}
                          aria-label="Open original chat"
                          title="Open original chat"
                          className="p-1.5 rounded hover:bg-[#E6EFEC] dark:hover:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894]"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (!user) return;
                          await updateJournalFlags(user.uid, entry.id, { isMemory: !entry.isMemory });
                          await refreshJournals();
                          showToast(!entry.isMemory ? 'Saved to Memories.' : 'Removed from Memories.', 'success');
                        }}
                        aria-label="Save to Memories"
                        title={entry.isMemory ? 'In Memories' : 'Save to Memories'}
                        className="p-1.5 rounded hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                      >
                        <Bookmark
                          className={`w-3.5 h-3.5 ${
                            entry.isMemory ? 'fill-[#2F5D50] text-[#2F5D50] dark:fill-[#6BA894] dark:text-[#6BA894]' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await toggleJournalFavorite(user.uid, entry.id, !entry.isFavorite);
                          await refreshJournals();
                        }}
                        aria-label="Favorite entry"
                        className="p-1.5 rounded hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            entry.isFavorite ? 'fill-[#B45309] text-[#B45309]' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(entry)}
                        aria-label="Delete entry"
                        className="p-1.5 rounded hover:bg-[#FFF5F5] dark:hover:bg-[#2A1517] hover:text-[#9F1239]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete journal entry?"
        description="This action permanently deletes this journal entry and its version history from your account."
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setHistoryOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-4xl max-h-[85vh] flex flex-col rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E6E2DA] dark:border-[#2A302C]">
              <div>
                <h2 className="font-serif-display text-xl font-medium">Version history</h2>
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                  Compare earlier snapshots against your current entry and restore any version safely.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="p-2 rounded-lg hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 min-h-[300px]">
              <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-[#E6E2DA] dark:border-[#2A302C] p-3 space-y-1.5">
                {loadingRevisions ? (
                  <div className="flex items-center gap-2 text-xs text-[#6E6A63] p-4">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading history...
                  </div>
                ) : revisions.length === 0 ? (
                  <p className="text-xs text-[#6E6A63] p-4 leading-relaxed">
                    No previous versions saved yet. When you update this journal from its linked chat, snapshots are saved here automatically.
                  </p>
                ) : (
                  revisions.map((rev) => {
                    const active = rev.id === selectedRevId;
                    return (
                      <button
                        key={rev.id}
                        type="button"
                        onClick={() => setSelectedRevId(rev.id)}
                        className={`w-full text-left p-3 rounded-xl border transition-colors ${
                          active
                            ? 'border-[#2F5D50] bg-[#E6EFEC]/60 dark:bg-[#1C2E28]/60'
                            : 'border-transparent hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
                        }`}
                      >
                        <p className="text-xs font-medium truncate">{rev.title}</p>
                        <p className="text-[11px] font-mono text-[#6E6A63] mt-0.5">
                          {formatRevisionTime(rev.createdAt)}
                        </p>
                        {rev.note && (
                          <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] mt-1 line-clamp-2">
                            {rev.note}
                          </p>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="md:col-span-8 p-5 space-y-4">
                {(() => {
                  const chosen = revisions.find((r) => r.id === selectedRevId);
                  if (!chosen) {
                    return (
                      <div className="h-full flex items-center justify-center text-xs text-[#6E6A63]">
                        Select a saved version to compare it with your current entry.
                      </div>
                    );
                  }
                  return (
                    <>
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <span className="text-xs font-mono text-[#6E6A63]">
                          Snapshot: {formatRevisionTime(chosen.createdAt)}
                        </span>
                        <button
                          type="button"
                          disabled={restoringRev}
                          onClick={() => void handleRestoreRevision(chosen)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-xs font-medium disabled:opacity-60"
                        >
                          {restoringRev ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                          Restore this version
                        </button>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-xl bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C] space-y-2">
                          <p className="text-[11px] font-medium text-[#6E6A63]">Selected earlier version</p>
                          <p className="font-serif-display text-base font-medium">{chosen.title}</p>
                          <p className="text-xs leading-relaxed whitespace-pre-wrap max-h-64 overflow-y-auto">
                            {chosen.content}
                          </p>
                        </div>
                        <div className="p-3.5 rounded-xl bg-[#E6EFEC]/35 dark:bg-[#1C2E28]/35 border border-[#2F5D50]/25 space-y-2">
                          <p className="text-[11px] font-medium text-[#2F5D50] dark:text-[#6BA894]">Current version</p>
                          <p className="font-serif-display text-base font-medium">{title || 'Untitled'}</p>
                          <p className="text-xs leading-relaxed whitespace-pre-wrap max-h-64 overflow-y-auto">
                            {content}
                          </p>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      <PublishJournalModal
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        initialTitle={title}
        initialContent={content}
        initialTags={tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)}
        initialMood={mood}
        mediaUrls={attachedMedia
          .map((m) => m.storageUrl || '')
          .filter((u) => u.startsWith('https://'))}
      />
    </div>
  );
}
