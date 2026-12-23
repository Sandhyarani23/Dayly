import { auth } from './firebase';
import {
  deleteCloudinaryMedia,
  requestCloudinaryUploadSignature,
} from './api';
import { ID_PATTERN } from './validation';

export const MAX_MEDIA_BYTES = 100 * 1024 * 1024; // 100 MB per file

const EXT_MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
};

export type MediaKind = 'photo' | 'video' | 'audio';
export type CloudinaryResourceType = 'image' | 'video' | 'raw';

export interface UploadResult {
  storageUrl: string;
  storagePath: string;
  storageProvider: 'cloudinary';
  cloudinaryAssetId: string;
  cloudinaryPublicId: string;
  cloudinaryResourceType: CloudinaryResourceType;
  cloudinaryFormat: string;
  contentType: string;
  sizeBytes: number;
  durationSeconds?: number;
}

export function normalizeMediaMimeType(rawType: string | undefined, fileName: string): string {
  const cleaned = (rawType || '').split(';')[0].trim().toLowerCase();
  if (/^(image|video|audio)\//.test(cleaned)) {
    return cleaned;
  }
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  return EXT_MIME_MAP[ext] || '';
}

export function inferMediaKind(contentType: string): MediaKind {
  if (contentType.startsWith('image/')) return 'photo';
  if (contentType.startsWith('audio/')) return 'audio';
  return 'video';
}

interface CloudinaryUploadResponse {
  asset_id?: string;
  public_id?: string;
  secure_url?: string;
  resource_type?: string;
  format?: string;
  bytes?: number;
  duration?: number;
  error?: { message?: string };
}

/**
 * Uploads photo, video, or audio directly to Cloudinary using short-lived
 * signed parameters generated server-side (/api/media/sign-upload).
 * Cloudinary API secrets are never exposed to the browser.
 */
export async function uploadUserMedia(params: {
  uid: string;
  mediaId: string;
  mediaType?: MediaKind;
  file: Blob;
  fileName: string;
  contentType: string;
  onProgress?: (pct: number) => void;
}): Promise<UploadResult> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== params.uid) {
    throw new Error('Authentication mismatch. Please sign in again before uploading media.');
  }
  if (!currentUser.emailVerified) {
    throw new Error('Please verify your email address before uploading media.');
  }
  if (!ID_PATTERN.test(params.uid) || !ID_PATTERN.test(params.mediaId)) {
    throw new Error('Invalid media identifier.');
  }
  if (params.file.size <= 0) {
    throw new Error('Cannot upload an empty file.');
  }
  if (params.file.size > MAX_MEDIA_BYTES) {
    throw new Error('File exceeds the 100 MB upload limit.');
  }

  const contentType = normalizeMediaMimeType(params.contentType, params.fileName);
  if (!contentType) {
    throw new Error('Unsupported file type. Only image, video, and audio files are allowed.');
  }

  const mediaType = params.mediaType || inferMediaKind(contentType);

  // 1. Obtain signed upload params from our authenticated Express API
  const signed = await requestCloudinaryUploadSignature({
    mediaId: params.mediaId,
    mediaType,
  });

  // 2. Upload file directly to Cloudinary with real progress events
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'media';
  const formData = new FormData();
  formData.append('file', params.file, safeName);
  formData.append('api_key', signed.apiKey);
  formData.append('timestamp', String(signed.timestamp));
  formData.append('signature', signed.signature);
  formData.append('folder', signed.folder);
  formData.append('public_id', signed.publicId);
  formData.append('overwrite', signed.overwrite);

  const response = await new Promise<CloudinaryUploadResponse>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', signed.uploadUrl, true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        params.onProgress?.(pct);
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading media to Cloudinary. Please try again.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Upload timed out. Please check your connection and retry.'));
    };

    xhr.onload = () => {
      let json: CloudinaryUploadResponse = {};
      try {
        json = JSON.parse(xhr.responseText || '{}') as CloudinaryUploadResponse;
      } catch {
        // leave empty
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(json);
      } else {
        const rawMsg = json.error?.message || '';
        const msg = /invalid signature/i.test(rawMsg)
          ? 'Cloudinary rejected the upload signature. Verify that CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in your server Secrets match the same Cloudinary account (with no extra spaces, quotes, or CLOUDINARY_URL prefix), then restart the server.'
          : rawMsg ||
            `Cloudinary upload failed (HTTP ${xhr.status}). Verify your Cloudinary credentials and upload limits.`;
        reject(new Error(msg));
      }
    };

    xhr.send(formData);
  });

  if (!response.secure_url || !response.secure_url.startsWith('https://')) {
    throw new Error('Cloudinary did not return a valid HTTPS secure_url.');
  }
  if (!response.public_id) {
    throw new Error('Cloudinary did not return a valid public_id.');
  }

  const resType: CloudinaryResourceType =
    response.resource_type === 'image' ||
    response.resource_type === 'video' ||
    response.resource_type === 'raw'
      ? response.resource_type
      : signed.resourceType;

  return {
    storageUrl: response.secure_url,
    storagePath: response.public_id,
    storageProvider: 'cloudinary',
    cloudinaryAssetId: String(response.asset_id || ''),
    cloudinaryPublicId: response.public_id,
    cloudinaryResourceType: resType,
    cloudinaryFormat: String(response.format || ''),
    contentType,
    sizeBytes:
      typeof response.bytes === 'number' && Number.isFinite(response.bytes) && response.bytes > 0
        ? Math.round(response.bytes)
        : params.file.size,
    durationSeconds:
      typeof response.duration === 'number' && Number.isFinite(response.duration) && response.duration >= 0
        ? response.duration
        : undefined,
  };
}

/**
 * Deletes a user's own asset from Cloudinary via the authenticated server endpoint.
 * Server strictly verifies the public_id belongs to the caller's Firebase UID.
 */
export async function deleteUserMediaFile(params: {
  publicId?: string;
  resourceType?: CloudinaryResourceType;
}): Promise<void> {
  const publicId = params.publicId?.trim();
  if (!publicId) return;

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in again before deleting media.');
  }

  // Only call Cloudinary delete for assets that use our Cloudinary folder convention (or contain a slash)
  if (!publicId.includes('/')) {
    return;
  }

  await deleteCloudinaryMedia({
    publicId,
    resourceType: params.resourceType || 'image',
  });
}
