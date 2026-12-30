import {
  Activity,
  BookOpen,
  CloudUpload,
  Flag,
  Lock,
  ShieldCheck,
  Sparkles,
  Users,
  UserX,
  MessageSquareHeart,
  FolderKanban,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatUptime } from '../../lib/admin';
import type {
  AccountControlDoc,
  AdminOverviewMetrics,
  AdminReportDoc,
  CommunityGroup,
  PublicJournalPost,
  PublicProfile,
  StoryItem,
} from '../../types';
import { AdminCard, AdminKpi, EmptyState, StatusBadge } from './AdminShared';

interface AdminOverviewTabProps {
  overview: AdminOverviewMetrics | null;
  profiles: PublicProfile[];
  accountControls: AccountControlDoc[];
  publicJournals: PublicJournalPost[];
  publicStories: StoryItem[];
  groups: CommunityGroup[];
  reports: AdminReportDoc[];
  firestoreStatus: { connected: boolean; hasRoleDoc: boolean; latencyMs: number; error?: string } | null;
}

const PIE_COLORS = ['#6B4E9B', '#9D82C9', '#D99B26', '#C43B5A'];

export function AdminOverviewTab({
  overview,
  profiles,
  accountControls,
  publicJournals,
  publicStories,
  groups,
  reports,
  firestoreStatus,
}: AdminOverviewTabProps) {
  const suspendedCount = accountControls.filter((a) => a.status === 'suspended').length;
  const openReports = reports.filter((r) => r.status === 'open' || r.status === 'reviewing').length;
  const discoverableProfiles = profiles.filter((p) => p.isDiscoverable).length;

  const httpPieData = overview
    ? [
        { name: '2xx OK', value: overview.http.status2xx },
        { name: '3xx Redirect', value: overview.http.status3xx },
        { name: '4xx Client', value: overview.http.status4xx },
        { name: '5xx Server', value: overview.http.status5xx },
      ].filter((d) => d.value > 0)
    : [];

  return (
    <div className="space-y-6">
      {/* Privacy & Architecture Guarantee Strip */}
      <div className="rounded-2xl border border-[#DDD0F2] dark:border-[#43365E] bg-gradient-to-r from-[#F5F0FC] via-[#FBF8F3] to-[#F3EEFA] dark:from-[#231C31] dark:via-[#1C1824] dark:to-[#221A30] p-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#6B4E9B] text-white flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#241A36] dark:text-[#F4EFFB]">
              Privacy-Preserving Admin Mode (Spark Plan)
            </p>
            <p className="text-xs text-[#615475] dark:text-[#B4A7C9] mt-0.5 max-w-3xl leading-relaxed">
              Private journals, private companion conversations, personal memories, and all
              end-to-end encrypted Private Vault records remain strictly owner-only and cannot be
              viewed or decrypted here. Counts below reflect real public/community records and
              server-observed API telemetry only.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge
            label={overview?.services.geminiConfigured ? 'Gemini Ready' : 'Gemini Missing'}
            tone={overview?.services.geminiConfigured ? 'emerald' : 'rose'}
          />
          <StatusBadge
            label={overview?.services.cloudinaryConfigured ? 'Cloudinary Ready' : 'Cloudinary Missing'}
            tone={overview?.services.cloudinaryConfigured ? 'emerald' : 'amber'}
          />
          <StatusBadge
            label={
              firestoreStatus?.connected
                ? `Firestore ${firestoreStatus.latencyMs}ms`
                : 'Firestore Unchecked'
            }
            tone={firestoreStatus?.connected ? 'emerald' : 'amber'}
          />
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <AdminKpi
          label="Public Community Profiles"
          value={profiles.length}
          sublabel={`${discoverableProfiles} discoverable · opted-in`}
          icon={Users}
          tone="lavender"
        />
        <AdminKpi
          label="Suspended Accounts"
          value={suspendedCount}
          sublabel="Soft accountControls flags"
          icon={UserX}
          tone={suspendedCount > 0 ? 'rose' : 'slate'}
        />
        <AdminKpi
          label="Public Journals"
          value={publicJournals.length}
          sublabel="Private journals hidden"
          icon={BookOpen}
          tone="lavender"
        />
        <AdminKpi
          label="Open / Reviewing Reports"
          value={openReports}
          sublabel={`${reports.length} total submitted`}
          icon={Flag}
          tone={openReports > 0 ? 'amber' : 'emerald'}
        />
        <AdminKpi
          label="Public Stories & Groups"
          value={`${publicStories.length} / ${groups.length}`}
          sublabel="Public stories / circles"
          icon={MessageSquareHeart}
          tone="lavender"
        />
        <AdminKpi
          label="API Requests (Uptime)"
          value={overview ? overview.http.totalRequests : '—'}
          sublabel={overview ? `Up ${formatUptime(overview.uptimeSeconds)} · ${overview.http.avgLatencyMs}ms avg` : 'Loading...'}
          icon={Activity}
          tone="emerald"
        />
        <AdminKpi
          label="Gemini AI Requests"
          value={overview ? overview.ai.totalCalls : '—'}
          sublabel={overview ? `${overview.ai.errorRatePercent}% err · ~$${overview.ai.estimatedCostUsd.toFixed(4)} est` : 'Loading...'}
          icon={Sparkles}
          tone={overview && overview.ai.errorCalls > 0 ? 'amber' : 'lavender'}
        />
        <AdminKpi
          label="Media Signed Uploads"
          value={overview ? overview.media.signUploadOk : '—'}
          sublabel={overview ? `${overview.media.signUploadError} failures · ${overview.media.deleteOk} deletes` : 'Loading...'}
          icon={CloudUpload}
          tone={overview && overview.media.signUploadError > 0 ? 'amber' : 'emerald'}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <AdminCard
          title="Hourly Server Activity"
          subtitle="Real server-observed API, AI, and media events for this server process."
          className="xl:col-span-2"
        >
          {overview && overview.timeline.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={overview.timeline} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="admApiFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6B4E9B" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#6B4E9B" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="admAiFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2F8F6E" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#2F8F6E" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5DDF0" opacity={0.4} />
                  <XAxis dataKey="hourLabel" tick={{ fontSize: 11, fill: '#6E6182' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6E6182' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      borderColor: '#DDD0F2',
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="apiRequests"
                    name="API Requests"
                    stroke="#6B4E9B"
                    strokeWidth={2}
                    fill="url(#admApiFill)"
                  />
                  <Area
                    type="monotone"
                    dataKey="aiCalls"
                    name="AI Calls"
                    stroke="#2F8F6E"
                    strokeWidth={2}
                    fill="url(#admAiFill)"
                  />
                  <Area
                    type="monotone"
                    dataKey="mediaEvents"
                    name="Media Events"
                    stroke="#D99B26"
                    strokeWidth={1.75}
                    fillOpacity={0}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              title="No hourly telemetry yet"
              description="Metrics accumulate automatically as requests arrive during the current server process."
            />
          )}
        </AdminCard>

        <AdminCard
          title="HTTP Status Breakdown"
          subtitle="Live Express response code distribution."
        >
          {httpPieData.length > 0 ? (
            <div className="h-64 w-full flex flex-col">
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={httpPieData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={78}
                      paddingAngle={3}
                    >
                      {httpPieData.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-2 text-[11px] text-[#5E5270] dark:text-[#BFB5D1]">
                {httpPieData.map((d, idx) => (
                  <span key={d.name} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                    />
                    {d.name}: <strong className="tabular-nums">{d.value}</strong>
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <EmptyState
              title="No HTTP responses recorded yet"
              description="Status distribution appears once API traffic is observed."
            />
          )}
        </AdminCard>
      </div>

      {/* Honest Spark Plan Metric Availability Table */}
      <AdminCard
        title="Data Scope & Metric Transparency"
        subtitle="Explicitly distinguishing live measurements from intentionally unavailable private or IAM-restricted metrics."
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-[#E5DDF0] dark:border-[#322C3E] bg-[#FAF7FD] dark:bg-[#16121D] p-3.5 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#1F6F54] dark:text-[#6EE7B7] shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-[#241A36] dark:text-[#F4EFFB]">
                Live & Available
              </p>
              <p className="text-[#6E6182] dark:text-[#A99CBE] mt-1 leading-relaxed">
                Public profiles, account suspension flags, public journals/comments, public stories,
                community groups, moderation reports, immutable audit logs, Express API telemetry,
                Gemini call/latency/estimate metrics, and Cloudinary upload events.
              </p>
            </div>
          </div>
          <div className="rounded-xl border border-[#E5DDF0] dark:border-[#322C3E] bg-[#FAF7FD] dark:bg-[#16121D] p-3.5 flex items-start gap-2.5">
            <FolderKanban className="w-4 h-4 text-[#9A5B06] dark:text-[#FCD34D] shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-[#241A36] dark:text-[#F4EFFB]">
                Intentionally Unavailable
              </p>
              <p className="text-[#6E6182] dark:text-[#A99CBE] mt-1 leading-relaxed">
                Private journal/conversation totals, Private Vault contents, and raw Firebase Auth
                user emails/registration lists require either breaking user privacy or Firebase Admin
                IAM credentials (not enabled on the free Spark plan).
              </p>
            </div>
          </div>
        </div>
      </AdminCard>
    </div>
  );
}
