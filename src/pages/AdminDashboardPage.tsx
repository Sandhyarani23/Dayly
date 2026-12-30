import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  CloudUpload,
  Flag,
  History,
  LayoutDashboard,
  Loader2,
  Lock,
  Menu,
  Moon,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  checkAdminAccess,
  checkFirestoreAdminRole,
  fetchAdminAiMetrics,
  fetchAdminMediaMetrics,
  fetchAdminOverview,
  fetchAdminSystemHealth,
  listAccountControls,
  listAdminAuditLogs,
  listAdminGroups,
  listAdminPublicJournals,
  listAdminPublicProfiles,
  listAdminPublicStories,
  listAdminReports,
} from '../lib/admin';
import type {
  AccountControlDoc,
  AdminAccessCheck,
  AdminAiMetrics,
  AdminAuditLogDoc,
  AdminMediaMetrics,
  AdminOverviewMetrics,
  AdminReportDoc,
  AdminSystemHealth,
  AdminTab,
  CommunityGroup,
  PublicJournalPost,
  PublicProfile,
  StoryItem,
} from '../types';
import { AdminOverviewTab } from '../components/admin/AdminOverviewTab';
import { AdminUsersTab } from '../components/admin/AdminUsersTab';
import { AdminModerationTab } from '../components/admin/AdminModerationTab';
import { AdminReportsTab } from '../components/admin/AdminReportsTab';
import { AdminAiTab } from '../components/admin/AdminAiTab';
import { AdminMediaTab } from '../components/admin/AdminMediaTab';
import { AdminSystemTab } from '../components/admin/AdminSystemTab';
import { AdminLogsTab } from '../components/admin/AdminLogsTab';

const ADMIN_NAV: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'moderation', label: 'Community Moderation', icon: Shield },
  { id: 'reports', label: 'Reports', icon: Flag },
  { id: 'ai', label: 'AI Monitoring', icon: Sparkles },
  { id: 'media', label: 'Media Monitoring', icon: CloudUpload },
  { id: 'system', label: 'System Health', icon: Activity },
  { id: 'logs', label: 'Activity Logs', icon: History },
];

export function AdminDashboardPage({ onExit }: { onExit: () => void }) {
  const { user, settings, saveSettings } = useAuth();
  const { showToast } = useToast();

  const [accessState, setAccessState] = useState<'checking' | 'granted' | 'denied'>('checking');
  const [accessInfo, setAccessInfo] = useState<AdminAccessCheck | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [loadingData, setLoadingData] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [firestoreStatus, setFirestoreStatus] = useState<{
    connected: boolean;
    hasRoleDoc: boolean;
    latencyMs: number;
    error?: string;
  } | null>(null);

  // Server telemetry state
  const [overview, setOverview] = useState<AdminOverviewMetrics | null>(null);
  const [aiMetrics, setAiMetrics] = useState<AdminAiMetrics | null>(null);
  const [mediaMetrics, setMediaMetrics] = useState<AdminMediaMetrics | null>(null);
  const [systemHealth, setSystemHealth] = useState<AdminSystemHealth | null>(null);

  // Public/moderation Firestore state (NEVER private user records or Private Vault)
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [accountControls, setAccountControls] = useState<AccountControlDoc[]>([]);
  const [publicJournals, setPublicJournals] = useState<PublicJournalPost[]>([]);
  const [publicStories, setPublicStories] = useState<StoryItem[]>([]);
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [reports, setReports] = useState<AdminReportDoc[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogDoc[]>([]);

  const isDark =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleTheme = () => {
    saveSettings({ theme: isDark ? 'light' : 'dark' }).catch(() => {});
  };

  const loadDashboardData = useCallback(async () => {
    if (!user?.uid) return;
    setFirestoreError(null);

    const [ovRes, aiRes, mediaRes, sysRes, fsProbe] = await Promise.allSettled([
      fetchAdminOverview(),
      fetchAdminAiMetrics(),
      fetchAdminMediaMetrics(),
      fetchAdminSystemHealth(),
      checkFirestoreAdminRole(user.uid),
    ]);

    if (ovRes.status === 'fulfilled') setOverview(ovRes.value);
    if (aiRes.status === 'fulfilled') setAiMetrics(aiRes.value);
    if (mediaRes.status === 'fulfilled') setMediaMetrics(mediaRes.value);
    if (sysRes.status === 'fulfilled') setSystemHealth(sysRes.value);
    if (fsProbe.status === 'fulfilled') setFirestoreStatus(fsProbe.value);

    // Load public/moderation/audit Firestore collections under strict isAdmin() security rules
    const [profRes, ctrlRes, jRes, sRes, gRes, repRes, logRes] = await Promise.allSettled([
      listAdminPublicProfiles(),
      listAccountControls(),
      listAdminPublicJournals(),
      listAdminPublicStories(),
      listAdminGroups(),
      listAdminReports(),
      listAdminAuditLogs(),
    ]);

    const errors: string[] = [];
    if (profRes.status === 'fulfilled') setProfiles(profRes.value);
    else errors.push('publicProfiles');

    if (ctrlRes.status === 'fulfilled') setAccountControls(ctrlRes.value);
    else errors.push('accountControls');

    if (jRes.status === 'fulfilled') setPublicJournals(jRes.value);
    else errors.push('publicJournals');

    if (sRes.status === 'fulfilled') setPublicStories(sRes.value);
    else errors.push('stories');

    if (gRes.status === 'fulfilled') setGroups(gRes.value);
    else errors.push('communityGroups');

    if (repRes.status === 'fulfilled') setReports(repRes.value);
    else errors.push('reports');

    if (logRes.status === 'fulfilled') setAuditLogs(logRes.value);
    else errors.push('adminAuditLogs');

    if (errors.length > 0) {
      setFirestoreError(
        `Firestore admin rules denied read on: ${errors.join(', ')}. To unlock moderation & audit collections on Spark, create an empty document at adminRoles/${user.uid} in your Firebase Console.`
      );
    }
  }, [user?.uid]);

  useEffect(() => {
    let active = true;
    const verify = async () => {
      setAccessState('checking');
      try {
        const res = await checkAdminAccess();
        if (!active) return;
        setAccessInfo(res);
        if (res.isAdmin) {
          setAccessState('granted');
          setLoadingData(true);
          await loadDashboardData();
          if (active) setLoadingData(false);
        } else {
          setAccessState('denied');
        }
      } catch {
        if (active) {
          setAccessInfo(null);
          setAccessState('denied');
        }
      }
    };
    void verify();
    return () => {
      active = false;
    };
  }, [loadDashboardData]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadDashboardData();
      showToast('Admin telemetry refreshed.', 'success');
    } catch {
      showToast('Could not refresh telemetry.', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  if (accessState === 'checking') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAF7F3] dark:bg-[#131019] text-[#5E5270] dark:text-[#BFB5D1] p-6">
        <Loader2 className="w-6 h-6 animate-spin text-[#6B4E9B] dark:text-[#C4B0EE] mb-3" />
        <p className="text-sm font-medium">Verifying administrator authorization...</p>
      </div>
    );
  }

  if (accessState === 'denied') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F3] dark:bg-[#131019] p-6">
        <div className="w-full max-w-lg rounded-3xl border border-[#E5DDF0] dark:border-[#322C3E] bg-[#FFFFFF] dark:bg-[#1C1824] p-7 shadow-xl text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#FDECEF] dark:bg-[#3A1923] text-[#A21D3C] dark:text-[#FDA4AF] flex items-center justify-center mx-auto mb-4">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="font-serif-display text-2xl font-medium text-[#241A36] dark:text-[#F4EFFB]">
            403 · Administrator Access Required
          </h1>
          <p className="text-sm text-[#6E6182] dark:text-[#A99CBE] mt-2 leading-relaxed">
            This route is protected by strict fail-closed server-side role checks. Only explicitly
            authorized administrator accounts can view Solis Admin.
          </p>

          <div className="mt-5 rounded-2xl border border-[#EAE3F2] dark:border-[#322C3E] bg-[#FAF7FD] dark:bg-[#15111C] p-4 text-left text-xs text-[#544769] dark:text-[#CFC5E0] space-y-2">
            <p className="font-semibold text-[#241A36] dark:text-[#F4EFFB]">
              {accessInfo?.configured
                ? 'Your current account is not listed as an administrator.'
                : 'No administrators are configured yet (fail-closed default).'}
            </p>
            <p className="leading-relaxed">
              To authorize yourself, add your email or UID to{' '}
              <code className="font-mono bg-[#EDE6F7] dark:bg-[#2B223C] px-1 py-0.5 rounded">
                ADMIN_EMAILS
              </code>{' '}
              or{' '}
              <code className="font-mono bg-[#EDE6F7] dark:bg-[#2B223C] px-1 py-0.5 rounded">
                ADMIN_UIDS
              </code>{' '}
              in your server environment Secrets, and create a document at{' '}
              <code className="font-mono bg-[#EDE6F7] dark:bg-[#2B223C] px-1 py-0.5 rounded">
                adminRoles/{user?.uid || '<uid>'}
              </code>{' '}
              in Firebase Console.
            </p>
            {user?.uid && (
              <p className="font-mono text-[11px] text-[#6B4E9B] dark:text-[#C4B0EE] pt-1 break-all">
                Your UID: {user.uid}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onExit}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6B4E9B] hover:bg-[#583E84] text-white text-sm font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Return to Solis
          </button>
        </div>
      </div>
    );
  }

  const openReportsCount = reports.filter((r) => r.status === 'open' || r.status === 'reviewing').length;

  const sidebarNav = (
    <div className="h-full flex flex-col w-64 bg-[#F5F0FC] dark:bg-[#181421] border-r border-[#E5DDF0] dark:border-[#322C3E] shrink-0">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#E5DDF0] dark:border-[#322C3E]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#6B4E9B] text-white flex items-center justify-center">
            <Shield className="w-4 h-4" />
          </div>
          <div>
            <p className="font-serif-display text-base font-semibold leading-none text-[#241A36] dark:text-[#F4EFFB]">
              Solis Admin
            </p>
            <p className="text-[10px] text-[#6E6182] dark:text-[#A99CBE] mt-0.5">
              Operations Console
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close admin menu"
          className="lg:hidden p-1.5 rounded-lg text-[#6E6182] hover:bg-black/5 dark:hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {ADMIN_NAV.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#6B4E9B] text-white shadow-xs'
                  : 'text-[#5E5270] dark:text-[#BFB5D1] hover:bg-[#EAE1F7] dark:hover:bg-[#262033]'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'reports' && openReportsCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                    active ? 'bg-white/25 text-white' : 'bg-[#FEF3DC] text-[#9A5B06] dark:bg-[#352613] dark:text-[#FCD34D]'
                  }`}
                >
                  {openReportsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#E5DDF0] dark:border-[#322C3E] space-y-2">
        <div className="px-2.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#221C2E] border border-[#E5DDF0] dark:border-[#322C3E]">
          <p className="text-[11px] font-medium text-[#241A36] dark:text-[#F4EFFB] truncate">
            {user?.displayName || 'Administrator'}
          </p>
          <p className="text-[10px] text-[#6E6182] dark:text-[#A99CBE] truncate">
            {user?.email || user?.uid}
          </p>
        </div>
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs text-[#5E5270] dark:text-[#BFB5D1] hover:bg-[#EAE1F7] dark:hover:bg-[#262033]"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {isDark ? 'Light' : 'Dark'}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs text-[#6B4E9B] dark:text-[#C4B0EE] font-medium hover:bg-[#EAE1F7] dark:hover:bg-[#262033]"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> App
          </button>
        </div>
      </div>
    </div>
  );

  const activeTitle = ADMIN_NAV.find((n) => n.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-screen flex bg-[#FAF7F3] dark:bg-[#131019] text-[#241A36] dark:text-[#F4EFFB]">
      <aside className="hidden lg:block sticky top-0 h-screen">{sidebarNav}</aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="absolute inset-0 bg-black/45" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 h-full">{sidebarNav}</div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 border-b border-[#E5DDF0] dark:border-[#322C3E] bg-[#FAF7F3]/90 dark:bg-[#131019]/90 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg hover:bg-[#F2ECF8] dark:hover:bg-[#241E2F]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-serif-display text-lg sm:text-xl font-medium truncate">
                {activeTitle}
              </h1>
              <p className="text-[11px] text-[#6E6182] dark:text-[#A99CBE] truncate hidden sm:block">
                Server-verified RBAC · Private Vault & private chats strictly excluded
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || loadingData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FFFFFF] dark:bg-[#1C1824] text-xs font-medium hover:bg-[#F5F0FC] dark:hover:bg-[#282135] disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing || loadingData ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-5">
          {firestoreError && (
            <div className="rounded-2xl border border-[#F0D9A8] dark:border-[#5D411A] bg-[#FEF8EA] dark:bg-[#2C2012] p-4 text-xs text-[#7C4A07] dark:text-[#FCD34D] flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{firestoreError}</p>
            </div>
          )}

          {loadingData ? (
            <div className="py-20 flex flex-col items-center justify-center text-[#6E6182] dark:text-[#A99CBE]">
              <Loader2 className="w-6 h-6 animate-spin text-[#6B4E9B] dark:text-[#C4B0EE] mb-3" />
              <p className="text-xs">Loading live telemetry & public community records...</p>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <AdminOverviewTab
                  overview={overview}
                  profiles={profiles}
                  accountControls={accountControls}
                  publicJournals={publicJournals}
                  publicStories={publicStories}
                  groups={groups}
                  reports={reports}
                  firestoreStatus={firestoreStatus}
                />
              )}
              {activeTab === 'users' && (
                <AdminUsersTab
                  profiles={profiles}
                  accountControls={accountControls}
                  adminUid={user?.uid || ''}
                  adminEmail={user?.email || undefined}
                  onRefresh={loadDashboardData}
                />
              )}
              {activeTab === 'moderation' && (
                <AdminModerationTab
                  publicJournals={publicJournals}
                  publicStories={publicStories}
                  groups={groups}
                  adminUid={user?.uid || ''}
                  adminEmail={user?.email || undefined}
                  onRefresh={loadDashboardData}
                />
              )}
              {activeTab === 'reports' && (
                <AdminReportsTab
                  reports={reports}
                  adminUid={user?.uid || ''}
                  adminEmail={user?.email || undefined}
                  onRefresh={loadDashboardData}
                />
              )}
              {activeTab === 'ai' && <AdminAiTab aiMetrics={aiMetrics} />}
              {activeTab === 'media' && <AdminMediaTab mediaMetrics={mediaMetrics} />}
              {activeTab === 'system' && (
                <AdminSystemTab health={systemHealth} firestoreStatus={firestoreStatus} />
              )}
              {activeTab === 'logs' && <AdminLogsTab logs={auditLogs} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
