import React, { useRef, useState } from 'react';
import {
  Archive,
  Bookmark,
  Heart,
  ImagePlus,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useToast } from '../../contexts/ToastContext';
import { generateCommunityMeta } from '../../lib/api';
import {
  createStory,
  deleteStory,
  formatRelativeTime,
  listStoryReplies,
  reactToStory,
  sendStoryReply,
  updateStoryFlags,
} from '../../lib/community';
import { saveMemory, upsertMediaItem } from '../../lib/firestore';
import { inferMediaKind, MAX_MEDIA_BYTES, normalizeMediaMimeType, uploadUserMedia } from '../../lib/mediaStorage';
import { todayISO } from '../../lib/constants';
import { safeId } from '../../lib/validation';
import { SafeImage } from '../SafeImage';
import type { Friendship, StoryAudience, StoryItem, StoryReply } from '../../types';

const STICKERS = ['✨', '🌿', '☀️', '💛', '🌙', '☕', '📖', '🌸'];
const STORY_COLORS = ['#2F5D50', '#1E6091', '#9A4A2E', '#634A8E', '#B4690E', '#1F2421'];
const REACTION_EMOJIS = ['❤️', '✨', '🌿', '🙏', '😊'];

interface StoriesBarProps {
  stories: StoryItem[];
  friendships: Friendship[];
  blockedIds: Set<string>;
  onChanged: () => Promise<void>;
}

export function StoriesBar({ stories, friendships, blockedIds, onChanged }: StoriesBarProps) {
  const { user, profile } = useAuth();
  const { journals, refreshMemories, refreshMedia } = useData();
  const { showToast } = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const visibleStories = stories.filter((s) => !blockedIds.has(s.authorId));

  // Create story modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [kind, setKind] = useState<'text' | 'photo' | 'video' | 'journal'>('text');
  const [textContent, setTextContent] = useState('');
  const [selectedJournalId, setSelectedJournalId] = useState('');
  const [caption, setCaption] = useState('');
  const [sticker, setSticker] = useState('');
  const [bgColor, setBgColor] = useState(STORY_COLORS[0]);
  const [audience, setAudience] = useState<StoryAudience>('friends');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string>('');
  const [posting, setPosting] = useState(false);
  const [generatingCap, setGeneratingCap] = useState(false);

  // Viewer modal state
  const [activeStory, setActiveStory] = useState<StoryItem | null>(null);
  const [replies, setReplies] = useState<StoryReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const friendUids = friendships
    .flatMap((f) => f.members)
    .filter((id) => id !== user?.uid);

  const handleOpenViewer = async (story: StoryItem) => {
    setActiveStory(story);
    setReplies([]);
    if (story.authorId === user?.uid) {
      try {
        setReplies(await listStoryReplies(story.id));
      } catch {
        // ignore
      }
    }
  };

  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size <= 0 || file.size > MAX_MEDIA_BYTES) {
      showToast('File must be under 100 MB.', 'error');
      return;
    }
    const mime = normalizeMediaMimeType(file.type, file.name);
    if (!mime.startsWith('image/') && !mime.startsWith('video/')) {
      showToast('Choose a photo or video file for your story.', 'error');
      return;
    }
    setMediaFile(file);
    setKind(mime.startsWith('video/') ? 'video' : 'photo');
    setMediaPreview(URL.createObjectURL(file));
  };

  const handleAiCaption = async () => {
    const source =
      kind === 'journal'
        ? journals.find((j) => j.id === selectedJournalId)?.content || ''
        : textContent || caption;
    if (!source.trim()) {
      showToast('Add some story text or choose a journal first.', 'info');
      return;
    }
    setGeneratingCap(true);
    try {
      const res = await generateCommunityMeta({ text: source, kind: 'story' });
      if (res.caption) setCaption(res.caption);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not generate caption.', 'error');
    } finally {
      setGeneratingCap(false);
    }
  };

  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setPosting(true);
    try {
      let mediaUrl = '';
      if ((kind === 'photo' || kind === 'video') && mediaFile) {
        const mime = normalizeMediaMimeType(mediaFile.type, mediaFile.name);
        const mediaId = safeId('med');
        const up = await uploadUserMedia({
          uid: user.uid,
          mediaId,
          mediaType: inferMediaKind(mime),
          file: mediaFile,
          fileName: mediaFile.name,
          contentType: mime,
        });
        mediaUrl = up.storageUrl;
      }

      let finalText = textContent.trim();
      if (kind === 'journal') {
        const j = journals.find((x) => x.id === selectedJournalId);
        if (!j) {
          showToast('Pick a journal entry to share as a story.', 'info');
          setPosting(false);
          return;
        }
        finalText = `${j.title}\n\n${(j.summary || j.content).slice(0, 600)}`;
      }

      if ((kind === 'text' || kind === 'journal') && !finalText) {
        showToast('Write a short message for your story.', 'info');
        setPosting(false);
        return;
      }
      if ((kind === 'photo' || kind === 'video') && !mediaUrl) {
        showToast('Please select a photo or video file.', 'info');
        setPosting(false);
        return;
      }

      await createStory({
        authorId: user.uid,
        authorName: profile?.displayName || 'Solis Member',
        authorPhotoURL: profile?.photoURL || '',
        kind,
        mediaUrl,
        textContent: finalText,
        backgroundColor: bgColor,
        caption: caption.trim(),
        sticker,
        audience,
        allowedUserIds: audience === 'friends' ? friendUids : audience === 'selected' ? friendUids : [],
        expiryHours: 24,
      });

      setCreateOpen(false);
      setTextContent('');
      setCaption('');
      setSticker('');
      setMediaFile(null);
      if (mediaPreview) URL.revokeObjectURL(mediaPreview);
      setMediaPreview('');
      await onChanged();
      showToast('Story shared for 24 hours.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not publish story.', 'error');
    } finally {
      setPosting(false);
    }
  };

  const handleSaveToMemories = async (story: StoryItem) => {
    if (!user) return;
    try {
      const today = todayISO();
      await saveMemory(user.uid, {
        category: 'event',
        content: `${story.authorName}'s story: ${story.caption || story.textContent || 'Saved story moment'}`.slice(0, 580),
        approved: true,
        source: 'manual',
        sourceType: story.kind === 'video' ? 'video' : story.kind === 'photo' ? 'photo' : 'journal',
        date: today,
      });
      if (story.mediaUrl && (story.kind === 'photo' || story.kind === 'video')) {
        const medId = safeId('med');
        await upsertMediaItem(user.uid, medId, {
          type: story.kind,
          title: (story.caption || `Story by ${story.authorName}`).slice(0, 120),
          description: story.caption || '',
          mimeType: story.kind === 'video' ? 'video/mp4' : 'image/jpeg',
          sizeBytes: 0,
          storageUrl: story.mediaUrl,
          storagePath: '',
          date: today,
          monthKey: today.slice(0, 7),
          year: Number(today.slice(0, 4)),
          isFavorite: false,
          isMemory: true,
          inGallery: true,
          processingStatus: 'none',
        });
        await refreshMedia();
      }
      await refreshMemories();
      showToast('Saved story to your personal Memories.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save story to Memories.', 'error');
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeStory || !replyText.trim()) return;
    setSendingReply(true);
    try {
      await sendStoryReply({
        storyId: activeStory.id,
        senderId: user.uid,
        senderName: profile?.displayName || 'Friend',
        content: replyText.trim(),
      });
      setReplyText('');
      if (activeStory.authorId === user.uid) {
        setReplies(await listStoryReplies(activeStory.id));
      }
      showToast('Reply sent privately to the author.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send reply.', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-4">
      <div className="flex items-center gap-3 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="flex flex-col items-center gap-1.5 shrink-0 w-[72px]"
        >
          <span className="w-14 h-14 rounded-full border-2 border-dashed border-[#2F5D50] dark:border-[#6BA894] flex items-center justify-center bg-[#E6EFEC]/50 dark:bg-[#1C2E28]/50">
            <Plus className="w-5 h-5 text-[#2F5D50] dark:text-[#6BA894]" />
          </span>
          <span className="text-[11px] font-medium truncate w-full text-center">New story</span>
        </button>

        {visibleStories.length === 0 ? (
          <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] px-2">
            No active 24h stories yet. Share a photo, video, thought, or journal snapshot.
          </p>
        ) : (
          visibleStories.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => void handleOpenViewer(s)}
              className="flex flex-col items-center gap-1.5 shrink-0 w-[72px] group"
            >
              <span className="w-14 h-14 rounded-full p-[2px] bg-gradient-to-tr from-[#2F5D50] to-[#B4690E]">
                <span
                  className="w-full h-full rounded-full overflow-hidden flex items-center justify-center text-white text-xs font-medium border-2 border-white dark:border-[#161917]"
                  style={{ backgroundColor: s.backgroundColor || '#2F5D50' }}
                >
                  {s.kind === 'photo' && s.mediaUrl ? (
                    <SafeImage src={s.mediaUrl} alt={s.authorName} className="w-full h-full object-cover" />
                  ) : (
                    <span>{s.sticker || s.authorName.charAt(0).toUpperCase()}</span>
                  )}
                </span>
              </span>
              <span className="text-[11px] truncate w-full text-center group-hover:underline">
                {s.authorId === user?.uid ? 'Your story' : s.authorName.split(' ')[0]}
              </span>
            </button>
          ))
        )}
      </div>

      {/* Create Story Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateStory}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-xl font-medium">Share a 24h story</h3>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-1.5 flex-wrap">
              {(['text', 'photo', 'video', 'journal'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setKind(t)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border ${
                    kind === t
                      ? 'border-[#2F5D50] bg-[#E6EFEC] dark:bg-[#1C2E28]'
                      : 'border-[#E6E2DA] dark:border-[#2A302C]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {(kind === 'photo' || kind === 'video') && (
              <div className="space-y-2">
                <input ref={fileRef} type="file" accept={kind === 'video' ? 'video/*' : 'image/*'} onChange={handlePickFile} className="hidden" />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full py-5 rounded-xl border-2 border-dashed border-[#E6E2DA] dark:border-[#2A302C] flex flex-col items-center gap-1.5 text-xs hover:border-[#2F5D50]"
                >
                  <ImagePlus className="w-5 h-5 text-[#2F5D50]" />
                  <span>{mediaFile ? mediaFile.name : `Choose a ${kind}`}</span>
                </button>
                {mediaPreview && kind === 'photo' && (
                  <img src={mediaPreview} alt="Preview" className="w-full max-h-56 object-cover rounded-xl" />
                )}
              </div>
            )}

            {kind === 'text' && (
              <div className="space-y-2">
                <textarea
                  rows={4}
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  placeholder="Share a quiet thought from today..."
                  className="w-full p-3.5 rounded-xl text-white text-sm placeholder:text-white/60 focus:outline-none"
                  style={{ backgroundColor: bgColor }}
                />
                <div className="flex items-center gap-2">
                  {STORY_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setBgColor(hex)}
                      className={`w-6 h-6 rounded-full border-2 ${bgColor === hex ? 'border-[#1C1917] dark:border-white' : 'border-transparent'}`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            )}

            {kind === 'journal' && (
              <select
                value={selectedJournalId}
                onChange={(e) => setSelectedJournalId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
              >
                <option value="">Choose a journal entry to snapshot...</option>
                {journals.slice(0, 40).map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.date} · {j.title}
                  </option>
                ))}
              </select>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs text-[#6E6A63]">Caption</label>
                <button
                  type="button"
                  disabled={generatingCap}
                  onClick={() => void handleAiCaption()}
                  className="inline-flex items-center gap-1 text-[11px] text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                >
                  {generatingCap ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                  Suggest caption
                </button>
              </div>
              <input
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Optional caption..."
                maxLength={400}
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                {STICKERS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setSticker((cur) => (cur === st ? '' : st))}
                    className={`w-8 h-8 rounded-lg text-base ${sticker === st ? 'bg-[#E6EFEC] dark:bg-[#1C2E28] ring-1 ring-[#2F5D50]' : 'hover:bg-black/5'}`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as StoryAudience)}
                className="px-2.5 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs"
              >
                <option value="public">Public</option>
                <option value="friends">Friends ({friendUids.length})</option>
                <option value="private">Only me</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border text-xs font-medium">
                Cancel
              </button>
              <button
                type="submit"
                disabled={posting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F5D50] text-white text-xs font-medium disabled:opacity-60"
              >
                {posting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Share story
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fullscreen Story Viewer */}
      {activeStory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-2xl overflow-hidden bg-[#141615] text-white flex flex-col max-h-[90vh] shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <div>
                <p className="text-sm font-medium">{activeStory.authorName}</p>
                <p className="text-[11px] text-white/60">
                  {formatRelativeTime(activeStory.createdAt)} · {activeStory.audience}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Save to personal Memories"
                  onClick={() => void handleSaveToMemories(activeStory)}
                  className="p-1.5 rounded-lg hover:bg-white/10"
                >
                  <Bookmark className="w-4 h-4" />
                </button>
                {activeStory.authorId === user?.uid && (
                  <>
                    <button
                      type="button"
                      title={activeStory.isHighlight ? 'Remove Highlight' : 'Save as Highlight'}
                      onClick={async () => {
                        await updateStoryFlags(activeStory.id, { isHighlight: !activeStory.isHighlight });
                        setActiveStory({ ...activeStory, isHighlight: !activeStory.isHighlight });
                        await onChanged();
                        showToast(!activeStory.isHighlight ? 'Added to Highlights.' : 'Removed from Highlights.', 'success');
                      }}
                      className="p-1.5 rounded-lg hover:bg-white/10"
                    >
                      <Star className={`w-4 h-4 ${activeStory.isHighlight ? 'fill-amber-400 text-amber-400' : ''}`} />
                    </button>
                    <button
                      type="button"
                      title="Archive story"
                      onClick={async () => {
                        await updateStoryFlags(activeStory.id, { archived: true });
                        setActiveStory(null);
                        await onChanged();
                        showToast('Story moved to Archive.', 'success');
                      }}
                      className="p-1.5 rounded-lg hover:bg-white/10"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      title="Delete story"
                      onClick={async () => {
                        await deleteStory(activeStory.id);
                        setActiveStory(null);
                        await onChanged();
                        showToast('Story deleted.', 'info');
                      }}
                      className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
                <button type="button" onClick={() => setActiveStory(null)} className="p-1.5 rounded-lg hover:bg-white/10">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              className="flex-1 min-h-[280px] flex flex-col items-center justify-center p-6 text-center relative overflow-y-auto"
              style={{ backgroundColor: activeStory.backgroundColor || '#2F5D50' }}
            >
              {activeStory.sticker && (
                <span className="text-4xl mb-2">{activeStory.sticker}</span>
              )}
              {activeStory.kind === 'photo' && activeStory.mediaUrl && (
                <SafeImage src={activeStory.mediaUrl} alt={activeStory.caption || 'Story'} className="max-h-72 rounded-xl object-contain" />
              )}
              {activeStory.kind === 'video' && activeStory.mediaUrl && (
                <video src={activeStory.mediaUrl} controls autoPlay className="max-h-72 rounded-xl w-full" />
              )}
              {(activeStory.kind === 'text' || activeStory.kind === 'journal') && (
                <p className="font-serif-display text-lg leading-relaxed whitespace-pre-wrap">
                  {activeStory.textContent}
                </p>
              )}
              {activeStory.caption && (
                <p className="mt-3 text-xs text-white/90 bg-black/30 px-3 py-1.5 rounded-lg">
                  {activeStory.caption}
                </p>
              )}
            </div>

            <div className="p-3 border-t border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {REACTION_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        await reactToStory(activeStory.id, user.uid, em);
                        await onChanged();
                        showToast(`Reacted ${em}`, 'success');
                      }}
                      className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-sm"
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-white/70 inline-flex items-center gap-1">
                  <Heart className="w-3.5 h-3.5" /> {activeStory.reactionCount}
                </span>
              </div>

              {activeStory.authorId === user?.uid && replies.length > 0 && (
                <div className="max-h-24 overflow-y-auto space-y-1 text-[11px] bg-white/5 rounded-lg p-2">
                  {replies.map((r) => (
                    <p key={r.id}>
                      <span className="font-medium">{r.senderName}:</span> {r.content}
                    </p>
                  ))}
                </div>
              )}

              <form onSubmit={handleSendReply} className="flex gap-2">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Send a private reply..."
                  className="flex-1 px-3 py-1.5 rounded-lg bg-white/10 text-xs placeholder:text-white/50 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingReply || !replyText.trim()}
                  className="px-3 py-1.5 rounded-lg bg-[#6BA894] text-[#0F1110] text-xs font-medium disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
