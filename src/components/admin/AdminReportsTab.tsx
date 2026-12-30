import { useMemo, useState } from 'react';
import { CheckCircle2, Flag, Loader2, Search } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatAdminDate, updateAdminReportStatus } from '../../lib/admin';
import type { AdminReportDoc } from '../../types';
import { AdminCard, EmptyState, StatusBadge } from './AdminShared';
import { useToast } from '../../contexts/ToastContext';

interface AdminReportsTabProps {
  reports: AdminReportDoc[];
  adminUid: string;
  adminEmail?: string;
  onRefresh: () => Promise<void>;
}

const STATUS_TONES: Record<AdminReportDoc['status'], 'amber' | 'lavender' | 'emerald' | 'slate'> = {
  open: 'amber',
  reviewing: 'lavender',
  resolved: 'emerald',
  dismissed: 'slate',
};

export function AdminReportsTab({ reports, adminUid, adminEmail, onRefresh }: AdminReportsTabProps) {
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState<'all' | AdminReportDoc['status']>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AdminReportDoc | null>(null);
  const [nextStatus, setNextStatus] = useState<AdminReportDoc['status']>('reviewing');
  const [resolutionAction, setResolutionAction] = useState('Reviewed report');
  const [adminNote, setAdminNote] = useState('');
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (typeFilter !== 'all' && r.targetType !== typeFilter) return false;
      if (!q) return true;
      return (
        r.reason.toLowerCase().includes(q) ||
        r.targetId.toLowerCase().includes(q) ||
        (r.details || '').toLowerCase().includes(q)
      );
    });
  }, [reports, statusFilter, typeFilter, search]);

  const categoryData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of reports) {
      counts.set(r.reason, (counts.get(r.reason) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [reports]);

  const openReport = (r: AdminReportDoc) => {
    setSelected(r);
    setNextStatus(r.status === 'open' ? 'reviewing' : r.status);
    setResolutionAction(r.resolutionAction || 'Reviewed report');
    setAdminNote(r.adminNote || '');
  };

  const handleSaveReview = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await updateAdminReportStatus({
        reportId: selected.id,
        status: nextStatus,
        adminNote: adminNote.trim(),
        resolutionAction: resolutionAction.trim() || 'Status updated',
        adminUid,
        adminEmail,
      });
      showToast(`Report marked as ${nextStatus}.`, 'success');
      setSelected(null);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update report.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title="Reports by Category"
        subtitle="Real distribution of user-submitted safety and moderation reports."
      >
        {categoryData.length === 0 ? (
          <EmptyState
            title="No reports submitted yet"
            description="Safety reports created inside Community will be categorized here."
          />
        ) : (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5DDF0" opacity={0.4} />
                <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#6E6182' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6E6182' }} />
                <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                <Bar dataKey="count" name="Reports" fill="#6B4E9B" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </AdminCard>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <AdminCard
          title="Report Queue"
          subtitle={`${filtered.length} of ${reports.length} reports shown.`}
          className={selected ? 'xl:col-span-2' : 'xl:col-span-3'}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7D7091]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search reports..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#14101B] text-xs focus:outline-none focus:border-[#6B4E9B] w-44"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | AdminReportDoc['status'])
                }
                className="px-2.5 py-1.5 rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#14101B] text-xs focus:outline-none"
              >
                <option value="all">All statuses</option>
                <option value="open">Open</option>
                <option value="reviewing">Reviewing</option>
                <option value="resolved">Resolved</option>
                <option value="dismissed">Dismissed</option>
              </select>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#14101B] text-xs focus:outline-none"
              >
                <option value="all">All targets</option>
                <option value="journal">Journal</option>
                <option value="comment">Comment</option>
                <option value="user">User</option>
                <option value="group">Group</option>
                <option value="group_post">Group post</option>
                <option value="story">Story</option>
              </select>
            </div>
          }
        >
          {filtered.length === 0 ? (
            <EmptyState
              title="No matching reports"
              description="Try clearing filters or check back when new community reports arrive."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EAE3F2] dark:border-[#322C3E] text-[#6E6182] dark:text-[#A99CBE]">
                    <th className="pb-2.5 font-medium pr-3">Reason</th>
                    <th className="pb-2.5 font-medium pr-3">Target</th>
                    <th className="pb-2.5 font-medium pr-3">Submitted</th>
                    <th className="pb-2.5 font-medium pr-3">Status</th>
                    <th className="pb-2.5 font-medium text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EBF6] dark:divide-[#2A2435]">
                  {filtered.map((r) => (
                    <tr
                      key={r.id}
                      className={`hover:bg-[#FAF7FD] dark:hover:bg-[#231E2D]/60 ${
                        selected?.id === r.id ? 'bg-[#F5F0FC] dark:bg-[#282038]' : ''
                      }`}
                    >
                      <td className="py-3 pr-3">
                        <p className="font-medium text-[#241A36] dark:text-[#F4EFFB]">{r.reason}</p>
                        {r.details && (
                          <p className="text-[11px] text-[#7D7091] dark:text-[#9689AC] truncate max-w-[200px]">
                            {r.details}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <span className="capitalize text-[#5E5270] dark:text-[#B4A7C9]">
                          {r.targetType.replace('_', ' ')}
                        </span>
                        <p className="font-mono text-[10px] text-[#7D7091]">
                          {r.targetId.slice(0, 14)}
                        </p>
                      </td>
                      <td className="py-3 pr-3 text-[#5E5270] dark:text-[#B4A7C9] whitespace-nowrap">
                        {formatAdminDate(r.createdAt)}
                      </td>
                      <td className="py-3 pr-3">
                        <StatusBadge
                          label={r.status}
                          tone={STATUS_TONES[r.status] || 'slate'}
                        />
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openReport(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FFFFFF] dark:bg-[#231D2D] font-medium hover:bg-[#F3EEF9] dark:hover:bg-[#2E263B]"
                        >
                          <Flag className="w-3.5 h-3.5" /> Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>

        {selected && (
          <AdminCard
            title="Moderation Review"
            subtitle={`Report ${selected.id}`}
            action={
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-xs text-[#6B4E9B] dark:text-[#C4B0EE] hover:underline"
              >
                Close
              </button>
            }
          >
            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-[#FAF7FD] dark:bg-[#16121D] border border-[#EAE3F2] dark:border-[#322C3E] p-3 space-y-1.5">
                <p>
                  <span className="text-[#7D7091]">Reason:</span>{' '}
                  <strong className="text-[#241A36] dark:text-[#F4EFFB]">{selected.reason}</strong>
                </p>
                <p>
                  <span className="text-[#7D7091]">Target:</span> {selected.targetType} /{' '}
                  <span className="font-mono text-[11px]">{selected.targetId}</span>
                </p>
                <p>
                  <span className="text-[#7D7091]">Reporter UID:</span>{' '}
                  <span className="font-mono text-[11px]">{selected.reporterId.slice(0, 14)}...</span>
                </p>
                {selected.details && (
                  <p className="text-[#544769] dark:text-[#CFC5E0] pt-1 border-t border-[#EAE3F2] dark:border-[#322C3E]">
                    {selected.details}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#5E5270] dark:text-[#BFB5D1] mb-1">
                  Review Status
                </label>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as AdminReportDoc['status'])}
                  className="w-full rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#14101B] px-3 py-2 text-xs"
                >
                  <option value="open">Open</option>
                  <option value="reviewing">Reviewing</option>
                  <option value="resolved">Resolved</option>
                  <option value="dismissed">Dismissed</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#5E5270] dark:text-[#BFB5D1] mb-1">
                  Action Taken
                </label>
                <input
                  type="text"
                  value={resolutionAction}
                  onChange={(e) => setResolutionAction(e.target.value)}
                  maxLength={120}
                  placeholder="e.g., Content removed / Warning logged / No violation"
                  className="w-full rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#14101B] px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#5E5270] dark:text-[#BFB5D1] mb-1">
                  Internal Admin Note (audited)
                </label>
                <textarea
                  rows={3}
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  maxLength={800}
                  placeholder="Record reasoning for audit history..."
                  className="w-full rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#14101B] px-3 py-2 text-xs"
                />
              </div>

              <button
                type="button"
                onClick={handleSaveReview}
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#6B4E9B] hover:bg-[#583E84] text-white font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                Save Review & Log Audit
              </button>
            </div>
          </AdminCard>
        )}
      </div>
    </div>
  );
}
