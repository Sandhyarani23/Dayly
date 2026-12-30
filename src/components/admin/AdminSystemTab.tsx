import { Activity, Cpu, Database, Server, ShieldAlert } from 'lucide-react';
import { formatAdminDate, formatBytes, formatUptime } from '../../lib/admin';
import type { AdminSystemHealth } from '../../types';
import { AdminCard, AdminKpi, EmptyState, StatusBadge } from './AdminShared';

export function AdminSystemTab({
  health,
  firestoreStatus,
}: {
  health: AdminSystemHealth | null;
  firestoreStatus: { connected: boolean; hasRoleDoc: boolean; latencyMs: number; error?: string } | null;
}) {
  if (!health) {
    return (
      <EmptyState
        title="System health unavailable"
        description="Unable to reach /api/admin/system-health."
      />
    );
  }

  const heapPct =
    health.memory.heapTotalBytes > 0
      ? Math.min(100, Math.round((health.memory.heapUsedBytes / health.memory.heapTotalBytes) * 100))
      : 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <AdminKpi
          label="Backend Status"
          value={health.status === 'healthy' ? 'Healthy' : 'Degraded'}
          sublabel={`Node ${health.nodeVersion}`}
          icon={Server}
          tone={health.status === 'healthy' ? 'emerald' : 'rose'}
        />
        <AdminKpi
          label="Server Uptime"
          value={formatUptime(health.uptimeSeconds)}
          sublabel={`Started ${formatAdminDate(health.startedAtIso)}`}
          icon={Activity}
          tone="lavender"
        />
        <AdminKpi
          label="Heap Memory"
          value={formatBytes(health.memory.heapUsedBytes)}
          sublabel={`${heapPct}% of ${formatBytes(health.memory.heapTotalBytes)} (RSS ${formatBytes(health.memory.rssBytes)})`}
          icon={Cpu}
          tone="slate"
        />
        <AdminKpi
          label="Firestore Connectivity"
          value={firestoreStatus?.connected ? `${firestoreStatus.latencyMs} ms` : 'Check'}
          sublabel={
            firestoreStatus?.connected
              ? firestoreStatus.hasRoleDoc
                ? 'adminRoles doc verified'
                : 'Connected (no adminRoles doc)'
              : firestoreStatus?.error || 'Client probe pending'
          }
          icon={Database}
          tone={firestoreStatus?.connected ? 'emerald' : 'amber'}
        />
      </div>

      <div className="rounded-xl border border-[#DDD0F2] dark:border-[#43365E] bg-[#F5F0FC] dark:bg-[#231C31] p-3.5 text-xs text-[#544370] dark:text-[#C5B5E0] leading-relaxed">
        {health.firestoreNote}
      </div>

      <AdminCard
        title="Memory Allocation"
        subtitle="Live Node.js process heap usage."
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[#5E5270] dark:text-[#B4A7C9]">
            <span>Heap Used: {formatBytes(health.memory.heapUsedBytes)}</span>
            <span className="tabular-nums">{heapPct}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#EFE9F7] dark:bg-[#2A2236] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                heapPct > 85 ? 'bg-[#B42346]' : heapPct > 65 ? 'bg-[#D99B26]' : 'bg-[#6B4E9B]'
              }`}
              style={{ width: `${heapPct}%` }}
            />
          </div>
        </div>
      </AdminCard>

      <AdminCard
        title="Top Express API Routes"
        subtitle="Real route call counts, errors, and average latencies."
      >
        {health.routes.length === 0 ? (
          <EmptyState
            title="No routes recorded yet"
            description="Traffic metrics populate automatically as API requests arrive."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#EAE3F2] dark:border-[#322C3E] text-[#6E6182] dark:text-[#A99CBE]">
                  <th className="pb-2.5 font-medium pr-3">Route</th>
                  <th className="pb-2.5 font-medium pr-3">Calls</th>
                  <th className="pb-2.5 font-medium pr-3">4xx/5xx</th>
                  <th className="pb-2.5 font-medium pr-3">Avg ms</th>
                  <th className="pb-2.5 font-medium text-right">Last Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBF6] dark:divide-[#2A2435]">
                {health.routes.map((r) => (
                  <tr key={r.route}>
                    <td className="py-2 pr-3 font-mono text-[11px] text-[#241A36] dark:text-[#F4EFFB]">
                      {r.route}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">{r.calls}</td>
                    <td className="py-2 pr-3 tabular-nums text-[#A21D3C] dark:text-[#FDA4AF]">
                      {r.errors}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">{r.avgLatencyMs}</td>
                    <td className="py-2 text-right">
                      <StatusBadge
                        label={String(r.lastStatus)}
                        tone={
                          r.lastStatus >= 500
                            ? 'rose'
                            : r.lastStatus >= 400
                              ? 'amber'
                              : 'emerald'
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminCard>

      <AdminCard
        title="Recent Application & API Errors"
        subtitle="Sanitized ring-buffer (secrets, tokens, prompts, and bodies are scrubbed)."
      >
        {health.recentErrors.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-[#1F6F54] dark:text-[#6EE7B7]">
            <ShieldAlert className="w-4 h-4" /> Zero server or reported client errors in this session.
          </div>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {health.recentErrors.map((err) => (
              <div
                key={err.id}
                className="rounded-xl border border-[#EAE3F2] dark:border-[#322C3E] bg-[#FAF7FD] dark:bg-[#16121D] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      label={err.source}
                      tone={err.source === 'api' || err.source === 'gemini' ? 'rose' : 'amber'}
                    />
                    <span className="font-mono text-[11px] font-medium text-[#241A36] dark:text-[#F4EFFB]">
                      {err.code}
                    </span>
                    <span className="text-[11px] text-[#7D7091] font-mono">{err.route}</span>
                  </div>
                  <span className="text-[11px] text-[#7D7091]">
                    {formatAdminDate(err.timestampIso)}
                  </span>
                </div>
                <p className="text-[#544769] dark:text-[#CFC5E0] mt-1">{err.message}</p>
              </div>
            ))}
          </div>
        )}
      </AdminCard>
    </div>
  );
}
