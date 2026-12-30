import type { Request, Response, NextFunction } from 'express';
import { getCloudinaryStatus, isCloudinaryConfigured } from './cloudinary.ts';
import { getConfiguredProjectId } from './auth.ts';
import { isGeminiConfigured } from './gemini.ts';

export interface ErrorLogEntry {
  id: string;
  timestampIso: string;
  source: 'api' | 'gemini' | 'cloudinary' | 'client';
  code: string;
  message: string;
  route: string;
  status?: number;
}

export interface AiEndpointMetric {
  endpoint: string;
  model: string;
  calls: number;
  successes: number;
  errors: number;
  avgLatencyMs: number;
  maxLatencyMs: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostUsd: number;
  lastCallIso: string | null;
}

export interface HourlyBucket {
  hourLabel: string;
  hourKey: string;
  apiRequests: number;
  apiErrors: number;
  aiCalls: number;
  aiErrors: number;
  mediaEvents: number;
}

export interface CloudinaryUsageReport {
  available: boolean;
  reason?: string;
  plan?: string;
  lastUpdated?: string;
  creditsUsage?: number;
  creditsLimit?: number;
  creditsUsedPercent?: number;
  storageBytes?: number;
  storageLimitBytes?: number;
  bandwidthBytes?: number;
  bandwidthLimitBytes?: number;
  transformations?: number;
  objects?: number;
  resources?: number;
  derivedResources?: number;
}

// Conservative rough per-1M-token USD estimates for display ONLY (explicitly labeled as estimates in UI).
const ESTIMATED_MODEL_RATES: Record<string, { inputPer1M: number; outputPer1M: number }> = {
  'gemini-helium': { inputPer1M: 0.3, outputPer1M: 2.5 },
  'gemini-3.5-transcribe': { inputPer1M: 0.5, outputPer1M: 1.5 },
  'gemini-3.8-flash-lite-tts': { inputPer1M: 0.25, outputPer1M: 1.0 },
};

function sanitizeText(raw: string, maxLen = 220): string {
  return String(raw || '')
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]')
    .replace(/(api[_-]?key|secret|token|password|signature)=([^\s&]+)/gi, '$1=[REDACTED]')
    .replace(/AIza[0-9A-Za-z_\-]{20,}/g, '[REDACTED_KEY]')
    .replace(/cloudinary:\/\/[^\s]+/gi, '[REDACTED_CLOUDINARY_URL]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function estimateTokens(chars: number): number {
  if (!Number.isFinite(chars) || chars <= 0) return 0;
  return Math.ceil(chars / 4);
}

function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const rate = ESTIMATED_MODEL_RATES[model] || { inputPer1M: 0.3, outputPer1M: 2.5 };
  return Number(
    ((inputTokens / 1_000_000) * rate.inputPer1M + (outputTokens / 1_000_000) * rate.outputPer1M).toFixed(6)
  );
}

function currentHourKey(): { hourKey: string; hourLabel: string } {
  const d = new Date();
  const hourKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}T${String(d.getUTCHours()).padStart(2, '0')}`;
  const hourLabel = `${String(d.getHours()).padStart(2, '0')}:00`;
  return { hourKey, hourLabel };
}

const startedAtIso = new Date().toISOString();
let errorSeq = 1;

// Real process-lifetime counters (never seeded with fake values)
const httpStats = {
  totalRequests: 0,
  status2xx: 0,
  status3xx: 0,
  status4xx: 0,
  status5xx: 0,
  latencySumMs: 0,
  latencyCount: 0,
};

const routeStats = new Map<
  string,
  {
    route: string;
    calls: number;
    errors: number;
    latencySumMs: number;
    lastStatus: number;
    lastSeenIso: string;
  }
>();

const aiStats = {
  totalCalls: 0,
  successCalls: 0,
  errorCalls: 0,
  totalLatencyMs: 0,
  totalInputTokensEst: 0,
  totalOutputTokensEst: 0,
  totalCostUsdEst: 0,
};

const aiByKey = new Map<
  string,
  {
    endpoint: string;
    model: string;
    calls: number;
    successes: number;
    errors: number;
    latencySumMs: number;
    maxLatencyMs: number;
    inputTokensEst: number;
    outputTokensEst: number;
    costUsdEst: number;
    lastCallIso: string | null;
  }
>();

const mediaStats = {
  signUploadOk: 0,
  signUploadError: 0,
  deleteOk: 0,
  deleteError: 0,
  statusChecks: 0,
  byType: {
    photo: 0,
    video: 0,
    audio: 0,
    vault: 0,
  } as Record<string, number>,
};

const hourlyBuckets = new Map<string, HourlyBucket>();
const recentErrors: ErrorLogEntry[] = [];
const recentApiFailures: ErrorLogEntry[] = [];

function touchBucket(): HourlyBucket {
  const { hourKey, hourLabel } = currentHourKey();
  let b = hourlyBuckets.get(hourKey);
  if (!b) {
    b = {
      hourKey,
      hourLabel,
      apiRequests: 0,
      apiErrors: 0,
      aiCalls: 0,
      aiErrors: 0,
      mediaEvents: 0,
    };
    hourlyBuckets.set(hourKey, b);
    if (hourlyBuckets.size > 48) {
      const oldest = hourlyBuckets.keys().next().value;
      if (oldest) hourlyBuckets.delete(oldest);
    }
  }
  return b;
}

function pushRing<T>(arr: T[], entry: T, maxSize: number) {
  arr.unshift(entry);
  if (arr.length > maxSize) {
    arr.length = maxSize;
  }
}

export function recordAppError(params: {
  source: ErrorLogEntry['source'];
  code: string;
  message: string;
  route: string;
  status?: number;
}): void {
  const entry: ErrorLogEntry = {
    id: `err_${errorSeq++}_${Date.now()}`,
    timestampIso: new Date().toISOString(),
    source: params.source,
    code: sanitizeText(params.code || 'ERROR', 48),
    message: sanitizeText(params.message || 'Unexpected error', 240),
    route: sanitizeText(params.route || 'unknown', 120),
    status: params.status,
  };
  pushRing(recentErrors, entry, 40);
  if (params.source === 'api') {
    pushRing(recentApiFailures, entry, 30);
  }
}

export function recordAiCall(params: {
  endpoint: string;
  model: string;
  latencyMs: number;
  ok: boolean;
  errorCode?: string;
  errorMessage?: string;
  inputChars?: number;
  outputChars?: number;
}): void {
  const safeLatency = Math.max(0, Math.round(params.latencyMs));
  const inputTokensEst = estimateTokens(params.inputChars || 0);
  const outputTokensEst = estimateTokens(params.outputChars || 0);
  const costUsdEst = estimateCostUsd(params.model, inputTokensEst, outputTokensEst);
  const nowIso = new Date().toISOString();

  aiStats.totalCalls += 1;
  aiStats.totalLatencyMs += safeLatency;
  aiStats.totalInputTokensEst += inputTokensEst;
  aiStats.totalOutputTokensEst += outputTokensEst;
  aiStats.totalCostUsdEst = Number((aiStats.totalCostUsdEst + costUsdEst).toFixed(6));

  const bucket = touchBucket();
  bucket.aiCalls += 1;

  if (params.ok) {
    aiStats.successCalls += 1;
  } else {
    aiStats.errorCalls += 1;
    bucket.aiErrors += 1;
    recordAppError({
      source: 'gemini',
      code: params.errorCode || 'GEMINI_ERROR',
      message: params.errorMessage || 'Gemini request failed.',
      route: params.endpoint,
    });
  }

  const key = `${params.endpoint}::${params.model}`;
  let row = aiByKey.get(key);
  if (!row) {
    row = {
      endpoint: params.endpoint,
      model: params.model,
      calls: 0,
      successes: 0,
      errors: 0,
      latencySumMs: 0,
      maxLatencyMs: 0,
      inputTokensEst: 0,
      outputTokensEst: 0,
      costUsdEst: 0,
      lastCallIso: null,
    };
    aiByKey.set(key, row);
  }
  row.calls += 1;
  if (params.ok) row.successes += 1;
  else row.errors += 1;
  row.latencySumMs += safeLatency;
  if (safeLatency > row.maxLatencyMs) row.maxLatencyMs = safeLatency;
  row.inputTokensEst += inputTokensEst;
  row.outputTokensEst += outputTokensEst;
  row.costUsdEst = Number((row.costUsdEst + costUsdEst).toFixed(6));
  row.lastCallIso = nowIso;
}

export function recordMediaEvent(params: {
  action: 'sign_upload' | 'delete' | 'status_check';
  mediaType?: string;
  ok: boolean;
  errorMessage?: string;
}): void {
  const bucket = touchBucket();
  if (params.action === 'status_check') {
    mediaStats.statusChecks += 1;
    return;
  }
  bucket.mediaEvents += 1;
  if (params.action === 'sign_upload') {
    if (params.ok) {
      mediaStats.signUploadOk += 1;
      const t = params.mediaType && params.mediaType in mediaStats.byType ? params.mediaType : 'photo';
      mediaStats.byType[t] = (mediaStats.byType[t] || 0) + 1;
    } else {
      mediaStats.signUploadError += 1;
      recordAppError({
        source: 'cloudinary',
        code: 'SIGN_UPLOAD_FAILED',
        message: params.errorMessage || 'Could not sign Cloudinary upload.',
        route: '/api/media/sign-upload',
      });
    }
  } else if (params.action === 'delete') {
    if (params.ok) {
      mediaStats.deleteOk += 1;
    } else {
      mediaStats.deleteError += 1;
      recordAppError({
        source: 'cloudinary',
        code: 'MEDIA_DELETE_FAILED',
        message: params.errorMessage || 'Could not delete Cloudinary asset.',
        route: '/api/media/delete',
      });
    }
  }
}

/**
 * Lightweight Express middleware recording HTTP counts, status buckets, and latency.
 * Never logs request bodies, headers, tokens, query parameters, or private data.
 */
export function apiTelemetryMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  const routePath = (req.path || '/').split('?')[0].slice(0, 120);

  // Skip self-polling noise on system-health endpoint
  if (routePath === '/admin/system-health') {
    next();
    return;
  }

  res.on('finish', () => {
    const latencyMs = Math.max(0, Date.now() - start);
    const status = res.statusCode;

    httpStats.totalRequests += 1;
    httpStats.latencySumMs += latencyMs;
    httpStats.latencyCount += 1;

    const bucket = touchBucket();
    bucket.apiRequests += 1;

    if (status >= 200 && status < 300) httpStats.status2xx += 1;
    else if (status >= 300 && status < 400) httpStats.status3xx += 1;
    else if (status >= 400 && status < 500) {
      httpStats.status4xx += 1;
      if (status !== 401 && status !== 403 && status !== 404) {
        bucket.apiErrors += 1;
      }
    } else if (status >= 500) {
      httpStats.status5xx += 1;
      bucket.apiErrors += 1;
      recordAppError({
        source: 'api',
        code: `HTTP_${status}`,
        message: `${req.method} /api${routePath} responded with HTTP ${status}`,
        route: `/api${routePath}`,
        status,
      });
    }

    const rKey = `${req.method} /api${routePath}`;
    let rs = routeStats.get(rKey);
    if (!rs) {
      if (routeStats.size >= 80) return;
      rs = {
        route: rKey,
        calls: 0,
        errors: 0,
        latencySumMs: 0,
        lastStatus: status,
        lastSeenIso: new Date().toISOString(),
      };
      routeStats.set(rKey, rs);
    }
    rs.calls += 1;
    if (status >= 400) rs.errors += 1;
    rs.latencySumMs += latencyMs;
    rs.lastStatus = status;
    rs.lastSeenIso = new Date().toISOString();
  });

  next();
}

let usageCache: { expiresAt: number; data: CloudinaryUsageReport } | null = null;

function cleanCloudinaryCred(raw: string | undefined, keyName: string): string {
  let val = (raw || '').trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1).trim();
  }
  const prefix = `${keyName}=`;
  if (val.startsWith(prefix)) {
    val = val.slice(prefix.length).trim();
  }
  return val;
}

/**
 * Fetches live Cloudinary account usage via server-side Basic auth when configured.
 * Gracefully reports unavailable when credentials are missing or the plan restricts usage API.
 */
export async function fetchCloudinaryUsage(): Promise<CloudinaryUsageReport> {
  if (usageCache && Date.now() < usageCache.expiresAt) {
    return usageCache.data;
  }

  const status = getCloudinaryStatus();
  if (!status.configured) {
    return {
      available: false,
      reason: `Cloudinary is not fully configured (${status.missingKeys.join(', ') || 'check env secrets'}).`,
    };
  }

  let cloudName = cleanCloudinaryCred(process.env.CLOUDINARY_CLOUD_NAME, 'CLOUDINARY_CLOUD_NAME');
  let apiKey = cleanCloudinaryCred(process.env.CLOUDINARY_API_KEY, 'CLOUDINARY_API_KEY');
  let apiSecret = cleanCloudinaryCred(process.env.CLOUDINARY_API_SECRET, 'CLOUDINARY_API_SECRET');

  if ((!cloudName || !apiKey || !apiSecret) && process.env.CLOUDINARY_URL) {
    try {
      const parsed = new URL(cleanCloudinaryCred(process.env.CLOUDINARY_URL, 'CLOUDINARY_URL'));
      cloudName = cloudName || decodeURIComponent(parsed.hostname || '');
      apiKey = apiKey || decodeURIComponent(parsed.username || '');
      apiSecret = apiSecret || decodeURIComponent(parsed.password || '');
    } catch {
      // handled below
    }
  }

  if (!cloudName || !apiKey || !apiSecret) {
    return { available: false, reason: 'Cloudinary credentials are incomplete.' };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const authHeader = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`;
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/usage`,
      {
        headers: { Authorization: authHeader },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);

    if (!res.ok) {
      const report: CloudinaryUsageReport = {
        available: false,
        reason: `Cloudinary Usage API returned HTTP ${res.status} (account plan or API key permissions may restrict usage queries).`,
      };
      usageCache = { expiresAt: Date.now() + 60_000, data: report };
      return report;
    }

    const raw = (await res.json()) as {
      plan?: string;
      last_updated?: string;
      credits?: { usage?: number; limit?: number; used_percent?: number };
      storage?: { usage?: number; limit?: number };
      bandwidth?: { usage?: number; limit?: number };
      transformations?: { usage?: number };
      objects?: { usage?: number };
      resources?: number;
      derived_resources?: number;
    };

    const report: CloudinaryUsageReport = {
      available: true,
      plan: raw.plan || 'Free',
      lastUpdated: raw.last_updated || undefined,
      creditsUsage: typeof raw.credits?.usage === 'number' ? raw.credits.usage : undefined,
      creditsLimit: typeof raw.credits?.limit === 'number' ? raw.credits.limit : undefined,
      creditsUsedPercent:
        typeof raw.credits?.used_percent === 'number' ? raw.credits.used_percent : undefined,
      storageBytes: typeof raw.storage?.usage === 'number' ? raw.storage.usage : undefined,
      storageLimitBytes: typeof raw.storage?.limit === 'number' ? raw.storage.limit : undefined,
      bandwidthBytes: typeof raw.bandwidth?.usage === 'number' ? raw.bandwidth.usage : undefined,
      bandwidthLimitBytes:
        typeof raw.bandwidth?.limit === 'number' ? raw.bandwidth.limit : undefined,
      transformations:
        typeof raw.transformations?.usage === 'number' ? raw.transformations.usage : undefined,
      objects: typeof raw.objects?.usage === 'number' ? raw.objects.usage : undefined,
      resources: typeof raw.resources === 'number' ? raw.resources : undefined,
      derivedResources:
        typeof raw.derived_resources === 'number' ? raw.derived_resources : undefined,
    };
    usageCache = { expiresAt: Date.now() + 120_000, data: report };
    return report;
  } catch (err) {
    const report: CloudinaryUsageReport = {
      available: false,
      reason: sanitizeText(
        err instanceof Error ? err.message : 'Unable to reach Cloudinary Usage API.',
        160
      ),
    };
    usageCache = { expiresAt: Date.now() + 60_000, data: report };
    return report;
  }
}

export function getTelemetrySnapshot() {
  const mem = process.memoryUsage();
  const avgLatencyMs =
    httpStats.latencyCount > 0
      ? Math.round(httpStats.latencySumMs / httpStats.latencyCount)
      : 0;
  const aiAvgLatencyMs =
    aiStats.totalCalls > 0 ? Math.round(aiStats.totalLatencyMs / aiStats.totalCalls) : 0;

  const endpoints: AiEndpointMetric[] = Array.from(aiByKey.values())
    .map((r) => ({
      endpoint: r.endpoint,
      model: r.model,
      calls: r.calls,
      successes: r.successes,
      errors: r.errors,
      avgLatencyMs: r.calls > 0 ? Math.round(r.latencySumMs / r.calls) : 0,
      maxLatencyMs: r.maxLatencyMs,
      estimatedInputTokens: r.inputTokensEst,
      estimatedOutputTokens: r.outputTokensEst,
      estimatedCostUsd: r.costUsdEst,
      lastCallIso: r.lastCallIso,
    }))
    .sort((a, b) => b.calls - a.calls);

  const routes = Array.from(routeStats.values())
    .map((r) => ({
      route: r.route,
      calls: r.calls,
      errors: r.errors,
      avgLatencyMs: r.calls > 0 ? Math.round(r.latencySumMs / r.calls) : 0,
      lastStatus: r.lastStatus,
      lastSeenIso: r.lastSeenIso,
    }))
    .sort((a, b) => b.calls - a.calls)
    .slice(0, 25);

  const timeline = Array.from(hourlyBuckets.values())
    .sort((a, b) => a.hourKey.localeCompare(b.hourKey))
    .slice(-24);

  return {
    startedAtIso,
    uptimeSeconds: Math.floor(process.uptime()),
    nodeVersion: process.version,
    memory: {
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      externalBytes: mem.external,
    },
    services: {
      geminiConfigured: isGeminiConfigured(),
      cloudinaryConfigured: isCloudinaryConfigured(),
      cloudinaryWarnings: getCloudinaryStatus().warnings || [],
      firebaseProjectId: getConfiguredProjectId(),
      sparkPlanMode: true,
    },
    http: {
      totalRequests: httpStats.totalRequests,
      status2xx: httpStats.status2xx,
      status3xx: httpStats.status3xx,
      status4xx: httpStats.status4xx,
      status5xx: httpStats.status5xx,
      avgLatencyMs,
    },
    ai: {
      totalCalls: aiStats.totalCalls,
      successCalls: aiStats.successCalls,
      errorCalls: aiStats.errorCalls,
      errorRatePercent:
        aiStats.totalCalls > 0
          ? Number(((aiStats.errorCalls / aiStats.totalCalls) * 100).toFixed(1))
          : 0,
      avgLatencyMs: aiAvgLatencyMs,
      estimatedInputTokens: aiStats.totalInputTokensEst,
      estimatedOutputTokens: aiStats.totalOutputTokensEst,
      estimatedCostUsd: aiStats.totalCostUsdEst,
      costIsEstimate: true,
      endpoints,
      recentErrors: recentErrors.filter((e) => e.source === 'gemini').slice(0, 20),
    },
    media: {
      signUploadOk: mediaStats.signUploadOk,
      signUploadError: mediaStats.signUploadError,
      deleteOk: mediaStats.deleteOk,
      deleteError: mediaStats.deleteError,
      statusChecks: mediaStats.statusChecks,
      byType: { ...mediaStats.byType },
      recentErrors: recentErrors.filter((e) => e.source === 'cloudinary').slice(0, 20),
    },
    routes,
    timeline,
    recentApiFailures,
    recentErrors,
  };
}
