import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { db } from './firebase';
import { clampList, clampStr, safeId } from './validation';
import type {
  BlockedUser,
  CommunityGroup,
  FollowRecord,
  FriendRequest,
  Friendship,
  GroupMember,
  GroupPost,
  JournalBookmark,
  ModerationReport,
  PublicComment,
  PublicJournalPost,
  PublicProfile,
  StoryAudience,
  StoryItem,
  StoryReply,
} from '../types';

function toMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'string') return Date.parse(val) || 0;
  if (typeof val === 'object') {
    if ('toMillis' in val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
      return (val as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in val && typeof (val as { seconds?: unknown }).seconds === 'number') {
      return (val as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

export function formatRelativeTime(val: unknown): string {
  const ms = toMs(val);
  if (!ms) return 'Just now';
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function pairKey(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

// ================================================================
// 1. PUBLIC PROFILES (opt-in, NEVER stores email)
// ================================================================
export async function getPublicProfile(uid: string): Promise<PublicProfile | null> {
  const snap = await getDoc(doc(db, 'publicProfiles', uid));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as Omit<PublicProfile, 'id'>) };
}

export async function upsertPublicProfile(
  uid: string,
  data: {
    displayName: string;
    photoURL?: string;
    bio?: string;
    interests?: string[];
    isDiscoverable: boolean;
    allowFriendRequests: boolean;
    showActivityToFriends: boolean;
  }
): Promise<PublicProfile> {
  const ref = doc(db, 'publicProfiles', uid);
  const existing = await getDoc(ref);
  const payload = {
    displayName: clampStr(data.displayName, 120) || 'Solis Member',
    photoURL: clampStr(data.photoURL, 1000),
    bio: clampStr(data.bio, 500),
    interests: clampList(data.interests, 15, 40),
    isDiscoverable: Boolean(data.isDiscoverable),
    allowFriendRequests: Boolean(data.allowFriendRequests),
    showActivityToFriends: Boolean(data.showActivityToFriends),
    updatedAt: serverTimestamp(),
  };

  if (existing.exists()) {
    await updateDoc(ref, payload);
  } else {
    await setDoc(ref, {
      ownerId: uid,
      ...payload,
      createdAt: serverTimestamp(),
    });
  }
  const fresh = await getDoc(ref);
  return { id: fresh.id, ...(fresh.data() as Omit<PublicProfile, 'id'>) };
}

export async function listDiscoverableProfiles(maxItems = 40): Promise<PublicProfile[]> {
  const q = query(
    collection(db, 'publicProfiles'),
    where('isDiscoverable', '==', true),
    limit(maxItems)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PublicProfile, 'id'>) }));
}

// ================================================================
// 2. PUBLIC JOURNALS (strictly separate copy from private journals)
// ================================================================
export interface PaginatedResult<T> {
  items: T[];
  cursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

export async function listPublicJournals(
  pageSize = 18,
  cursor?: QueryDocumentSnapshot<DocumentData> | null
): Promise<PaginatedResult<PublicJournalPost>> {
  const q = cursor
    ? query(collection(db, 'publicJournals'), startAfter(cursor), limit(pageSize))
    : query(collection(db, 'publicJournals'), limit(pageSize));
  const snap = await getDocs(q);
  const items = snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<PublicJournalPost, 'id'>) }))
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
  return {
    items,
    cursor: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === pageSize,
  };
}

export async function publishPublicJournal(params: {
  authorId: string;
  authorName: string;
  authorPhotoURL?: string;
  title: string;
  content: string;
  summary?: string;
  category: string;
  tags?: string[];
  mood?: string;
  mediaUrls?: string[];
}): Promise<string> {
  const id = safeId('pub');
  await setDoc(doc(db, 'publicJournals', id), {
    authorId: params.authorId,
    authorName: clampStr(params.authorName, 120) || 'Solis Member',
    authorPhotoURL: clampStr(params.authorPhotoURL, 1000),
    title: clampStr(params.title, 180) || 'Shared Reflection',
    content: clampStr(params.content, 50000),
    summary: clampStr(params.summary || params.content.slice(0, 220), 800),
    category: clampStr(params.category, 60) || 'Reflection',
    tags: clampList(params.tags, 12, 40),
    mood: clampStr(params.mood, 30),
    mediaUrls: clampList((params.mediaUrls || []).filter((u) => u.startsWith('https://')), 10, 2000),
    likeCount: 0,
    commentCount: 0,
    bookmarkCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function deletePublicJournal(postId: string): Promise<void> {
  await deleteDoc(doc(db, 'publicJournals', postId));
}

export async function hasUserLikedJournal(postId: string, uid: string): Promise<boolean> {
  const snap = await getDoc(doc(db, 'publicJournals', postId, 'likes', uid));
  return snap.exists();
}

export async function toggleLikePublicJournal(postId: string, uid: string, currentlyLiked: boolean): Promise<boolean> {
  const likeRef = doc(db, 'publicJournals', postId, 'likes', uid);
  const postRef = doc(db, 'publicJournals', postId);
  if (currentlyLiked) {
    await deleteDoc(likeRef);
    await updateDoc(postRef, { likeCount: increment(-1), updatedAt: serverTimestamp() });
    return false;
  } else {
    await setDoc(likeRef, { userId: uid, createdAt: serverTimestamp() });
    await updateDoc(postRef, { likeCount: increment(1), updatedAt: serverTimestamp() });
    return true;
  }
}

export async function listPublicJournalComments(postId: string, maxItems = 60): Promise<PublicComment[]> {
  const snap = await getDocs(query(collection(db, 'publicJournals', postId, 'comments'), limit(maxItems)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<PublicComment, 'id'>) }))
    .sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
}

export async function addPublicJournalComment(params: {
  postId: string;
  authorId: string;
  authorName: string;
  authorPhotoURL?: string;
  content: string;
}): Promise<string> {
  const id = safeId('cmt');
  await setDoc(doc(db, 'publicJournals', params.postId, 'comments', id), {
    authorId: params.authorId,
    authorName: clampStr(params.authorName, 120) || 'Solis Member',
    authorPhotoURL: clampStr(params.authorPhotoURL, 1000),
    content: clampStr(params.content, 2000),
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'publicJournals', params.postId), {
    commentCount: increment(1),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function deletePublicJournalComment(postId: string, commentId: string): Promise<void> {
  await deleteDoc(doc(db, 'publicJournals', postId, 'comments', commentId));
  await updateDoc(doc(db, 'publicJournals', postId), {
    commentCount: increment(-1),
    updatedAt: serverTimestamp(),
  }).catch(() => {});
}

// Private Bookmarks under users/{uid}/bookmarks
export async function listBookmarks(uid: string): Promise<JournalBookmark[]> {
  const q = query(collection(db, 'users', uid, 'bookmarks'), where('ownerId', '==', uid), limit(100));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<JournalBookmark, 'id'>) }))
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}

export async function toggleBookmarkJournal(
  uid: string,
  post: PublicJournalPost,
  currentlyBookmarked: boolean
): Promise<boolean> {
  const ref = doc(db, 'users', uid, 'bookmarks', post.id);
  const postRef = doc(db, 'publicJournals', post.id);
  if (currentlyBookmarked) {
    await deleteDoc(ref);
    await updateDoc(postRef, { bookmarkCount: increment(-1), updatedAt: serverTimestamp() }).catch(() => {});
    return false;
  } else {
    await setDoc(ref, {
      ownerId: uid,
      postId: post.id,
      title: clampStr(post.title, 180) || 'Shared Journal',
      authorName: clampStr(post.authorName, 120) || 'Solis Member',
      category: clampStr(post.category, 60) || 'Reflection',
      createdAt: serverTimestamp(),
    });
    await updateDoc(postRef, { bookmarkCount: increment(1), updatedAt: serverTimestamp() }).catch(() => {});
    return true;
  }
}

// ================================================================
// 3. FRIENDS, REQUESTS & FOLLOWS
// ================================================================
export async function listFriendRequests(uid: string): Promise<{
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
}> {
  const [inSnap, outSnap] = await Promise.all([
    getDocs(query(collection(db, 'friendRequests'), where('toUid', '==', uid), limit(50))),
    getDocs(query(collection(db, 'friendRequests'), where('fromUid', '==', uid), limit(50))),
  ]);
  const incoming = inSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequest, 'id'>) }))
    .filter((r) => r.status === 'pending');
  const outgoing = outSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequest, 'id'>) }))
    .filter((r) => r.status === 'pending');
  return { incoming, outgoing };
}

export async function sendFriendRequest(params: {
  fromUid: string;
  fromName: string;
  fromPhotoURL?: string;
  toUid: string;
  toName: string;
  toPhotoURL?: string;
}): Promise<string> {
  const id = `fr_${pairKey(params.fromUid, params.toUid)}`;
  await setDoc(doc(db, 'friendRequests', id), {
    fromUid: params.fromUid,
    fromName: clampStr(params.fromName, 120),
    fromPhotoURL: clampStr(params.fromPhotoURL, 1000),
    toUid: params.toUid,
    toName: clampStr(params.toName, 120),
    toPhotoURL: clampStr(params.toPhotoURL, 1000),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function respondFriendRequest(
  req: FriendRequest,
  accept: boolean
): Promise<void> {
  const reqRef = doc(db, 'friendRequests', req.id);
  await updateDoc(reqRef, {
    status: accept ? 'accepted' : 'declined',
    updatedAt: serverTimestamp(),
  });
  if (accept) {
    const pid = pairKey(req.fromUid, req.toUid);
    await setDoc(doc(db, 'friendships', pid), {
      members: [req.fromUid, req.toUid].sort(),
      memberNames: {
        [req.fromUid]: req.fromName || 'Friend',
        [req.toUid]: req.toName || 'Friend',
      },
      memberPhotos: {
        [req.fromUid]: req.fromPhotoURL || '',
        [req.toUid]: req.toPhotoURL || '',
      },
      createdAt: serverTimestamp(),
    });
  }
}

export async function cancelFriendRequest(reqId: string): Promise<void> {
  await deleteDoc(doc(db, 'friendRequests', reqId));
}

export async function listFriendships(uid: string): Promise<Friendship[]> {
  const q = query(collection(db, 'friendships'), where('members', 'array-contains', uid), limit(100));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Friendship, 'id'>) }));
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  await deleteDoc(doc(db, 'friendships', friendshipId));
}

export async function listFollowing(uid: string): Promise<FollowRecord[]> {
  const q = query(collection(db, 'follows'), where('followerId', '==', uid), limit(120));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FollowRecord, 'id'>) }));
}

export async function toggleFollowUser(
  followerId: string,
  targetId: string,
  currentlyFollowing: boolean
): Promise<boolean> {
  const id = `fol_${followerId}_${targetId}`;
  const ref = doc(db, 'follows', id);
  if (currentlyFollowing) {
    await deleteDoc(ref);
    return false;
  } else {
    await setDoc(ref, {
      followerId,
      targetId,
      createdAt: serverTimestamp(),
    });
    return true;
  }
}

// ================================================================
// 4. COMMUNITY GROUPS
// ================================================================
export async function listGroups(uid: string, maxItems = 40): Promise<CommunityGroup[]> {
  const [pubSnap, myCreatedSnap] = await Promise.all([
    getDocs(query(collection(db, 'communityGroups'), where('visibility', '==', 'public'), limit(maxItems))),
    getDocs(query(collection(db, 'communityGroups'), where('creatorId', '==', uid), limit(maxItems))),
  ]);
  const map = new Map<string, CommunityGroup>();
  for (const d of [...pubSnap.docs, ...myCreatedSnap.docs]) {
    map.set(d.id, { id: d.id, ...(d.data() as Omit<CommunityGroup, 'id'>) });
  }
  return Array.from(map.values()).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}

export async function createGroup(params: {
  creatorId: string;
  creatorName: string;
  creatorPhotoURL?: string;
  name: string;
  description: string;
  category: string;
  visibility: 'public' | 'private';
}): Promise<string> {
  const id = safeId('grp');
  const batch = writeBatch(db);
  batch.set(doc(db, 'communityGroups', id), {
    name: clampStr(params.name, 100) || 'New Circle',
    description: clampStr(params.description, 800),
    category: clampStr(params.category, 60) || 'Mindfulness',
    visibility: params.visibility,
    creatorId: params.creatorId,
    adminIds: [params.creatorId],
    moderatorIds: [],
    memberCount: 1,
    postCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'communityGroups', id, 'members', params.creatorId), {
    userId: params.creatorId,
    displayName: clampStr(params.creatorName, 120) || 'Creator',
    photoURL: clampStr(params.creatorPhotoURL, 1000),
    role: 'admin',
    status: 'active',
    joinedAt: serverTimestamp(),
  });
  await batch.commit();
  return id;
}

export async function deleteGroup(groupId: string): Promise<void> {
  await deleteDoc(doc(db, 'communityGroups', groupId));
}

export async function listGroupMembers(groupId: string): Promise<GroupMember[]> {
  const snap = await getDocs(query(collection(db, 'communityGroups', groupId, 'members'), limit(100)));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GroupMember, 'id'>) }));
}

export async function joinGroup(
  groupId: string,
  user: { uid: string; displayName: string; photoURL?: string }
): Promise<void> {
  await setDoc(doc(db, 'communityGroups', groupId, 'members', user.uid), {
    userId: user.uid,
    displayName: clampStr(user.displayName, 120) || 'Member',
    photoURL: clampStr(user.photoURL, 1000),
    role: 'member',
    status: 'active',
    joinedAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'communityGroups', groupId), {
    memberCount: increment(1),
    updatedAt: serverTimestamp(),
  });
}

export async function leaveGroup(groupId: string, uid: string): Promise<void> {
  await deleteDoc(doc(db, 'communityGroups', groupId, 'members', uid));
  await updateDoc(doc(db, 'communityGroups', groupId), {
    memberCount: increment(-1),
    updatedAt: serverTimestamp(),
  }).catch(() => {});
}

export async function inviteMemberToGroup(
  groupId: string,
  target: { uid: string; displayName: string; photoURL?: string }
): Promise<void> {
  await setDoc(doc(db, 'communityGroups', groupId, 'members', target.uid), {
    userId: target.uid,
    displayName: clampStr(target.displayName, 120) || 'Member',
    photoURL: clampStr(target.photoURL, 1000),
    role: 'member',
    status: 'invited',
    joinedAt: serverTimestamp(),
  });
}

export async function updateGroupMemberRole(
  group: CommunityGroup,
  memberUid: string,
  nextRole: 'admin' | 'moderator' | 'member'
): Promise<void> {
  await updateDoc(doc(db, 'communityGroups', group.id, 'members', memberUid), {
    role: nextRole,
  });
  const adminIds = new Set(group.adminIds || []);
  const moderatorIds = new Set(group.moderatorIds || []);
  adminIds.delete(memberUid);
  moderatorIds.delete(memberUid);
  if (nextRole === 'admin') adminIds.add(memberUid);
  if (nextRole === 'moderator') moderatorIds.add(memberUid);
  await updateDoc(doc(db, 'communityGroups', group.id), {
    adminIds: Array.from(adminIds),
    moderatorIds: Array.from(moderatorIds),
    updatedAt: serverTimestamp(),
  });
}

export async function removeGroupMember(groupId: string, memberUid: string): Promise<void> {
  await deleteDoc(doc(db, 'communityGroups', groupId, 'members', memberUid));
  await updateDoc(doc(db, 'communityGroups', groupId), {
    memberCount: increment(-1),
    updatedAt: serverTimestamp(),
  }).catch(() => {});
}

export async function listGroupPosts(groupId: string, maxItems = 50): Promise<GroupPost[]> {
  const snap = await getDocs(query(collection(db, 'communityGroups', groupId, 'posts'), limit(maxItems)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<GroupPost, 'id'>) }))
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return toMs(b.createdAt) - toMs(a.createdAt);
    });
}

export async function createGroupPost(params: {
  groupId: string;
  authorId: string;
  authorName: string;
  authorPhotoURL?: string;
  content: string;
}): Promise<string> {
  const id = safeId('gpost');
  await setDoc(doc(db, 'communityGroups', params.groupId, 'posts', id), {
    groupId: params.groupId,
    authorId: params.authorId,
    authorName: clampStr(params.authorName, 120) || 'Member',
    authorPhotoURL: clampStr(params.authorPhotoURL, 1000),
    content: clampStr(params.content, 6000),
    pinned: false,
    reactionCount: 0,
    commentCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'communityGroups', params.groupId), {
    postCount: increment(1),
    updatedAt: serverTimestamp(),
  }).catch(() => {});
  return id;
}

export async function togglePinGroupPost(groupId: string, postId: string, pinned: boolean): Promise<void> {
  await updateDoc(doc(db, 'communityGroups', groupId, 'posts', postId), {
    pinned,
    updatedAt: serverTimestamp(),
  });
}

export async function reactGroupPost(groupId: string, postId: string): Promise<void> {
  await updateDoc(doc(db, 'communityGroups', groupId, 'posts', postId), {
    reactionCount: increment(1),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteGroupPost(groupId: string, postId: string): Promise<void> {
  await deleteDoc(doc(db, 'communityGroups', groupId, 'posts', postId));
  await updateDoc(doc(db, 'communityGroups', groupId), {
    postCount: increment(-1),
    updatedAt: serverTimestamp(),
  }).catch(() => {});
}

export async function listGroupPostComments(groupId: string, postId: string): Promise<PublicComment[]> {
  const snap = await getDocs(
    query(collection(db, 'communityGroups', groupId, 'posts', postId, 'comments'), limit(50))
  );
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<PublicComment, 'id'>) }))
    .sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
}

export async function addGroupPostComment(params: {
  groupId: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorPhotoURL?: string;
  content: string;
}): Promise<string> {
  const id = safeId('gcmt');
  await setDoc(doc(db, 'communityGroups', params.groupId, 'posts', params.postId, 'comments', id), {
    authorId: params.authorId,
    authorName: clampStr(params.authorName, 120) || 'Member',
    authorPhotoURL: clampStr(params.authorPhotoURL, 1000),
    content: clampStr(params.content, 2000),
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'communityGroups', params.groupId, 'posts', params.postId), {
    commentCount: increment(1),
    updatedAt: serverTimestamp(),
  }).catch(() => {});
  return id;
}

// ================================================================
// 5. STORIES (24h default expiry, audience-scoped, archive & highlights)
// ================================================================
export async function listAccessibleStories(uid: string): Promise<{
  active: StoryItem[];
  archived: StoryItem[];
  highlights: StoryItem[];
}> {
  const [mineSnap, pubSnap, sharedSnap] = await Promise.all([
    getDocs(query(collection(db, 'stories'), where('authorId', '==', uid), limit(60))),
    getDocs(query(collection(db, 'stories'), where('audience', '==', 'public'), limit(60))),
    getDocs(query(collection(db, 'stories'), where('allowedUserIds', 'array-contains', uid), limit(60))).catch(() => null),
  ]);

  const map = new Map<string, StoryItem>();
  for (const d of mineSnap.docs) map.set(d.id, { id: d.id, ...(d.data() as Omit<StoryItem, 'id'>) });
  for (const d of pubSnap.docs) map.set(d.id, { id: d.id, ...(d.data() as Omit<StoryItem, 'id'>) });
  if (sharedSnap) {
    for (const d of sharedSnap.docs) map.set(d.id, { id: d.id, ...(d.data() as Omit<StoryItem, 'id'>) });
  }

  const now = Date.now();
  const all = Array.from(map.values()).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));

  const active = all.filter((s) => !s.archived && s.expiresAtMs > now);
  const archived = all.filter((s) => s.authorId === uid && (s.archived || s.expiresAtMs <= now));
  const highlights = all.filter((s) => s.authorId === uid && s.isHighlight);

  return { active, archived, highlights };
}

export async function createStory(params: {
  authorId: string;
  authorName: string;
  authorPhotoURL?: string;
  kind: 'photo' | 'video' | 'text' | 'journal';
  mediaUrl?: string;
  textContent?: string;
  backgroundColor?: string;
  caption?: string;
  sticker?: string;
  audience: StoryAudience;
  allowedUserIds?: string[];
  expiryHours?: number;
}): Promise<string> {
  const id = safeId('sty');
  const hours = params.expiryHours && params.expiryHours > 0 ? params.expiryHours : 24;
  await setDoc(doc(db, 'stories', id), {
    authorId: params.authorId,
    authorName: clampStr(params.authorName, 120) || 'Solis Member',
    authorPhotoURL: clampStr(params.authorPhotoURL, 1000),
    kind: params.kind,
    mediaUrl: clampStr(params.mediaUrl, 2000),
    textContent: clampStr(params.textContent, 1200),
    backgroundColor: clampStr(params.backgroundColor, 32) || '#2F5D50',
    caption: clampStr(params.caption, 400),
    sticker: clampStr(params.sticker, 16),
    audience: params.audience,
    allowedUserIds: Array.from(new Set(params.allowedUserIds || [])).slice(0, 200),
    archived: false,
    isHighlight: false,
    highlightTitle: '',
    reactionCount: 0,
    expiresAtMs: Date.now() + hours * 3600 * 1000,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function updateStoryFlags(
  storyId: string,
  updates: Partial<Pick<StoryItem, 'archived' | 'isHighlight' | 'highlightTitle'>>
): Promise<void> {
  await updateDoc(doc(db, 'stories', storyId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteStory(storyId: string): Promise<void> {
  await deleteDoc(doc(db, 'stories', storyId));
}

export async function reactToStory(storyId: string, uid: string, emoji: string): Promise<void> {
  const reactRef = doc(db, 'stories', storyId, 'reactions', uid);
  const existing = await getDoc(reactRef);
  await setDoc(reactRef, { userId: uid, emoji, updatedAt: serverTimestamp() });
  if (!existing.exists()) {
    await updateDoc(doc(db, 'stories', storyId), {
      reactionCount: increment(1),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }
}

export async function listStoryReplies(storyId: string): Promise<StoryReply[]> {
  const snap = await getDocs(query(collection(db, 'stories', storyId, 'replies'), limit(50)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<StoryReply, 'id'>) }))
    .sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
}

export async function sendStoryReply(params: {
  storyId: string;
  senderId: string;
  senderName: string;
  content: string;
}): Promise<string> {
  const id = safeId('srep');
  await setDoc(doc(db, 'stories', params.storyId, 'replies', id), {
    senderId: params.senderId,
    senderName: clampStr(params.senderName, 120) || 'Friend',
    content: clampStr(params.content, 1000),
    createdAt: serverTimestamp(),
  });
  return id;
}

// ================================================================
// 6. SAFETY: BLOCKS & REPORTS
// ================================================================
export async function listBlockedUsers(uid: string): Promise<BlockedUser[]> {
  const q = query(collection(db, 'users', uid, 'blocks'), where('ownerId', '==', uid), limit(100));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BlockedUser, 'id'>) }));
}

export async function blockUser(uid: string, blockedUid: string, blockedName: string): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'blocks', blockedUid), {
    ownerId: uid,
    blockedUid,
    blockedName: clampStr(blockedName, 120) || 'User',
    createdAt: serverTimestamp(),
  });
}

export async function unblockUser(uid: string, blockedUid: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'blocks', blockedUid));
}

export async function submitModerationReport(params: {
  reporterId: string;
  targetType: ModerationReport['targetType'];
  targetId: string;
  reason: string;
  details?: string;
}): Promise<string> {
  const id = safeId('rep');
  await setDoc(doc(db, 'reports', id), {
    reporterId: params.reporterId,
    targetType: params.targetType,
    targetId: clampStr(params.targetId, 128),
    reason: clampStr(params.reason, 120),
    details: clampStr(params.details, 800),
    status: 'open',
    createdAt: serverTimestamp(),
  });
  return id;
}

export async function listMyReports(uid: string): Promise<ModerationReport[]> {
  const q = query(collection(db, 'reports'), where('reporterId', '==', uid), limit(50));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<ModerationReport, 'id'>) }))
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}
