import { AlertTriangle, Clock, DollarSign, Sparkles, Zap } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatAdminDate, formatUptime } from '../../lib/admin';
import type { AdminAiMetrics } from '../../types';
import { AdminCard, AdminKpi, EmptyState, StatusBadge } from './AdminShared';

export function AdminAiTab({ aiMetrics }: { aiMetrics: AdminAiMetrics | null }) {
  if (!aiMetrics) {
    return (
      <EmptyState
        title="AI telemetry unavailable"
        description="Unable to load Gemini monitoring metrics from the server right now."
      />
    );
  }

  const endpointChartData = aiMetrics.endpoints.slice(0, 8).map((e) => ({
    name: e.endpoint.replace('/api/ai/', ''),
    calls: e.calls,
    errors: e.errors,
    latency: e.avgLatencyMs,
  }));

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#DDD0F2] dark:border-[#43365E] bg-[#F5F0FC] dark:bg-[#231C31] p-3.5 text-xs text-[#544370] dark:text-[#C5B5E0] flex flex-wrap items-center justify-between gap-2">
        <p className="leading-relaxed max-w-3xl">{aiMetrics.note}</p>
        <StatusBadge
          label={aiMetrics.geminiConfigured ? 'GEMINI_API_KEY Active' : 'GEMINI_API_KEY Missing'}
          tone={aiMetrics.geminiConfigured ? 'emerald' : 'rose'}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <AdminKpi
          label="Total Gemini Calls"
          value={aiMetrics.totalCalls}
          sublabel={`${aiMetrics.successCalls} ok · up ${formatUptime(aiMetrics.uptimeSeconds)}`}
          icon={Sparkles}
          tone="lavender"
        />
        <AdminKpi
          label="Error Rate"
          value={`${aiMetrics.errorRatePercent}%`}
          sublabel={`${aiMetrics.errorCalls} failed requests`}
          icon={AlertTriangle}
          tone={aiMetrics.errorCalls > 0 ? 'rose' : 'emerald'}
        />
        <AdminKpi
          label="Avg Latency"
          value={`${aiMetrics.avgLatencyMs} ms`}
          sublabel="Server-observed roundtrip"
          icon={Clock}
          tone="slate"
        />
        <AdminKpi
          label="Est. Cost (Process)"
          value={`$${aiMetrics.estimatedCostUsd.toFixed(5)}`}
          sublabel={`~${(aiMetrics.estimatedInputTokens + aiMetrics.estimatedOutputTokens).toLocaleString()} est. tokens`}
          icon={DollarSign}
          tone="amber"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <AdminCard
          title="Calls by Endpoint"
          subtitle="Live request counts observed across Gemini routes."
        >
          {endpointChartData.length === 0 ? (
            <EmptyState
              title="No AI calls recorded yet"
              description="Interact with Companion, Journal generation, TTS, or AI Buddy to populate live metrics."
            />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={endpointChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5DDF0" opacity={0.4} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#6E6182' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6E6182' }} />
                  <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="calls" name="Calls" fill="#6B4E9B" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="errors" name="Errors" fill="#C43B5A" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </AdminCard>

        <AdminCard
          title="Average Latency (ms)"
          subtitle="Response time per endpoint (including streaming completion)."
        >
          {endpointChartData.length === 0 ? (
            <EmptyState
              title="No latency samples yet"
              description="Latency bars appear after the first completed Gemini request."
            />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={endpointChartData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5DDF0" opacity={0.4} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#6E6182' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6E6182' }} />
                  <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="latency" name="Avg Latency (ms)" fill="#2F8F6E" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </AdminCard>
      </div>

      <AdminCard
        title="Endpoint & Model Breakdown"
        subtitle="Estimated token counts & costs are computed from character length (approximate)."
      >
        {aiMetrics.endpoints.length === 0 ? (
          <EmptyState
            title="No endpoint activity yet"
            description="Detailed per-model statistics populate automatically during live usage."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#EAE3F2] dark:border-[#322C3E] text-[#6E6182] dark:text-[#A99CBE]">
                  <th className="pb-2.5 font-medium pr-3">Endpoint</th>
                  <th className="pb-2.5 font-medium pr-3">Model</th>
                  <th className="pb-2.5 font-medium pr-3">Calls</th>
                  <th className="pb-2.5 font-medium pr-3">Errors</th>
                  <th className="pb-2.5 font-medium pr-3">Avg / Max ms</th>
                  <th className="pb-2.5 font-medium pr-3">Est. Tokens</th>
                  <th className="pb-2.5 font-medium text-right">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBF6] dark:divide-[#2A2435]">
                {aiMetrics.endpoints.map((ep) => (
                  <tr key={`${ep.endpoint}-${ep.model}`}>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#241A36] dark:text-[#F4EFFB]">
                      {ep.endpoint}
                    </td>
                    <td className="py-2.5 pr-3">
                      <StatusBadge label={ep.model} tone="lavender" />
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">{ep.calls}</td>
                    <td className="py-2.5 pr-3 tabular-nums text-[#A21D3C] dark:text-[#FDA4AF]">
                      {ep.errors}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      {ep.avgLatencyMs} / {ep.maxLatencyMs}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      ~{(ep.estimatedInputTokens + ep.estimatedOutputTokens).toLocaleString()}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      ~${ep.estimatedCostUsd.toFixed(5)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminCard>

      <AdminCard
        title="Recent Sanitized AI Errors"
        subtitle="Prompts, messages, and API keys are strictly stripped."
      >
        {aiMetrics.recentErrors.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-[#1F6F54] dark:text-[#6EE7B7]">
            <Zap className="w-4 h-4" /> No Gemini API errors recorded during this server session.
          </div>
        ) : (
          <div className="space-y-2">
            {aiMetrics.recentErrors.map((err) => (
              <div
                key={err.id}
                className="rounded-xl border border-[#F7C2CC] dark:border-[#632638] bg-[#FDECEF]/70 dark:bg-[#3A1923]/50 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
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
