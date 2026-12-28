import crypto from 'crypto';

export type MediaKind = 'photo' | 'video' | 'audio' | 'vault';
export type CloudinaryResourceType = 'image' | 'video' | 'raw';

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function cleanEnvValue(raw: string | undefined, keyName: string): string {
  let val = stripWrappingQuotes(raw || '');
  const prefix = `${keyName}=`;
  if (val.startsWith(prefix)) {
    val = stripWrappingQuotes(val.slice(prefix.length));
  }
  return val;
}

function parseCloudinaryUrl(rawUrl: string | undefined): {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
} {
  const cleaned = cleanEnvValue(rawUrl, 'CLOUDINARY_URL');
  if (!cleaned || !cleaned.toLowerCase().startsWith('cloudinary://')) {
    return { cloudName: '', apiKey: '', apiSecret: '' };
  }
  try {
    const parsed = new URL(cleaned);
    return {
      cloudName: decodeURIComponent(parsed.hostname || '').trim(),
      apiKey: decodeURIComponent(parsed.username || '').trim(),
      apiSecret: decodeURIComponent(parsed.password || '').trim(),
    };
  } catch {
    return { cloudName: '', apiKey: '', apiSecret: '' };
  }
}

function sanitizeRootFolder(raw: string | undefined): {
  folder: string;
  warning?: string;
} {
  const cleaned = cleanEnvValue(raw, 'CLOUDINARY_UPLOAD_FOLDER');
  if (!cleaned) return { folder: 'solis' };

  // Never let a pasted CLOUDINARY_URL or credential string leak into public folder paths/URLs.
  if (
    /cloudinary:\/\//i.test(cleaned) ||
    /CLOUDINARY_URL/i.test(cleaned) ||
    cleaned.includes('@') ||
    cleaned.includes(':') ||
    cleaned.includes('=')
  ) {
    return {
      folder: 'solis',
      warning:
        'CLOUDINARY_UPLOAD_FOLDER appears to contain a URL or credentials instead of a simple folder name; using "solis" safely.',
    };
  }

  const sanitized = cleaned.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return { folder: sanitized || 'solis' };
}

function getConfig() {
  const fromUrl = parseCloudinaryUrl(process.env.CLOUDINARY_URL);
  const cloudName = cleanEnvValue(process.env.CLOUDINARY_CLOUD_NAME, 'CLOUDINARY_CLOUD_NAME') || fromUrl.cloudName;
  const apiKey = cleanEnvValue(process.env.CLOUDINARY_API_KEY, 'CLOUDINARY_API_KEY') || fromUrl.apiKey;
  const apiSecret = cleanEnvValue(process.env.CLOUDINARY_API_SECRET, 'CLOUDINARY_API_SECRET') || fromUrl.apiSecret;
  const { folder: rootFolder, warning: folderWarning } = sanitizeRootFolder(
    process.env.CLOUDINARY_UPLOAD_FOLDER
  );

  const issues: string[] = [];
  if (cloudName && (/[\/@:\s=]/.test(cloudName) || /cloudinary:\/\//i.test(cloudName))) {
    issues.push('CLOUDINARY_CLOUD_NAME must be only your cloud name (no URL, quotes, or spaces).');
  }
  if (apiKey && (/[\/@:\s=]/.test(apiKey) || /cloudinary:\/\//i.test(apiKey))) {
    issues.push('CLOUDINARY_API_KEY must be only your API key (no URL, quotes, or spaces).');
  }
  if (apiSecret && (/[\/@:\s=]/.test(apiSecret) || /cloudinary:\/\//i.test(apiSecret))) {
    issues.push('CLOUDINARY_API_SECRET must be only your API secret (no URL, quotes, or spaces).');
  }

  return { cloudName, apiKey, apiSecret, rootFolder, issues, folderWarning };
}

export function getCloudinaryStatus(): {
  configured: boolean;
  provider: 'cloudinary';
  missingKeys: string[];
  warnings?: string[];
} {
  const { cloudName, apiKey, apiSecret, issues, folderWarning } = getConfig();
  const missingKeys: string[] = [];
  if (!cloudName) missingKeys.push('CLOUDINARY_CLOUD_NAME');
  if (!apiKey) missingKeys.push('CLOUDINARY_API_KEY');
  if (!apiSecret) missingKeys.push('CLOUDINARY_API_SECRET');
  const warnings = [...issues, ...(folderWarning ? [folderWarning] : [])];
  return {
    configured: missingKeys.length === 0 && issues.length === 0,
    provider: 'cloudinary',
    missingKeys,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

export function isCloudinaryConfigured(): boolean {
  return getCloudinaryStatus().configured;
}

export function mediaKindToResourceType(kind: MediaKind): CloudinaryResourceType {
  if (kind === 'photo') return 'image';
  if (kind === 'vault') return 'raw';
  // Cloudinary serves both video and audio under resource_type "video" with streaming & duration metadata.
  return 'video';
}

export function buildUserMediaFolder(uid: string, kind: MediaKind): string {
  if (!ID_PATTERN.test(uid)) {
    throw new Error('Invalid user identifier.');
  }
  const { rootFolder } = getConfig();
  return `${rootFolder}/${uid}/${kind}`;
}

export function getUserPublicIdPrefix(uid: string): string {
  if (!ID_PATTERN.test(uid)) {
    throw new Error('Invalid user identifier.');
  }
  const { rootFolder } = getConfig();
  return `${rootFolder}/${uid}/`;
}

/**
 * Generates Cloudinary SHA-1 signature for signed upload/destroy requests.
 * API secret never leaves the server.
 */
export function signCloudinaryParams(
  params: Record<string, string | number | boolean | undefined>,
  apiSecret: string
): string {
  const payload = Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== '')
    .sort()
    .map((key) => `${key}=${String(params[key])}`)
    .join('&');
  return crypto
    .createHash('sha1')
    .update(`${payload}${apiSecret}`)
    .digest('hex');
}

export interface SignedUploadPayload {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  fullPublicId: string;
  resourceType: CloudinaryResourceType;
  overwrite: string;
  uploadUrl: string;
}

export function createSignedUploadPayload(params: {
  uid: string;
  mediaId: string;
  mediaType: MediaKind;
}): SignedUploadPayload {
  const { cloudName, apiKey, apiSecret, issues } = getConfig();
  if (!cloudName || !apiKey || !apiSecret) {
    const missing = getCloudinaryStatus().missingKeys.join(', ');
    throw new Error(
      `Cloudinary is not configured on the server. Missing environment variable(s): ${missing}.`
    );
  }
  if (issues.length > 0) {
    throw new Error(issues.join(' '));
  }
  if (!ID_PATTERN.test(params.uid) || !ID_PATTERN.test(params.mediaId)) {
    throw new Error('Invalid user or media identifier.');
  }

  const resourceType = mediaKindToResourceType(params.mediaType);
  const folder = buildUserMediaFolder(params.uid, params.mediaType);
  const publicId = params.mediaId;
  const timestamp = Math.floor(Date.now() / 1000);
  const overwrite = 'true';

  const toSign = {
    folder,
    overwrite,
    public_id: publicId,
    timestamp,
  };
  const signature = signCloudinaryParams(toSign, apiSecret);

  return {
    cloudName,
    apiKey,
    timestamp,
    signature,
    folder,
    publicId,
    fullPublicId: `${folder}/${publicId}`,
    resourceType,
    overwrite,
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`,
  };
}

export async function destroyCloudinaryAsset(params: {
  uid: string;
  publicId: string;
  resourceType: CloudinaryResourceType;
}): Promise<{ result: string }> {
  const { cloudName, apiKey, apiSecret, issues } = getConfig();
  if (!cloudName || !apiKey || !apiSecret) {
    const missing = getCloudinaryStatus().missingKeys.join(', ');
    throw new Error(
      `Cloudinary is not configured on the server. Missing environment variable(s): ${missing}.`
    );
  }
  if (issues.length > 0) {
    throw new Error(issues.join(' '));
  }

  const requiredPrefix = getUserPublicIdPrefix(params.uid);
  if (
    !params.publicId ||
    params.publicId.includes('..') ||
    !params.publicId.startsWith(requiredPrefix)
  ) {
    const err = new Error('Forbidden: You can only delete media that belongs to your own account.');
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const invalidate = 'true';
  const signature = signCloudinaryParams(
    {
      invalidate,
      public_id: params.publicId,
      timestamp,
    },
    apiSecret
  );

  const form = new URLSearchParams({
    public_id: params.publicId,
    timestamp: String(timestamp),
    invalidate,
    api_key: apiKey,
    signature,
  });

  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${params.resourceType}/destroy`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });

  const data = (await response.json().catch(() => ({}))) as {
    result?: string;
    error?: { message?: string };
  };

  if (!response.ok) {
    throw new Error(data.error?.message || `Cloudinary deletion failed (${response.status}).`);
  }

  if (data.result === 'ok' || data.result === 'not found') {
    return { result: data.result };
  }

  throw new Error(data.error?.message || `Unexpected Cloudinary delete response: ${data.result || 'unknown'}`);
}
