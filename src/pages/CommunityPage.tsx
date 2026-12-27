import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Loader2, Shield, Users, UsersRound } from 'lucide-react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  getPublicProfile,
  listAccessibleStories,
  listBlockedUsers,
  listBookmarks,
  listDiscoverableProfiles,
  listFollowing,
  listFriendRequests,
  listFriendships,
  listGroups,
  listMyReports,
  listPublicJournals,
} from '../lib/community';
import { StoriesBar } from '../components/community/StoriesBar';
import { PublicJournalsTab } from '../components/community/PublicJournalsTab';
import { FriendsTab } from '../components/community/FriendsTab';
import { GroupsTab } from '../components/community/GroupsTab';
import { SafetyTab } from '../components/community/SafetyTab';
import type {
  BlockedUser,
  CommunityGroup,
  FollowRecord,
  FriendRequest,
  Friendship,
  JournalBookmark,
  ModerationReport,
  PublicJournalPost,
  PublicProfile,
  StoryItem,
} from '../types';

type CommunityTab = 'journals' | 'friends' | 'groups' | 'safety';

export function CommunityPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const uid = user?.uid;

  const [tab, setTab] = useState<CommunityTab>('journals');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [myProfile, setMyProfile] = useState<PublicProfile | null>(null);
  const [discoverable, setDiscoverable] = useState<PublicProfile[]>([]);
  const [posts, setPosts] = useState<PublicJournalPost[]>([]);
  const [postsCursor, setPostsCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [bookmarks, setBookmarks] = useState<JournalBookmark[]>([]);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [following, setFollowing] = useState<FollowRecord[]>([]);
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [activeStories, setActiveStories] = useState<StoryItem[]>([]);
  const [archivedStories, setArchivedStories] = useState<StoryItem[]>([]);
  const [highlights, setHighlights] = useState<StoryItem[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);

  const blockedIds = useMemo(() => new Set(blockedUsers.map((b) => b.blockedUid)), [blockedUsers]);

  const loadAll = useCallback(async () => {
    if (!uid) return;
    try {
      const [
        profRes,
        discRes,
        postRes,
        bmkRes,
        reqRes,
        frRes,
        folRes,
        grpRes,
        styRes,
        blkRes,
        repRes,
      ] = await Promise.all([
        getPublicProfile(uid).catch(() => null),
        listDiscoverableProfiles().catch(() => []),
        listPublicJournals(18).catch(() => ({ items: [], cursor: null, hasMore: false })),
        listBookmarks(uid).catch(() => []),
        listFriendRequests(uid).catch(() => ({ incoming: [], outgoing: [] })),
        listFriendships(uid).catch(() => []),
        listFollowing(uid).catch(() => []),
        listGroups(uid).catch(() => []),
        listAccessibleStories(uid).catch(() => ({ active: [], archived: [], highlights: [] })),
        listBlockedUsers(uid).catch(() => []),
        listMyReports(uid).catch(() => []),
      ]);
      setMyProfile(profRes);
      setDiscoverable(discRes);
      setPosts(postRes.items);
      setPostsCursor(postRes.cursor);
      setHasMorePosts(postRes.hasMore);
      setBookmarks(bmkRes);
      setIncoming(reqRes.incoming);
      setOutgoing(reqRes.outgoing);
      setFriendships(frRes);
      setFollowing(folRes);
      setGroups(grpRes);
      setActiveStories(styRes.active);
      setArchivedStories(styRes.archived);
      setHighlights(styRes.highlights);
      setBlockedUsers(blkRes);
      setReports(repRes);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load community.', 'error');
    } finally {
      setLoading(false);
    }
  }, [uid, showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleLoadMorePosts = async () => {
    if (!hasMorePosts || !postsCursor) return;
    setLoadingMore(true);
    try {
      const next = await listPublicJournals(18, postsCursor);
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...next.items.filter((i) => !seen.has(i.id))];
      });
      setPostsCursor(next.cursor);
      setHasMorePosts(next.hasMore);
    } catch {
      showToast('Could not load more journals.', 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  const tabs: Array<{ id: CommunityTab; label: string; icon: typeof BookOpen; badge?: number }> = [
    { id: 'journals', label: 'Public Journals', icon: BookOpen },
    { id: 'friends', label: 'Friends', icon: Users, badge: incoming.length || undefined },
    { id: 'groups', label: 'Groups', icon: UsersRound },
    { id: 'safety', label: 'Highlights & Safety', icon: Shield },
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-serif-display text-3xl font-normal">Community</h1>
        <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mt-1">
          A calm, opt-in space to share selected reflections, connect with friends, and join thoughtful circles. Your private journals stay private.
        </p>
      </header>

      <StoriesBar
        stories={activeStories}
        friendships={friendships}
        blockedIds={blockedIds}
        onChanged={loadAll}
      />

      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#F2F0EB] dark:bg-[#1F2421] overflow-x-auto">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                active ? 'bg-white dark:bg-[#161917] shadow-sm text-[#1C1917] dark:text-[#F3F2EE]' : 'text-[#6E6A63] dark:text-[#9EA39C]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {t.badge ? (
                <span className="ml-1 px-1.5 py-0.5 rounded-full bg-[#2F5D50] text-white text-[10px]">
                  {t.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center text-sm text-[#6E6A63]">
          <Loader2 className="w-4 h-4 animate-spin mr-2" />
          Loading community...
        </div>
      ) : (
        <>
          {tab === 'journals' && (
            <PublicJournalsTab
              posts={posts}
              groups={groups}
              bookmarks={bookmarks}
              blockedIds={blockedIds}
              interests={myProfile?.interests || []}
              hasMore={hasMorePosts}
              loadingMore={loadingMore}
              onLoadMore={handleLoadMorePosts}
              onRefresh={loadAll}
            />
          )}
          {tab === 'friends' && (
            <FriendsTab
              myProfile={myProfile}
              discoverable={discoverable}
              incoming={incoming}
              outgoing={outgoing}
              friendships={friendships}
              following={following}
              publicJournals={posts}
              blockedIds={blockedIds}
              onRefresh={loadAll}
            />
          )}
          {tab === 'groups' && (
            <GroupsTab
              groups={groups}
              friendships={friendships}
              onRefresh={loadAll}
            />
          )}
          {tab === 'safety' && (
            <SafetyTab
              archivedStories={archivedStories}
              highlights={highlights}
              blockedUsers={blockedUsers}
              reports={reports}
              publicJournals={posts}
              onRefresh={loadAll}
            />
          )}
        </>
      )}
    </div>
  );
}
