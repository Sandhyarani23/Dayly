import { useState } from 'react';
import { Archive, Loader2, Shield, Sparkles, Star, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { generateCommunityHighlights } from '../../lib/api';
import {
  deleteStory,
  formatRelativeTime,
  unblockUser,
  updateStoryFlags,
} from '../../lib/community';
import type { BlockedUser, ModerationReport, PublicJournalPost, StoryItem } from '../../types';

interface SafetyTabProps {
  archivedStories: StoryItem[];
  highlights: StoryItem[];
  blockedUsers: BlockedUser[];
  reports: ModerationReport[];
  publicJournals: PublicJournalPost[];
  onRefresh: () => Promise<void>;
}

export function SafetyTab({
  archivedStories,
  highlights,
  blockedUsers,
  reports,
  publicJournals,
  onRefresh,
}: SafetyTabProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [weeklyDigest, setWeeklyDigest] = useState<{
    headline: string;
    overview: string;
    featuredThemes: string[];
    highlights: string[];
  } | null>(null);
  const [loadingDigest, setLoadingDigest] = useState(false);

  const handleGenerateHighlights = async () => {
    if (publicJournals.length === 0) {
      showToast('No public journals available yet for weekly highlights.', 'info');
      return;
    }
    setLoadingDigest(true);
    try {
      const res = await generateCommunityHighlights({
        journals: publicJournals.slice(0, 20).map((j) => ({
          title: j.title,
          category: j.category,
          summary: j.summary || j.content.slice(0, 180),
          likeCount: j.likeCount,
        })),
      });
      setWeeklyDigest(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not generate weekly highlights.', 'error');
    } finally {
      setLoadingDigest(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* AI Weekly Community Highlights */}
      <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif-display text-lg font-medium flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#2F5D50]" />
              Weekly Community Highlights
            </h3>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
              A gentle AI digest summarizing public journals shared this week.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingDigest}
            onClick={() => void handleGenerateHighlights()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2F5D50] text-white text-xs font-medium disabled:opacity-60"
          >
            {loadingDigest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Generate digest
          </button>
        </div>

        {weeklyDigest && (
          <div className="rounded-xl bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C] p-4 space-y-2 text-sm">
            <p className="font-serif-display text-lg font-medium">{weeklyDigest.headline}</p>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] leading-relaxed">{weeklyDigest.overview}</p>
            {weeklyDigest.featuredThemes.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {weeklyDigest.featuredThemes.map((t) => (
                  <span key={t} className="text-[10px] px-2 py-0.5 rounded bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894]">
                    {t}
                  </span>
                ))}
              </div>
            )}
            {weeklyDigest.highlights.length > 0 && (
              <ul className="list-disc pl-4 text-xs space-y-0.5 pt-1">
                {weeklyDigest.highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Story Highlights */}
      <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
        <h3 className="font-serif-display text-base font-medium flex items-center gap-2">
          <Star className="w-4 h-4 text-amber-600" />
          Saved Story Highlights ({highlights.length})
        </h3>
        {highlights.length === 0 ? (
          <p className="text-xs text-[#6E6A63]">Open any of your stories and click the star icon to pin it here forever.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {highlights.map((s) => (
              <div key={s.id} className="rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] p-3 text-xs space-y-1.5">
                <p className="font-medium truncate">{s.caption || s.textContent || 'Story highlight'}</p>
                <p className="text-[10px] text-[#6E6A63]">{formatRelativeTime(s.createdAt)} · {s.kind}</p>
                <button
                  type="button"
                  onClick={async () => {
                    await updateStoryFlags(s.id, { isHighlight: false });
                    await onRefresh();
                  }}
                  className="text-[11px] text-[#6E6A63] hover:underline"
                >
                  Remove highlight
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Story Archive */}
      <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
        <h3 className="font-serif-display text-base font-medium flex items-center gap-2">
          <Archive className="w-4 h-4 text-[#2F5D50]" />
          Story Archive ({archivedStories.length})
        </h3>
        {archivedStories.length === 0 ? (
          <p className="text-xs text-[#6E6A63]">Expired or archived stories appear privately here.</p>
        ) : (
          <div className="divide-y divide-[#E6E2DA] dark:divide-[#2A302C]">
            {archivedStories.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-medium truncate">{s.caption || s.textContent || 'Archived story'}</p>
                  <p className="text-[10px] text-[#6E6A63]">{formatRelativeTime(s.createdAt)} · {s.kind}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await updateStoryFlags(s.id, { isHighlight: !s.isHighlight });
                      await onRefresh();
                    }}
                    className="text-[#2F5D50] hover:underline"
                  >
                    {s.isHighlight ? 'Unstar' : 'Highlight'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteStory(s.id);
                      await onRefresh();
                    }}
                    className="text-[#6E6A63] hover:text-[#9F1239]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Privacy, Blocked Users & Reports */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
          <h3 className="font-serif-display text-base font-medium flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#2F5D50]" />
            Blocked users ({blockedUsers.length})
          </h3>
          {blockedUsers.length === 0 ? (
            <p className="text-xs text-[#6E6A63]">No blocked users.</p>
          ) : (
            <div className="space-y-2">
              {blockedUsers.map((b) => (
                <div key={b.id} className="flex items-center justify-between text-xs">
                  <span>{b.blockedName}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!user) return;
                      await unblockUser(user.uid, b.blockedUid);
                      await onRefresh();
                      showToast(`Unblocked ${b.blockedName}.`, 'info');
                    }}
                    className="text-[#2F5D50] hover:underline"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-3">
          <h3 className="font-serif-display text-base font-medium">Your moderation reports ({reports.length})</h3>
          {reports.length === 0 ? (
            <p className="text-xs text-[#6E6A63]">No submitted reports. Reports are private to you and moderation.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {reports.map((r) => (
                <div key={r.id} className="border-t first:border-t-0 pt-2 first:pt-0 border-[#E6E2DA] dark:border-[#2A302C]">
                  <p className="font-medium capitalize">{r.targetType.replace('_', ' ')} · {r.status}</p>
                  <p className="text-[#6E6A63]">{r.reason}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
