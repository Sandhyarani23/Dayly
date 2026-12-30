import { AlertTriangle, CloudUpload, Database, HardDrive, Trash2 } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatAdminDate, formatBytes } from '../../lib/admin';
import type { AdminMediaMetrics } from '../../types';
import { AdminCard, AdminKpi, EmptyState, StatusBadge } from './AdminShared';

const TYPE_COLORS = ['#6B4E9B', '#2F8F6E', '#D99B26', '#4E6B9B'];

export function AdminMediaTab({ mediaMetrics }: { mediaMetrics: AdminMediaMetrics | null }) {
  if (!mediaMetrics) {
    return (
      <EmptyState
        title="Media telemetry unavailable"
        description="Unable to load Cloudinary metrics from the server right now."
      />
    );
  }

  const byTypeData = Object.entries(mediaMetrics.events.byType)
    .filter(([, count]) => count > 0)
    .map(([name, value]) => ({ name, value }));

  const usage = mediaMetrics.usage;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5DDF0] dark:border-[#322C3E] bg-[#FFFFFF] dark:bg-[#1C1824] p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            label={mediaMetrics.cloudinaryConfigured ? 'Cloudinary Connected' : 'Not Configured'}
            tone={mediaMetrics.cloudinaryConfigured ? 'emerald' : 'rose'}
          />
          {usage.available && usage.plan && (
            <StatusBadge label={`Plan: ${usage.plan}`} tone="lavender" />
          )}
        </div>
        {mediaMetrics.cloudinaryWarnings.length > 0 && (
          <p className="text-[#9A5B06] dark:text-[#FCD34D]">
            {mediaMetrics.cloudinaryWarnings.join(' · ')}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <AdminKpi
          label="Signed Uploads (Session)"
          value={mediaMetrics.events.signUploadOk}
          sublabel={`${mediaMetrics.events.statusChecks} status probes`}
          icon={CloudUpload}
          tone="lavender"
        />
        <AdminKpi
          label="Upload Failures"
          value={mediaMetrics.events.signUploadError}
          sublabel="Server sign errors"
          icon={AlertTriangle}
          tone={mediaMetrics.events.signUploadError > 0 ? 'rose' : 'emerald'}
        />
        <AdminKpi
          label="Assets Deleted"
          value={mediaMetrics.events.deleteOk}
          sublabel={`${mediaMetrics.events.deleteError} failed deletes`}
          icon={Trash2}
          tone="slate"
        />
        <AdminKpi
          label="Cloud Storage Used"
          value={usage.available ? formatBytes(usage.storageBytes) : 'Unavailable'}
          sublabel={
            usage.available && usage.storageLimitBytes
              ? `Limit: ${formatBytes(usage.storageLimitBytes)}`
              : usage.available
                ? `${usage.resources ?? '—'} stored resources`
                : 'See usage API note'
          }
          icon={HardDrive}
          tone={usage.available ? 'emerald' : 'amber'}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <AdminCard
          title="Uploads by Resource Kind"
          subtitle="Includes encrypted 'vault' raw blobs (filenames & contents remain hidden)."
        >
          {byTypeData.length === 0 ? (
            <EmptyState
              title="No upload events this session"
              description="Breakdown populates as users request signed Cloudinary uploads."
            />
          ) : (
            <div className="h-60 w-full flex flex-col">
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={byTypeData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
                    >
                      {byTypeData.map((entry, idx) => (
                        <Cell key={entry.name} fill={TYPE_COLORS[idx % TYPE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap justify-center gap-3 text-[11px]">
                {byTypeData.map((d, idx) => (
                  <span key={d.name} className="inline-flex items-center gap-1.5 capitalize">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: TYPE_COLORS[idx % TYPE_COLORS.length] }}
                    />
                    {d.name}: <strong className="tabular-nums">{d.value}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </AdminCard>

        <AdminCard
          title="Cloudinary Account Usage API"
          subtitle="Queried securely on the server using Basic auth (keys never sent to browser)."
        >
          {usage.available ? (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#FAF7FD] dark:bg-[#16121D] border border-[#EAE3F2] dark:border-[#322C3E] p-3">
                <p className="text-[#7D7091]">Bandwidth Used</p>
                <p className="text-base font-semibold text-[#241A36] dark:text-[#F4EFFB] mt-1 tabular-nums">
                  {formatBytes(usage.bandwidthBytes)}
                </p>
                {usage.bandwidthLimitBytes !== undefined && (
                  <p className="text-[11px] text-[#7D7091] mt-0.5">
                    of {formatBytes(usage.bandwidthLimitBytes)}
                  </p>
                )}
              </div>
              <div className="rounded-xl bg-[#FAF7FD] dark:bg-[#16121D] border border-[#EAE3F2] dark:border-[#322C3E] p-3">
                <p className="text-[#7D7091]">Credits Usage</p>
                <p className="text-base font-semibold text-[#241A36] dark:text-[#F4EFFB] mt-1 tabular-nums">
                  {usage.creditsUsage !== undefined ? usage.creditsUsage.toFixed(2) : '—'}
                </p>
                {usage.creditsUsedPercent !== undefined && (
                  <p className="text-[11px] text-[#7D7091] mt-0.5">
                    {usage.creditsUsedPercent.toFixed(1)}% of {usage.creditsLimit ?? 'plan'}
                  </p>
                )}
              </div>
              <div className="rounded-xl bg-[#FAF7FD] dark:bg-[#16121D] border border-[#EAE3F2] dark:border-[#322C3E] p-3">
                <p className="text-[#7D7091]">Transformations</p>
                <p className="text-base font-semibold text-[#241A36] dark:text-[#F4EFFB] mt-1 tabular-nums">
                  {usage.transformations ?? '—'}
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF7FD] dark:bg-[#16121D] border border-[#EAE3F2] dark:border-[#322C3E] p-3">
                <p className="text-[#7D7091]">Stored Objects</p>
                <p className="text-base font-semibold text-[#241A36] dark:text-[#F4EFFB] mt-1 tabular-nums">
                  {usage.objects ?? usage.resources ?? '—'}
                </p>
              </div>
              {usage.lastUpdated && (
                <p className="col-span-2 text-[11px] text-[#7D7091]">
                  Cloudinary snapshot updated: {usage.lastUpdated}
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-[#F0D9A8] dark:border-[#5D411A] bg-[#FEF8EA] dark:bg-[#2C2012] p-4 text-xs text-[#7C4A07] dark:text-[#FCD34D] flex items-start gap-2.5">
              <Database className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Live Cloudinary Usage API unavailable</p>
                <p className="mt-1 leading-relaxed">{usage.reason}</p>
              </div>
            </div>
          )}
        </AdminCard>
      </div>

      <AdminCard
        title="Recent Media Operation Errors"
        subtitle="Sanitized upload/delete errors recorded by Express."
      >
        {mediaMetrics.events.recentErrors.length === 0 ? (
          <p className="text-xs text-[#1F6F54] dark:text-[#6EE7B7]">
            No Cloudinary errors recorded during this server session.
          </p>
        ) : (
          <div className="space-y-2">
            {mediaMetrics.events.recentErrors.map((err) => (
              <div
                key={err.id}
                className="rounded-xl border border-[#F7C2CC] dark:border-[#632638] bg-[#FDECEF]/70 dark:bg-[#3A1923]/50 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-medium text-[#961935] dark:text-[#FDA4AF]">
                    {err.code} · {err.route}
                  </span>
                  <span className="text-[11px] text-[#7D7091]">
                    {formatAdminDate(err.timestampIso)}
                  </span>
                </div>
                <p className="text-[#5E3040] dark:text-[#F8CFD7] mt-1">{err.message}</p>
              </div>
            ))}
          </div>
        )}
      </AdminCard>
    </div>
  );
}
