import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Flag,
  Heart,
  Loader2,
  MessageCircle,
  Search,
  Share2,
  ShieldBan,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { discoverCommunityByInterests } from '../../lib/api';
import {
  addPublicJournalComment,
  blockUser,
  deletePublicJournal,
  deletePublicJournalComment,
  formatRelativeTime,
  hasUserLikedJournal,
  listPublicJournalComments,
  submitModerationReport,
  toggleBookmarkJournal,
  toggleLikePublicJournal,
} from '../../lib/community';
import { COMMUNITY_CATEGORIES, type CommunityGroup, type JournalBookmark, type PublicComment, type PublicJournalPost } from '../../types';

interface PublicJournalsTabProps {
  posts: PublicJournalPost[];
  groups: CommunityGroup[];
  bookmarks: JournalBookmark[];
  blockedIds: Set<string>;
  interests: string[];
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => Promise<void>;
  onRefresh: () => Promise<void>;
}

export function PublicJournalsTab({
  posts,
  groups,
  bookmarks,
  blockedIds,
  interests,
  hasMore,
  loadingMore,
  onLoadMore,
  onRefresh,
}: PublicJournalsTabProps) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [sortMode, setSortMode] = useState<'recent' | 'trending' | 'saved'>('recent');
  const [category, setCategory] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [aiRecommendedIds, setAiRecommendedIds] = useState<string[]>([]);
  const [aiReason, setAiReason] = useState('');
  const [runningAi, setRunningAi] = useState(false);

  const [openPost, setOpenPost] = useState<PublicJournalPost | null>(null);
  const [comments, setComments] = useState<PublicComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [submittingComment, setSubmittingComment] = useState(false);

  const bookmarkedIds = useMemo(() => new Set(bookmarks.map((b) => b.postId)), [bookmarks]);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = posts.filter((p) => !blockedIds.has(p.authorId));
    if (sortMode === 'saved') {
      list = list.filter((p) => bookmarkedIds.has(p.id));
    }
    if (category !== 'All') {
      list = list.filter((p) => p.category === category);
    }
    if (q) {
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.summary || '').toLowerCase().includes(q) ||
          p.authorName.toLowerCase().includes(q) ||
          (p.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    }
    if (sortMode === 'trending') {
      list = [...list].sort(
        (a, b) =>
          b.likeCount * 2 + b.commentCount * 3 + b.bookmarkCount -
          (a.likeCount * 2 + a.commentCount * 3 + a.bookmarkCount)
      );
    }
    if (aiRecommendedIds.length > 0) {
      const recSet = new Set(aiRecommendedIds);
      list = [...list].sort((a, b) => Number(recSet.has(b.id)) - Number(recSet.has(a.id)));
    }
    return list;
  }, [posts, blockedIds, sortMode, bookmarkedIds, category, search, aiRecommendedIds]);

  const handleOpenPost = async (post: PublicJournalPost) => {
    setOpenPost(post);
    setComments([]);
    try {
      const [cmts, liked] = await Promise.all([
        listPublicJournalComments(post.id),
        user ? hasUserLikedJournal(post.id, user.uid) : Promise.resolve(false),
      ]);
      setComments(cmts);
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (liked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
    } catch {
      // ignore
    }
  };

  const handleToggleLike = async (post: PublicJournalPost) => {
    if (!user) return;
    try {
      const currently = likedIds.has(post.id) || (await hasUserLikedJournal(post.id, user.uid));
      const nowLiked = await toggleLikePublicJournal(post.id, user.uid, currently);
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (nowLiked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      await onRefresh();
      if (openPost?.id === post.id) {
        setOpenPost({ ...post, likeCount: Math.max(0, post.likeCount + (nowLiked ? 1 : -1)) });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update like.', 'error');
    }
  };

  const handleToggleBookmark = async (post: PublicJournalPost) => {
    if (!user) return;
    try {
      const nowSaved = await toggleBookmarkJournal(user.uid, post, bookmarkedIds.has(post.id));
      await onRefresh();
      showToast(nowSaved ? 'Bookmarked journal.' : 'Removed bookmark.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update bookmark.', 'error');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !openPost || !commentText.trim()) return;
    setSubmittingComment(true);
    try {
      await addPublicJournalComment({
        postId: openPost.id,
        authorId: user.uid,
        authorName: profile?.displayName || 'Solis Member',
        authorPhotoURL: profile?.photoURL || '',
        content: commentText.trim(),
      });
      setCommentText('');
      setComments(await listPublicJournalComments(openPost.id));
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not post comment.', 'error');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleAiDiscover = async () => {
    const activeInterests = interests.length > 0 ? interests : ['mindfulness', 'gratitude', 'growth'];
    setRunningAi(true);
    try {
      const res = await discoverCommunityByInterests({
        interests: activeInterests,
        availableGroups: groups.slice(0, 15).map((g) => ({
          id: g.id,
          name: g.name,
          category: g.category,
          description: g.description,
        })),
        availableJournals: posts.slice(0, 20).map((p) => ({
          id: p.id,
          title: p.title,
          category: p.category,
          summary: p.summary || p.content.slice(0, 150),
        })),
      });
      setAiRecommendedIds(res.recommendedJournalIds || []);
      setAiReason(res.reasoning || '');
      showToast('Sorted community feed by your shared interests.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'AI discovery failed.', 'error');
    } finally {
      setRunningAi(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6E6A63]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search public journals, tags, authors..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-sm"
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex p-1 rounded-lg bg-[#F2F0EB] dark:bg-[#1F2421]">
            {(['recent', 'trending', 'saved'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSortMode(m)}
                className={`px-3 py-1 rounded-md text-xs font-medium capitalize inline-flex items-center gap-1 ${
                  sortMode === m ? 'bg-white dark:bg-[#161917] shadow-sm' : 'text-[#6E6A63]'
                }`}
              >
                {m === 'trending' && <TrendingUp className="w-3 h-3" />}
                {m}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={runningAi || posts.length === 0}
            onClick={() => void handleAiDiscover()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#2F5D50]/30 bg-[#E6EFEC]/60 dark:bg-[#1C2E28]/60 text-[#2F5D50] dark:text-[#6BA894] text-xs font-medium disabled:opacity-50"
          >
            {runningAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Match interests
          </button>
        </div>
      </div>

      {/* Categories */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {['All', ...COMMUNITY_CATEGORIES].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-3 py-1 rounded-full text-xs shrink-0 border transition-colors ${
              category === cat
                ? 'bg-[#2F5D50] text-white border-[#2F5D50]'
                : 'border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {aiReason && (
        <p className="text-xs text-[#2F5D50] dark:text-[#6BA894] bg-[#E6EFEC]/50 dark:bg-[#1C2E28]/50 px-3.5 py-2 rounded-xl">
          AI discovery: {aiReason}
        </p>
      )}

      {filteredPosts.length === 0 ? (
        <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-10 text-center space-y-2">
          <p className="font-serif-display text-lg">No public journals yet</p>
          <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
            Open any private entry in Journal and click &ldquo;Publish publicly&rdquo; to share a safe copy here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredPosts.map((post) => {
            const isBookmarked = bookmarkedIds.has(post.id);
            const isRec = aiRecommendedIds.includes(post.id);
            return (
              <article
                key={post.id}
                className={`rounded-2xl border bg-white dark:bg-[#161917] p-5 flex flex-col justify-between gap-4 ${
                  isRec ? 'border-[#2F5D50] ring-1 ring-[#2F5D50]/20' : 'border-[#E6E2DA] dark:border-[#2A302C]'
                }`}
              >
                <button type="button" onClick={() => void handleOpenPost(post)} className="text-left space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                    <span className="truncate font-medium text-[#1C1917] dark:text-[#F3F2EE]">
                      {post.authorName}
                    </span>
                    <span className="shrink-0">
                      {post.category} · {formatRelativeTime(post.createdAt)}
                    </span>
                  </div>
                  <h3 className="font-serif-display text-xl font-medium leading-snug">{post.title}</h3>
                  <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] line-clamp-3 leading-relaxed">
                    {post.summary || post.content}
                  </p>
                  {(post.tags || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {post.tags!.slice(0, 4).map((t) => (
                        <span key={t} className="text-[10px] px-2 py-0.5 rounded bg-[#F2F0EB] dark:bg-[#1F2421]">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </button>

                <div className="flex items-center justify-between pt-3 border-t border-[#E6E2DA] dark:border-[#2A302C] text-xs">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleToggleLike(post)}
                      className={`inline-flex items-center gap-1 ${likedIds.has(post.id) ? 'text-rose-600' : 'text-[#6E6A63]'}`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${likedIds.has(post.id) ? 'fill-current' : ''}`} />
                      {post.likeCount}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenPost(post)}
                      className="inline-flex items-center gap-1 text-[#6E6A63]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      {post.commentCount}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleBookmark(post)}
                      className={`inline-flex items-center gap-1 ${isBookmarked ? 'text-[#2F5D50] dark:text-[#6BA894]' : 'text-[#6E6A63]'}`}
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(`${post.title} — ${window.location.href}`).catch(() => {});
                        showToast('Share link copied.', 'success');
                      }}
                      className="text-[#6E6A63] hover:text-[#2F5D50]"
                      title="Copy share link"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {post.authorId === user?.uid ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await deletePublicJournal(post.id);
                        await onRefresh();
                        showToast('Removed public journal.', 'info');
                      }}
                      className="text-[#6E6A63] hover:text-[#9F1239]"
                      title="Delete public copy"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        await submitModerationReport({
                          reporterId: user.uid,
                          targetType: 'journal',
                          targetId: post.id,
                          reason: 'Inappropriate or unsafe content',
                        });
                        showToast('Report submitted privately.', 'info');
                      }}
                      className="text-[#6E6A63] hover:text-[#9F1239]"
                      title="Report post"
                    >
                      <Flag className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {hasMore && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void onLoadMore()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
          >
            {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Load more
          </button>
        </div>
      )}

      {/* Post Reader & Comments Modal */}
      {openPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                  {openPost.authorName} · {openPost.category} · {formatRelativeTime(openPost.createdAt)}
                </p>
                <h2 className="font-serif-display text-2xl font-medium mt-1">{openPost.title}</h2>
              </div>
              <button type="button" onClick={() => setOpenPost(null)} className="text-xs px-2.5 py-1 rounded-lg border">
                Close
              </button>
            </div>

            <p className="text-sm leading-[1.8] whitespace-pre-wrap">{openPost.content}</p>

            {openPost.authorId !== user?.uid && (
              <div className="flex items-center gap-3 text-xs pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C]">
                <button
                  type="button"
                  onClick={async () => {
                    if (!user) return;
                    await blockUser(user.uid, openPost.authorId, openPost.authorName);
                    setOpenPost(null);
                    await onRefresh();
                    showToast(`Blocked ${openPost.authorName}.`, 'info');
                  }}
                  className="inline-flex items-center gap-1 text-[#6E6A63] hover:text-[#9F1239]"
                >
                  <ShieldBan className="w-3.5 h-3.5" /> Block author
                </button>
              </div>
            )}

            <div className="space-y-3 pt-3 border-t border-[#E6E2DA] dark:border-[#2A302C]">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6E6A63]">
                Comments ({comments.length})
              </h3>
              <form onSubmit={handleAddComment} className="flex gap-2">
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Write a kind reflection or comment..."
                  maxLength={2000}
                  className="flex-1 px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
                />
                <button
                  type="submit"
                  disabled={submittingComment || !commentText.trim()}
                  className="px-4 py-2 rounded-xl bg-[#2F5D50] text-white text-xs font-medium disabled:opacity-50"
                >
                  Post
                </button>
              </form>

              <div className="space-y-2.5">
                {comments.map((c) => (
                  <div key={c.id} className="rounded-xl bg-[#FAF9F6] dark:bg-[#121513] p-3 text-xs flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">
                        {c.authorName} <span className="text-[#6E6A63] font-normal">· {formatRelativeTime(c.createdAt)}</span>
                      </p>
                      <p className="mt-1 text-sm">{c.content}</p>
                    </div>
                    {(c.authorId === user?.uid || openPost.authorId === user?.uid) && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deletePublicJournalComment(openPost.id, c.id);
                          setComments(await listPublicJournalComments(openPost.id));
                          await onRefresh();
                        }}
                        className="text-[#6E6A63] hover:text-[#9F1239]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
