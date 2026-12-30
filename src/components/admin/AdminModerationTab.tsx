import { useMemo, useState } from 'react';
import { BookOpen, Eye, Loader2, MessageSquare, Search, Trash2, Users } from 'lucide-react';
import {
  adminDeleteGroup,
  adminDeleteJournalComment,
  adminDeletePublicJournal,
  adminDeletePublicStory,
  formatAdminDate,
  listAdminJournalComments,
} from '../../lib/admin';
import type {
  CommunityGroup,
  PublicComment,
  PublicJournalPost,
  StoryItem,
} from '../../types';
import { AdminCard, ConfirmActionModal, EmptyState, StatusBadge } from './AdminShared';
import { useToast } from '../../contexts/ToastContext';

interface AdminModerationTabProps {
  publicJournals: PublicJournalPost[];
  publicStories: StoryItem[];
  groups: CommunityGroup[];
  adminUid: string;
  adminEmail?: string;
  onRefresh: () => Promise<void>;
}

type ModSubTab = 'journals' | 'stories' | 'groups';

export function AdminModerationTab({
  publicJournals,
  publicStories,
  groups,
  adminUid,
  adminEmail,
  onRefresh,
}: AdminModerationTabProps) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<ModSubTab>('journals');
  const [search, setSearch] = useState('');

  // Comment inspector drawer for a public journal
  const [selectedJournal, setSelectedJournal] = useState<PublicJournalPost | null>(null);
  const [comments, setComments] = useState<PublicComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);

  // Confirm delete state
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'journal' | 'comment' | 'story' | 'group';
    id: string;
    parentId?: string;
    label: string;
    extra?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const q = search.trim().toLowerCase();

  const filteredJournals = useMemo(
    () =>
      publicJournals.filter(
        (j) =>
          !q ||
          j.title.toLowerCase().includes(q) ||
          j.authorName.toLowerCase().includes(q) ||
          j.content.toLowerCase().includes(q) ||
          j.category.toLowerCase().includes(q)
      ),
    [publicJournals, q]
  );

  const filteredStories = useMemo(
    () =>
      publicStories.filter(
        (s) =>
          !q ||
          s.authorName.toLowerCase().includes(q) ||
          (s.caption || '').toLowerCase().includes(q) ||
          (s.textContent || '').toLowerCase().includes(q)
      ),
    [publicStories, q]
  );

  const filteredGroups = useMemo(
    () =>
      groups.filter(
        (g) =>
          !q ||
          g.name.toLowerCase().includes(q) ||
          g.description.toLowerCase().includes(q) ||
          g.category.toLowerCase().includes(q)
      ),
    [groups, q]
  );

  const openComments = async (journal: PublicJournalPost) => {
    setSelectedJournal(journal);
    setLoadingComments(true);
    try {
      const list = await listAdminJournalComments(journal.id);
      setComments(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load comments.', 'error');
      setComments([]);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleConfirmDelete = async (reason: string) => {
    if (!pendingDelete) return;
    setBusy(true);
    try {
      if (pendingDelete.kind === 'journal') {
        await adminDeletePublicJournal({
          postId: pendingDelete.id,
          title: pendingDelete.label,
          reason,
          adminUid,
          adminEmail,
        });
        if (selectedJournal?.id === pendingDelete.id) {
          setSelectedJournal(null);
          setComments([]);
        }
      } else if (pendingDelete.kind === 'comment' && pendingDelete.parentId) {
        await adminDeleteJournalComment({
          postId: pendingDelete.parentId,
          commentId: pendingDelete.id,
          reason,
          adminUid,
          adminEmail,
        });
        setComments((prev) => prev.filter((c) => c.id !== pendingDelete.id));
      } else if (pendingDelete.kind === 'story') {
        await adminDeletePublicStory({
          storyId: pendingDelete.id,
          authorName: pendingDelete.extra || 'member',
          reason,
          adminUid,
          adminEmail,
        });
      } else if (pendingDelete.kind === 'group') {
        await adminDeleteGroup({
          groupId: pendingDelete.id,
          name: pendingDelete.label,
          reason,
          adminUid,
          adminEmail,
        });
      }
      showToast('Public content removed and logged.', 'success');
      setPendingDelete(null);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Removal failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-[#F2ECF8] dark:bg-[#231D2D] p-1 rounded-xl">
          {(
            [
              { id: 'journals', label: `Public Journals (${publicJournals.length})`, icon: BookOpen },
              { id: 'stories', label: `Public Stories (${publicStories.length})`, icon: Eye },
              { id: 'groups', label: `Groups (${groups.length})`, icon: Users },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#FFFFFF] dark:bg-[#352C46] text-[#241A36] dark:text-[#F4EFFB] shadow-xs'
                    : 'text-[#6E6182] dark:text-[#A99CBE] hover:text-[#241A36] dark:hover:text-[#F4EFFB]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7D7091]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter public content..."
            className="pl-8 pr-3 py-1.5 rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FFFFFF] dark:bg-[#1C1824] text-xs focus:outline-none focus:border-[#6B4E9B] w-56"
          />
        </div>
      </div>

      {subTab === 'journals' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <AdminCard
            title="Published Community Journals"
            subtitle="Private journals are strictly separated and never visible here."
            className={selectedJournal ? 'xl:col-span-2' : 'xl:col-span-3'}
          >
            {filteredJournals.length === 0 ? (
              <EmptyState
                title="No public journals found"
                description="Published community journal entries will appear here for moderation."
              />
            ) : (
              <div className="space-y-3">
                {filteredJournals.map((j) => (
                  <div
                    key={j.id}
                    className="rounded-xl border border-[#EAE3F2] dark:border-[#322C3E] p-4 bg-[#FAF7FD] dark:bg-[#16121D] flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-semibold text-[#241A36] dark:text-[#F4EFFB]">
                          {j.title}
                        </h4>
                        <StatusBadge label={j.category} tone="lavender" />
                      </div>
                      <p className="text-[11px] text-[#7D7091] dark:text-[#9689AC] mt-1">
                        by <strong>{j.authorName}</strong> · {formatAdminDate(j.createdAt)} ·{' '}
                        {j.commentCount} comments · {j.likeCount} likes
                      </p>
                      <p className="text-xs text-[#544769] dark:text-[#CFC5E0] mt-2 line-clamp-3 leading-relaxed">
                        {j.summary || j.content}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openComments(j)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FFFFFF] dark:bg-[#231D2D] text-xs font-medium hover:bg-[#F3EEF9] dark:hover:bg-[#2E263B]"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Comments
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({ kind: 'journal', id: j.id, label: j.title })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#F7C2CC] dark:border-[#632638] bg-[#FDECEF] dark:bg-[#3A1923] text-[#961935] dark:text-[#FDA4AF] text-xs font-medium hover:opacity-90"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>

          {selectedJournal && (
            <AdminCard
              title="Comment Moderation"
              subtitle={`Comments on "${selectedJournal.title}"`}
              action={
                <button
                  type="button"
                  onClick={() => {
                    setSelectedJournal(null);
                    setComments([]);
                  }}
                  className="text-xs text-[#6B4E9B] dark:text-[#C4B0EE] hover:underline"
                >
                  Close
                </button>
              }
            >
              {loadingComments ? (
                <div className="py-8 flex items-center justify-center text-xs text-[#6E6182]">
                  <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading comments...
                </div>
              ) : comments.length === 0 ? (
                <EmptyState
                  title="No comments"
                  description="This public journal currently has no comments."
                />
              ) : (
                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-[#EAE3F2] dark:border-[#322C3E] p-3 bg-[#FAF7FD] dark:bg-[#16121D]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[11px] font-medium text-[#241A36] dark:text-[#F4EFFB]">
                          {c.authorName}{' '}
                          <span className="font-normal text-[#7D7091]">
                            · {formatAdminDate(c.createdAt)}
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              kind: 'comment',
                              id: c.id,
                              parentId: selectedJournal.id,
                              label: `comment by ${c.authorName}`,
                            })
                          }
                          aria-label="Remove comment"
                          className="p-1 rounded text-[#A21D3C] dark:text-[#FDA4AF] hover:bg-[#FDECEF] dark:hover:bg-[#3A1923]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-[#544769] dark:text-[#CFC5E0] mt-1">{c.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </AdminCard>
          )}
        </div>
      )}

      {subTab === 'stories' && (
        <AdminCard
          title="Public Stories"
          subtitle="Only audience='public' stories are queried. Friends-only and private stories remain inaccessible."
        >
          {filteredStories.length === 0 ? (
            <EmptyState
              title="No public stories"
              description="When members publish public stories, they appear here for safety review."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredStories.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-[#EAE3F2] dark:border-[#322C3E] p-4 bg-[#FAF7FD] dark:bg-[#16121D] flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge label={s.kind} tone="lavender" />
                      <span className="text-[11px] text-[#7D7091]">
                        {formatAdminDate(s.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#241A36] dark:text-[#F4EFFB] mt-2">
                      {s.authorName}
                    </p>
                    <p className="text-xs text-[#544769] dark:text-[#CFC5E0] mt-1 line-clamp-3">
                      {s.caption || s.textContent || 'Media story'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        kind: 'story',
                        id: s.id,
                        label: `story by ${s.authorName}`,
                        extra: s.authorName,
                      })
                    }
                    className="self-end inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#F7C2CC] dark:border-[#632638] bg-[#FDECEF] dark:bg-[#3A1923] text-[#961935] dark:text-[#FDA4AF] text-xs font-medium hover:opacity-90"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      )}

      {subTab === 'groups' && (
        <AdminCard
          title="Community Groups"
          subtitle="Manage public and flagged community circles."
        >
          {filteredGroups.length === 0 ? (
            <EmptyState
              title="No groups found"
              description="Created community groups will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EAE3F2] dark:border-[#322C3E] text-[#6E6182] dark:text-[#A99CBE]">
                    <th className="pb-2.5 font-medium pr-4">Group</th>
                    <th className="pb-2.5 font-medium pr-4">Category</th>
                    <th className="pb-2.5 font-medium pr-4">Visibility</th>
                    <th className="pb-2.5 font-medium pr-4">Members / Posts</th>
                    <th className="pb-2.5 font-medium pr-4">Created</th>
                    <th className="pb-2.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EBF6] dark:divide-[#2A2435]">
                  {filteredGroups.map((g) => (
                    <tr key={g.id} className="hover:bg-[#FAF7FD] dark:hover:bg-[#231E2D]/60">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#241A36] dark:text-[#F4EFFB]">{g.name}</p>
                        <p className="text-[11px] text-[#7D7091] dark:text-[#9689AC] truncate max-w-[260px]">
                          {g.description}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge label={g.category} tone="lavender" />
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge
                          label={g.visibility}
                          tone={g.visibility === 'public' ? 'emerald' : 'slate'}
                        />
                      </td>
                      <td className="py-3 pr-4 tabular-nums text-[#5E5270] dark:text-[#B4A7C9]">
                        {g.memberCount} / {g.postCount}
                      </td>
                      <td className="py-3 pr-4 text-[#5E5270] dark:text-[#B4A7C9] whitespace-nowrap">
                        {formatAdminDate(g.createdAt)}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({ kind: 'group', id: g.id, label: g.name })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#F7C2CC] dark:border-[#632638] bg-[#FDECEF] dark:bg-[#3A1923] text-[#961935] dark:text-[#FDA4AF] font-medium hover:opacity-90"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      )}

      <ConfirmActionModal
        open={Boolean(pendingDelete)}
        title={`Remove ${pendingDelete?.kind || 'content'}?`}
        description={`This permanently removes "${pendingDelete?.label || ''}" from the public community and records an immutable audit log entry.`}
        confirmLabel="Confirm Removal"
        danger
        requireReason
        busy={busy}
        onCancel={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
