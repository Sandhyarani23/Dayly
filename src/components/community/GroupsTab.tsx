import React, { useMemo, useState } from 'react';
import {
  Flag,
  Heart,
  Loader2,
  Lock,
  MessageSquare,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { summarizeGroupDiscussion } from '../../lib/api';
import {
  addGroupPostComment,
  createGroup,
  createGroupPost,
  deleteGroup,
  deleteGroupPost,
  formatRelativeTime,
  inviteMemberToGroup,
  joinGroup,
  leaveGroup,
  listGroupMembers,
  listGroupPostComments,
  listGroupPosts,
  reactGroupPost,
  removeGroupMember,
  submitModerationReport,
  togglePinGroupPost,
  updateGroupMemberRole,
} from '../../lib/community';
import {
  COMMUNITY_CATEGORIES,
  type CommunityGroup,
  type Friendship,
  type GroupMember,
  type GroupPost,
  type PublicComment,
} from '../../types';

interface GroupsTabProps {
  groups: CommunityGroup[];
  friendships: Friendship[];
  onRefresh: () => Promise<void>;
}

export function GroupsTab({ groups, friendships, onRefresh }: GroupsTabProps) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(COMMUNITY_CATEGORIES[0]);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [creating, setCreating] = useState(false);

  const [activeGroup, setActiveGroup] = useState<CommunityGroup | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [posts, setPosts] = useState<GroupPost[]>([]);
  const [newPost, setNewPost] = useState('');
  const [posting, setPosting] = useState(false);
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [postComments, setPostComments] = useState<PublicComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [aiSummary, setAiSummary] = useState<{ summary: string; keyTakeaways: string[]; tone: string } | null>(null);
  const [summarizing, setSummarizing] = useState(false);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q)
    );
  }, [groups, search]);

  const loadGroupDetails = async (group: CommunityGroup) => {
    setActiveGroup(group);
    setAiSummary(null);
    setOpenCommentsPostId(null);
    const [mems, grpPosts] = await Promise.all([
      listGroupMembers(group.id),
      listGroupPosts(group.id),
    ]);
    setMembers(mems);
    setPosts(grpPosts);
  };

  const myMember = members.find((m) => m.userId === user?.uid);
  const isStaff =
    Boolean(user && activeGroup) &&
    (activeGroup!.creatorId === user!.uid ||
      (activeGroup!.adminIds || []).includes(user!.uid) ||
      (activeGroup!.moderatorIds || []).includes(user!.uid));
  const isAdmin =
    Boolean(user && activeGroup) &&
    (activeGroup!.creatorId === user!.uid || (activeGroup!.adminIds || []).includes(user!.uid));

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;
    setCreating(true);
    try {
      await createGroup({
        creatorId: user.uid,
        creatorName: profile?.displayName || 'Creator',
        creatorPhotoURL: profile?.photoURL || '',
        name: name.trim(),
        description: description.trim(),
        category,
        visibility,
      });
      setName('');
      setDescription('');
      setCreateOpen(false);
      await onRefresh();
      showToast('Community group created.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create group.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleSummarize = async () => {
    if (!activeGroup || posts.length === 0) return;
    setSummarizing(true);
    try {
      const res = await summarizeGroupDiscussion({
        groupName: activeGroup.name,
        posts: posts.slice(0, 20).map((p) => ({
          authorName: p.authorName,
          content: p.content,
        })),
      });
      setAiSummary(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not summarize discussion.', 'error');
    } finally {
      setSummarizing(false);
    }
  };

  if (activeGroup) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveGroup(null)}
            className="text-xs text-[#6E6A63] hover:text-[#1C1917]"
          >
            ← All groups
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            {!myMember ? (
              <button
                type="button"
                onClick={async () => {
                  if (!user) return;
                  await joinGroup(activeGroup.id, {
                    uid: user.uid,
                    displayName: profile?.displayName || 'Member',
                    photoURL: profile?.photoURL || '',
                  });
                  await loadGroupDetails(activeGroup);
                  await onRefresh();
                  showToast('Joined group.', 'success');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-[#2F5D50] text-white text-xs font-medium"
              >
                Join group
              </button>
            ) : activeGroup.creatorId !== user?.uid ? (
              <button
                type="button"
                onClick={async () => {
                  if (!user) return;
                  await leaveGroup(activeGroup.id, user.uid);
                  await loadGroupDetails(activeGroup);
                  await onRefresh();
                  showToast('Left group.', 'info');
                }}
                className="px-3.5 py-1.5 rounded-xl border text-xs font-medium"
              >
                Leave group
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await deleteGroup(activeGroup.id);
                  setActiveGroup(null);
                  await onRefresh();
                  showToast('Group deleted.', 'info');
                }}
                className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 text-xs"
              >
                Delete group
              </button>
            )}
            <button
              type="button"
              disabled={summarizing || posts.length === 0}
              onClick={() => void handleSummarize()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894] text-xs font-medium disabled:opacity-50"
            >
              {summarizing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Summarize discussion
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="font-serif-display text-2xl font-medium">{activeGroup.name}</h2>
            {activeGroup.visibility === 'private' && <Lock className="w-4 h-4 text-[#6E6A63]" />}
          </div>
          <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
            {activeGroup.category} · {members.length} members · {posts.length} posts
          </p>
          {activeGroup.description && <p className="text-sm pt-2">{activeGroup.description}</p>}
        </div>

        {aiSummary && (
          <div className="rounded-2xl border border-[#2F5D50]/25 bg-[#E6EFEC]/50 dark:bg-[#1C2E28]/50 p-4 space-y-2 text-xs">
            <p className="font-semibold">AI Discussion Summary · {aiSummary.tone}</p>
            <p className="leading-relaxed">{aiSummary.summary}</p>
            {aiSummary.keyTakeaways.length > 0 && (
              <ul className="list-disc pl-4 space-y-0.5 text-[#6E6A63] dark:text-[#9EA39C]">
                {aiSummary.keyTakeaways.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Discussions */}
          <div className="lg:col-span-8 space-y-4">
            {myMember && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!user || !newPost.trim()) return;
                  setPosting(true);
                  try {
                    await createGroupPost({
                      groupId: activeGroup.id,
                      authorId: user.uid,
                      authorName: profile?.displayName || 'Member',
                      authorPhotoURL: profile?.photoURL || '',
                      content: newPost.trim(),
                    });
                    setNewPost('');
                    await loadGroupDetails(activeGroup);
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Could not post.', 'error');
                  } finally {
                    setPosting(false);
                  }
                }}
                className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-4 space-y-3"
              >
                <textarea
                  rows={3}
                  value={newPost}
                  onChange={(e) => setNewPost(e.target.value)}
                  placeholder="Start a reflection or question with the group..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={posting || !newPost.trim()}
                    className="px-4 py-1.5 rounded-xl bg-[#2F5D50] text-white text-xs font-medium disabled:opacity-50"
                  >
                    {posting ? 'Posting...' : 'Post to group'}
                  </button>
                </div>
              </form>
            )}

            {posts.length === 0 ? (
              <p className="text-xs text-[#6E6A63] text-center py-6">No posts yet. Start the first conversation.</p>
            ) : (
              posts.map((post) => (
                <div
                  key={post.id}
                  className={`rounded-2xl border bg-white dark:bg-[#161917] p-4 space-y-3 ${
                    post.pinned ? 'border-[#2F5D50]' : 'border-[#E6E2DA] dark:border-[#2A302C]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <div>
                      <span className="font-medium">{post.authorName}</span>{' '}
                      <span className="text-[#6E6A63]">· {formatRelativeTime(post.createdAt)}</span>
                      {post.pinned && (
                        <span className="ml-2 inline-flex items-center gap-0.5 text-[#2F5D50] font-medium">
                          <Pin className="w-3 h-3" /> Pinned
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isStaff && (
                        <button
                          type="button"
                          title={post.pinned ? 'Unpin' : 'Pin post'}
                          onClick={async () => {
                            await togglePinGroupPost(activeGroup.id, post.id, !post.pinned);
                            await loadGroupDetails(activeGroup);
                          }}
                          className="p-1 text-[#6E6A63] hover:text-[#2F5D50]"
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {(post.authorId === user?.uid || isStaff) && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteGroupPost(activeGroup.id, post.id);
                            await loadGroupDetails(activeGroup);
                          }}
                          className="p-1 text-[#6E6A63] hover:text-[#9F1239]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await submitModerationReport({
                            reporterId: user.uid,
                            targetType: 'group_post',
                            targetId: post.id,
                            reason: 'Flagged group discussion post',
                          });
                          showToast('Post reported.', 'info');
                        }}
                        className="p-1 text-[#6E6A63] hover:text-[#9F1239]"
                      >
                        <Flag className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm whitespace-pre-wrap leading-relaxed">{post.content}</p>
                  <div className="flex items-center gap-4 text-xs text-[#6E6A63] pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C]">
                    <button
                      type="button"
                      onClick={async () => {
                        await reactGroupPost(activeGroup.id, post.id);
                        await loadGroupDetails(activeGroup);
                      }}
                      className="inline-flex items-center gap-1 hover:text-rose-600"
                    >
                      <Heart className="w-3.5 h-3.5" /> {post.reactionCount}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (openCommentsPostId === post.id) {
                          setOpenCommentsPostId(null);
                          return;
                        }
                        setOpenCommentsPostId(post.id);
                        setPostComments(await listGroupPostComments(activeGroup.id, post.id));
                      }}
                      className="inline-flex items-center gap-1 hover:text-[#2F5D50]"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> {post.commentCount} comments
                    </button>
                  </div>

                  {openCommentsPostId === post.id && (
                    <div className="space-y-2 pt-2">
                      {postComments.map((c) => (
                        <div key={c.id} className="text-xs bg-[#FAF9F6] dark:bg-[#121513] rounded-lg p-2.5">
                          <span className="font-medium">{c.authorName}:</span> {c.content}
                        </div>
                      ))}
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!user || !commentText.trim()) return;
                          await addGroupPostComment({
                            groupId: activeGroup.id,
                            postId: post.id,
                            authorId: user.uid,
                            authorName: profile?.displayName || 'Member',
                            content: commentText.trim(),
                          });
                          setCommentText('');
                          setPostComments(await listGroupPostComments(activeGroup.id, post.id));
                          await loadGroupDetails(activeGroup);
                        }}
                        className="flex gap-2"
                      >
                        <input
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          placeholder="Reply..."
                          className="flex-1 px-2.5 py-1.5 rounded-lg border text-xs bg-transparent"
                        />
                        <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#2F5D50] text-white text-xs">
                          Send
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Members & Invitations */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6E6A63]">
                Members ({members.length})
              </h3>
              <div className="space-y-2">
                {members.map((m) => (
                  <div key={m.userId} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{m.displayName}</p>
                      <p className="text-[10px] text-[#6E6A63] capitalize">
                        {m.role}{m.status === 'invited' ? ' · invited' : ''}
                      </p>
                    </div>
                    {isAdmin && m.userId !== activeGroup.creatorId && (
                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          value={m.role}
                          onChange={async (e) => {
                            await updateGroupMemberRole(
                              activeGroup,
                              m.userId,
                              e.target.value as 'admin' | 'moderator' | 'member'
                            );
                            await loadGroupDetails(activeGroup);
                            await onRefresh();
                          }}
                          className="text-[10px] border rounded px-1 py-0.5 bg-transparent"
                        >
                          <option value="member">member</option>
                          <option value="moderator">moderator</option>
                          <option value="admin">admin</option>
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            await removeGroupMember(activeGroup.id, m.userId);
                            await loadGroupDetails(activeGroup);
                          }}
                          className="p-1 text-[#6E6A63] hover:text-[#9F1239]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {isAdmin && friendships.length > 0 && (
              <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6E6A63]">Invite friends</h3>
                {friendships.map((f) => {
                  const otherUid = f.members.find((id) => id !== user?.uid) || '';
                  if (!otherUid || members.some((m) => m.userId === otherUid)) return null;
                  const otherName = f.memberNames?.[otherUid] || 'Friend';
                  return (
                    <div key={f.id} className="flex items-center justify-between text-xs">
                      <span className="truncate">{otherName}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await inviteMemberToGroup(activeGroup.id, {
                            uid: otherUid,
                            displayName: otherName,
                            photoURL: f.memberPhotos?.[otherUid] || '',
                          });
                          await loadGroupDetails(activeGroup);
                          showToast(`Invited ${otherName}.`, 'success');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#E6EFEC] text-[#2F5D50] text-[10px] font-medium"
                      >
                        <UserPlus className="w-3 h-3" /> Invite
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6E6A63]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search groups & circles..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F5D50] text-white text-xs font-medium whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Create group
        </button>
      </div>

      {createOpen && (
        <form
          onSubmit={handleCreateGroup}
          className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Group name"
              required
              className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            >
              {COMMUNITY_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
              className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            >
              <option value="public">Public circle</option>
              <option value="private">Private circle (invite only)</option>
            </select>
          </div>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What brings this group together?"
            className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-1.5 rounded-lg border text-xs">
              Cancel
            </button>
            <button type="submit" disabled={creating} className="px-4 py-1.5 rounded-lg bg-[#2F5D50] text-white text-xs font-medium">
              {creating ? 'Creating...' : 'Create circle'}
            </button>
          </div>
        </form>
      )}

      {filteredGroups.length === 0 ? (
        <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-10 text-center">
          <p className="font-serif-display text-lg">No groups yet</p>
          <p className="text-xs text-[#6E6A63] mt-1">Create a calm space for shared journaling themes and reflections.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredGroups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => void loadGroupDetails(g)}
              className="text-left rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 hover:border-[#2F5D50] transition-colors space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif-display text-lg font-medium flex items-center gap-1.5 truncate">
                  <Users className="w-4 h-4 text-[#2F5D50] shrink-0" />
                  <span className="truncate">{g.name}</span>
                </h3>
                {g.visibility === 'private' && <Lock className="w-3.5 h-3.5 text-[#6E6A63] shrink-0" />}
              </div>
              <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] line-clamp-2">{g.description || 'Community reflection circle'}</p>
              <p className="text-[11px] text-[#6E6A63] font-mono">
                {g.category} · {g.memberCount} members · {g.postCount} posts
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
