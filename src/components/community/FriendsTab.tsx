import React, { useMemo, useState } from 'react';
import {
  Check,
  Flag,
  Save,
  ShieldBan,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  blockUser,
  cancelFriendRequest,
  formatRelativeTime,
  removeFriendship,
  respondFriendRequest,
  sendFriendRequest,
  submitModerationReport,
  toggleFollowUser,
  upsertPublicProfile,
} from '../../lib/community';
import type {
  FollowRecord,
  FriendRequest,
  Friendship,
  PublicJournalPost,
  PublicProfile,
} from '../../types';

interface FriendsTabProps {
  myProfile: PublicProfile | null;
  discoverable: PublicProfile[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
  friendships: Friendship[];
  following: FollowRecord[];
  publicJournals: PublicJournalPost[];
  blockedIds: Set<string>;
  onRefresh: () => Promise<void>;
}

export function FriendsTab({
  myProfile,
  discoverable,
  incoming,
  outgoing,
  friendships,
  following,
  publicJournals,
  blockedIds,
  onRefresh,
}: FriendsTabProps) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState(myProfile?.displayName || profile?.displayName || '');
  const [photoURL, setPhotoURL] = useState(myProfile?.photoURL || profile?.photoURL || '');
  const [bio, setBio] = useState(myProfile?.bio || profile?.bio || '');
  const [interestsInput, setInterestsInput] = useState((myProfile?.interests || []).join(', '));
  const [isDiscoverable, setIsDiscoverable] = useState(myProfile?.isDiscoverable ?? false);
  const [allowFriendRequests, setAllowFriendRequests] = useState(myProfile?.allowFriendRequests ?? true);
  const [showActivityToFriends, setShowActivityToFriends] = useState(myProfile?.showActivityToFriends ?? true);
  const [savingProfile, setSavingProfile] = useState(false);

  const friendIds = useMemo(() => {
    const s = new Set<string>();
    for (const f of friendships) {
      for (const m of f.members) if (m !== user?.uid) s.add(m);
    }
    return s;
  }, [friendships, user?.uid]);

  const followingIds = useMemo(() => new Set(following.map((f) => f.targetId)), [following]);
  const outgoingToIds = useMemo(() => new Set(outgoing.map((r) => r.toUid)), [outgoing]);
  const incomingFromIds = useMemo(() => new Set(incoming.map((r) => r.fromUid)), [incoming]);

  const friendsFeed = useMemo(
    () =>
      publicJournals
        .filter((p) => (friendIds.has(p.authorId) || followingIds.has(p.authorId)) && !blockedIds.has(p.authorId))
        .slice(0, 12),
    [publicJournals, friendIds, followingIds, blockedIds]
  );

  const handleSavePublicProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    try {
      const interests = interestsInput
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 15);
      await upsertPublicProfile(user.uid, {
        displayName: displayName.trim() || profile?.displayName || 'Solis Member',
        photoURL: photoURL.trim(),
        bio: bio.trim(),
        interests,
        isDiscoverable,
        allowFriendRequests,
        showActivityToFriends,
      });
      await onRefresh();
      showToast('Public community profile saved (your email is never shared).', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save public profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Opt-in Public Profile */}
      <form
        onSubmit={handleSavePublicProfile}
        className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-4"
      >
        <div>
          <h3 className="font-serif-display text-lg font-medium">Your public community profile</h3>
          <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
            Opt-in only. Your email address and private journals are never stored or shown here.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Public display name"
            className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          />
          <input
            value={photoURL}
            onChange={(e) => setPhotoURL(e.target.value)}
            placeholder="Avatar URL (optional)"
            className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          />
        </div>
        <textarea
          rows={2}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="A short bio for friends and groups..."
          className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
        />
        <input
          value={interestsInput}
          onChange={(e) => setInterestsInput(e.target.value)}
          placeholder="Interests (comma separated, e.g. mindfulness, travel, poetry)"
          className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
        />
        <div className="flex flex-wrap gap-4 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isDiscoverable} onChange={(e) => setIsDiscoverable(e.target.checked)} className="accent-[#2F5D50]" />
            <span>Discoverable in People directory</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={allowFriendRequests} onChange={(e) => setAllowFriendRequests(e.target.checked)} className="accent-[#2F5D50]" />
            <span>Allow friend requests</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={showActivityToFriends} onChange={(e) => setShowActivityToFriends(e.target.checked)} className="accent-[#2F5D50]" />
            <span>Share public activity with friends</span>
          </label>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F5D50] text-white text-xs font-medium disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {savingProfile ? 'Saving...' : myProfile ? 'Update public profile' : 'Create public profile'}
          </button>
        </div>
      </form>

      {/* Incoming Friend Requests */}
      {incoming.length > 0 && (
        <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
          <h3 className="font-serif-display text-base font-medium">Incoming requests ({incoming.length})</h3>
          {incoming.map((req) => (
            <div key={req.id} className="flex items-center justify-between gap-3 py-2 border-t first:border-t-0 border-[#E6E2DA] dark:border-[#2A302C]">
              <span className="text-sm font-medium">{req.fromName}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await respondFriendRequest(req, true);
                    await onRefresh();
                    showToast(`You are now friends with ${req.fromName}.`, 'success');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2F5D50] text-white text-xs font-medium"
                >
                  <Check className="w-3.5 h-3.5" /> Accept
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await respondFriendRequest(req, false);
                    await onRefresh();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs"
                >
                  <X className="w-3.5 h-3.5" /> Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Friends List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
          <h3 className="font-serif-display text-base font-medium flex items-center gap-2">
            <Users className="w-4 h-4 text-[#2F5D50]" />
            Friends ({friendships.length})
          </h3>
          {friendships.length === 0 ? (
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
              No friends yet. Enable discovery or send a request below.
            </p>
          ) : (
            <div className="space-y-2.5">
              {friendships.map((f) => {
                const otherUid = f.members.find((m) => m !== user?.uid) || '';
                const otherName = f.memberNames?.[otherUid] || 'Friend';
                const isFollowing = followingIds.has(otherUid);
                return (
                  <div key={f.id} className="flex items-center justify-between gap-2 py-2 border-t first:border-t-0 border-[#E6E2DA] dark:border-[#2A302C]">
                    <span className="text-sm font-medium truncate">{otherName}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await toggleFollowUser(user.uid, otherUid, isFollowing);
                          await onRefresh();
                        }}
                        className="px-2.5 py-1 rounded-lg border text-[11px]"
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                      <button
                        type="button"
                        title="Remove friend"
                        onClick={async () => {
                          await removeFriendship(f.id);
                          await onRefresh();
                          showToast('Removed friend.', 'info');
                        }}
                        className="p-1.5 text-[#6E6A63] hover:text-[#9F1239]"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Block user"
                        onClick={async () => {
                          if (!user) return;
                          await blockUser(user.uid, otherUid, otherName);
                          await removeFriendship(f.id);
                          await onRefresh();
                          showToast(`Blocked ${otherName}.`, 'info');
                        }}
                        className="p-1.5 text-[#6E6A63] hover:text-[#9F1239]"
                      >
                        <ShieldBan className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {outgoing.length > 0 && (
            <div className="pt-3 border-t border-[#E6E2DA] dark:border-[#2A302C] space-y-2">
              <p className="text-[11px] font-medium text-[#6E6A63]">Pending sent requests</p>
              {outgoing.map((req) => (
                <div key={req.id} className="flex items-center justify-between text-xs">
                  <span>{req.toName}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await cancelFriendRequest(req.id);
                      await onRefresh();
                    }}
                    className="text-[#6E6A63] hover:underline"
                  >
                    Cancel
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Discover People */}
        <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
          <h3 className="font-serif-display text-base font-medium">Discover people</h3>
          {discoverable.filter((p) => p.ownerId !== user?.uid && !blockedIds.has(p.ownerId)).length === 0 ? (
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
              No other discoverable members yet. Toggle &ldquo;Discoverable&rdquo; above to appear here.
            </p>
          ) : (
            <div className="space-y-2.5">
              {discoverable
                .filter((p) => p.ownerId !== user?.uid && !blockedIds.has(p.ownerId))
                .map((p) => {
                  const isFriend = friendIds.has(p.ownerId);
                  const sent = outgoingToIds.has(p.ownerId);
                  const received = incomingFromIds.has(p.ownerId);
                  const isFollowing = followingIds.has(p.ownerId);
                  return (
                    <div key={p.id} className="flex items-start justify-between gap-3 py-2 border-t first:border-t-0 border-[#E6E2DA] dark:border-[#2A302C]">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{p.displayName}</p>
                        {p.bio && <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] line-clamp-1">{p.bio}</p>}
                        {(p.interests || []).length > 0 && (
                          <p className="text-[10px] text-[#6E6A63] mt-0.5 truncate">
                            {p.interests!.slice(0, 4).join(' · ')}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!user) return;
                            await toggleFollowUser(user.uid, p.ownerId, isFollowing);
                            await onRefresh();
                          }}
                          className="px-2 py-1 rounded-lg border text-[11px]"
                        >
                          {isFollowing ? 'Unfollow' : 'Follow'}
                        </button>
                        {!isFriend && !sent && !received && p.allowFriendRequests && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!user) return;
                              await sendFriendRequest({
                                fromUid: user.uid,
                                fromName: myProfile?.displayName || profile?.displayName || 'Solis Member',
                                fromPhotoURL: myProfile?.photoURL || profile?.photoURL || '',
                                toUid: p.ownerId,
                                toName: p.displayName,
                                toPhotoURL: p.photoURL || '',
                              });
                              await onRefresh();
                              showToast(`Friend request sent to ${p.displayName}.`, 'success');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2F5D50] text-white text-[11px]"
                          >
                            <UserPlus className="w-3 h-3" /> Add
                          </button>
                        )}
                        {sent && <span className="text-[10px] text-[#6E6A63]">Requested</span>}
                        <button
                          type="button"
                          title="Report profile"
                          onClick={async () => {
                            if (!user) return;
                            await submitModerationReport({
                              reporterId: user.uid,
                              targetType: 'user',
                              targetId: p.ownerId,
                              reason: 'Inappropriate profile',
                            });
                            showToast('Report submitted.', 'info');
                          }}
                          className="p-1 text-[#6E6A63] hover:text-[#9F1239]"
                        >
                          <Flag className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>

      {/* Friends Activity Feed */}
      <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
        <h3 className="font-serif-display text-base font-medium">Friends &amp; following activity</h3>
        {friendsFeed.length === 0 ? (
          <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
            When friends or people you follow publish public journals, they appear here.
          </p>
        ) : (
          <div className="divide-y divide-[#E6E2DA] dark:divide-[#2A302C]">
            {friendsFeed.map((p) => (
              <div key={p.id} className="py-3 first:pt-0 last:pb-0">
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                  <span className="font-medium text-[#1C1917] dark:text-[#F3F2EE]">{p.authorName}</span> published · {formatRelativeTime(p.createdAt)}
                </p>
                <p className="font-serif-display text-base font-medium mt-0.5">{p.title}</p>
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] line-clamp-2 mt-0.5">{p.summary || p.content}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
