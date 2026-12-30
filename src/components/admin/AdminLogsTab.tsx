import { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { formatAdminDate } from '../../lib/admin';
import type { AdminAuditLogDoc } from '../../types';
import { AdminCard, EmptyState, StatusBadge } from './AdminShared';

export function AdminLogsTab({ logs }: { logs: AdminAuditLogDoc[] }) {
  const [search, setSearch] = useState('');
  const [targetFilter, setTargetFilter] = useState('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (targetFilter !== 'all' && log.targetType !== targetFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.targetId.toLowerCase().includes(q) ||
        (log.details || '').toLowerCase().includes(q) ||
        (log.adminEmail || log.adminUid).toLowerCase().includes(q)
      );
    });
  }, [logs, search, targetFilter]);

  return (
    <AdminCard
      title="Immutable Administrator Activity Logs"
      subtitle="Append-only Firestore audit trail. Logs cannot be modified or deleted from client apps."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7D7091]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search action or target..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#14101B] text-xs focus:outline-none focus:border-[#6B4E9B] w-52"
            />
          </div>
          <select
            value={targetFilter}
            onChange={(e) => setTargetFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#14101B] text-xs focus:outline-none"
          >
            <option value="all">All targets</option>
            <option value="user">User</option>
            <option value="report">Report</option>
            <option value="journal">Public Journal</option>
            <option value="comment">Comment</option>
            <option value="story">Public Story</option>
            <option value="group">Group</option>
          </select>
        </div>
      }
    >
      {filtered.length === 0 ? (
        <EmptyState
          title="No audit events yet"
          description="Every suspension, reactivation, moderation removal, and report review writes an immutable timestamped record here."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#EAE3F2] dark:border-[#322C3E] text-[#6E6182] dark:text-[#A99CBE]">
                <th className="pb-2.5 font-medium pr-3">Timestamp</th>
                <th className="pb-2.5 font-medium pr-3">Administrator</th>
                <th className="pb-2.5 font-medium pr-3">Action</th>
                <th className="pb-2.5 font-medium pr-3">Resource</th>
                <th className="pb-2.5 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EBF6] dark:divide-[#2A2435]">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-[#FAF7FD] dark:hover:bg-[#231E2D]/60">
                  <td className="py-3 pr-3 whitespace-nowrap text-[#5E5270] dark:text-[#B4A7C9]">
                    <span className="inline-flex items-center gap-1.5">
                      <History className="w-3 h-3 opacity-70" />
                      {formatAdminDate(log.createdAt)}
                    </span>
                  </td>
                  <td className="py-3 pr-3 text-[#241A36] dark:text-[#F4EFFB]">
                    {log.adminEmail || `${log.adminUid.slice(0, 12)}...`}
                  </td>
                  <td className="py-3 pr-3">
                    <StatusBadge
                      label={log.action}
                      tone={
                        log.action.includes('suspend') || log.action.includes('remove')
                          ? 'rose'
                          : log.action.includes('reactivate') || log.action.includes('resolved')
                            ? 'emerald'
                            : 'lavender'
                      }
                    />
                  </td>
                  <td className="py-3 pr-3">
                    <span className="capitalize text-[#5E5270] dark:text-[#B4A7C9]">
                      {log.targetType}
                    </span>
                    <p className="font-mono text-[10px] text-[#7D7091]">{log.targetId.slice(0, 22)}</p>
                  </td>
                  <td className="py-3 text-[#544769] dark:text-[#CFC5E0] max-w-xs">
                    {log.details || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminCard>
  );
}
