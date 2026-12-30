import { useMemo, useState } from 'react';
import { CheckCircle2, Search, ShieldAlert, UserCheck, UserX } from 'lucide-react';
import { formatAdminDate, setAccountStatus } from '../../lib/admin';
import type { AccountControlDoc, PublicProfile } from '../../types';
import { AdminCard, ConfirmActionModal, EmptyState, StatusBadge } from './AdminShared';
import { useToast } from '../../contexts/ToastContext';

interface AdminUsersTabProps {
  profiles: PublicProfile[];
  accountControls: AccountControlDoc[];
  adminUid: string;
  adminEmail?: string;
  onRefresh: () => Promise<void>;
}

export function AdminUsersTab({
  profiles,
  accountControls,
  adminUid,
  adminEmail,
  onRefresh,
}: AdminUsersTabProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [targetUser, setTargetUser] = useState<{
    uid: string;
    name: string;
    nextStatus: 'active' | 'suspended';
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const controlsMap = useMemo(() => {
    const map = new Map<string, AccountControlDoc>();
    for (const c of accountControls) map.set(c.uid || c.id, c);
    return map;
  }, [accountControls]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles
      .map((p) => {
        const ctrl = controlsMap.get(p.id);
        const status: 'active' | 'suspended' = ctrl?.status === 'suspended' ? 'suspended' : 'active';
        return { profile: p, control: ctrl, status };
      })
      .filter((r) => {
        if (statusFilter !== 'all' && r.status !== statusFilter) return false;
        if (!q) return true;
        return (
          r.profile.displayName.toLowerCase().includes(q) ||
          r.profile.id.toLowerCase().includes(q) ||
          (r.profile.bio || '').toLowerCase().includes(q)
        );
      });
  }, [profiles, controlsMap, search, statusFilter]);

  const handleConfirm = async (reason: string) => {
    if (!targetUser) return;
    setBusy(true);
    try {
      await setAccountStatus({
        targetUid: targetUser.uid,
        status: targetUser.nextStatus,
        reason,
        adminUid,
        adminEmail,
      });
      showToast(
        targetUser.nextStatus === 'suspended'
          ? `Account ${targetUser.name} suspended.`
          : `Account ${targetUser.name} reactivated.`,
        'success'
      );
      setTargetUser(null);
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update account status.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#F0D9A8] dark:border-[#5D411A] bg-[#FEF8EA] dark:bg-[#2C2012] p-3.5 text-xs text-[#7C4A07] dark:text-[#FCD34D] flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Lists opted-in <strong>publicProfiles</strong> only (no private emails, passwords, or
          private user records). Suspending updates the Firestore <strong>accountControls</strong>{' '}
          flag and writes an immutable audit entry. Hard Firebase Auth sign-in disabling requires
          Firebase Admin IAM credentials beyond the free Spark plan.
        </p>
      </div>

      <AdminCard
        title="User Directory"
        subtitle={`${rows.length} of ${profiles.length} public member profiles shown.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7D7091]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or UID..."
                className="pl-8 pr-3 py-1.5 rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#14101B] text-xs focus:outline-none focus:border-[#6B4E9B] w-52"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
              className="px-3 py-1.5 rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#14101B] text-xs focus:outline-none focus:border-[#6B4E9B]"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        }
      >
        {rows.length === 0 ? (
          <EmptyState
            title="No matching public profiles"
            description="Only members who have created an opt-in community profile appear in this directory."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#EAE3F2] dark:border-[#322C3E] text-[#6E6182] dark:text-[#A99CBE]">
                  <th className="pb-2.5 font-medium pr-4">Member</th>
                  <th className="pb-2.5 font-medium pr-4">UID</th>
                  <th className="pb-2.5 font-medium pr-4">Discoverable</th>
                  <th className="pb-2.5 font-medium pr-4">Registered</th>
                  <th className="pb-2.5 font-medium pr-4">Status</th>
                  <th className="pb-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBF6] dark:divide-[#2A2435]">
                {rows.map(({ profile, control, status }) => {
                  const isSelf = profile.id === adminUid;
                  return (
                    <tr key={profile.id} className="hover:bg-[#FAF7FD] dark:hover:bg-[#231E2D]/60">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#241A36] dark:text-[#F4EFFB]">
                          {profile.displayName}
                          {isSelf && (
                            <span className="ml-1.5 text-[10px] text-[#6B4E9B] dark:text-[#C4B0EE]">
                              (You)
                            </span>
                          )}
                        </p>
                        {profile.bio && (
                          <p className="text-[11px] text-[#7D7091] dark:text-[#9689AC] truncate max-w-[220px]">
                            {profile.bio}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-mono text-[11px] text-[#5E5270] dark:text-[#B4A7C9]">
                        {profile.id.slice(0, 14)}...
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge
                          label={profile.isDiscoverable ? 'Public' : 'Hidden'}
                          tone={profile.isDiscoverable ? 'lavender' : 'slate'}
                        />
                      </td>
                      <td className="py-3 pr-4 text-[#5E5270] dark:text-[#B4A7C9] whitespace-nowrap">
                        {formatAdminDate(profile.createdAt)}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-col gap-1 items-start">
                          <StatusBadge
                            label={status === 'suspended' ? 'Suspended' : 'Active'}
                            tone={status === 'suspended' ? 'rose' : 'emerald'}
                          />
                          {control?.reason && status === 'suspended' && (
                            <span className="text-[10px] text-[#7D7091] dark:text-[#9689AC] max-w-[160px] truncate">
                              {control.reason}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        {isSelf ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#7D7091]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Protected
                          </span>
                        ) : status === 'suspended' ? (
                          <button
                            type="button"
                            onClick={() =>
                              setTargetUser({
                                uid: profile.id,
                                name: profile.displayName,
                                nextStatus: 'active',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#BFE3D3] dark:border-[#24503E] bg-[#E6F4EE] dark:bg-[#173026] text-[#165A43] dark:text-[#6EE7B7] font-medium hover:opacity-90"
                          >
                            <UserCheck className="w-3.5 h-3.5" /> Reactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setTargetUser({
                                uid: profile.id,
                                name: profile.displayName,
                                nextStatus: 'suspended',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#F7C2CC] dark:border-[#632638] bg-[#FDECEF] dark:bg-[#3A1923] text-[#961935] dark:text-[#FDA4AF] font-medium hover:opacity-90"
                          >
                            <UserX className="w-3.5 h-3.5" /> Suspend
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </AdminCard>

      <ConfirmActionModal
        open={Boolean(targetUser)}
        title={
          targetUser?.nextStatus === 'suspended'
            ? `Suspend ${targetUser.name}?`
            : `Reactivate ${targetUser?.name}?`
        }
        description={
          targetUser?.nextStatus === 'suspended'
            ? 'This flags the account as suspended in accountControls and records an immutable admin audit log entry.'
            : 'This restores the account status to active in accountControls and logs the reactivation.'
        }
        confirmLabel={targetUser?.nextStatus === 'suspended' ? 'Suspend Account' : 'Reactivate Account'}
        danger={targetUser?.nextStatus === 'suspended'}
        requireReason
        busy={busy}
        onCancel={() => setTargetUser(null)}
        onConfirm={handleConfirm}
      />
    </div>
  );
}
