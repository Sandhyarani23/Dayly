import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from './firebase';

export interface UploadResult {
  storageUrl: string;
  storagePath: string;
}

export async function uploadUserMedia(params: {
  uid: string;
  mediaId: string;
  file: Blob;
  fileName: string;
  contentType: string;
  onProgress?: (pct: number) => void;
}): Promise<UploadResult> {
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'media';
  const storagePath = `users/${params.uid}/media/${params.mediaId}/${safeName}`;
  const storageRef = ref(storage, storagePath);

  return new Promise<UploadResult>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, params.file, {
      contentType: params.contentType,
    });

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          params.onProgress?.(pct);
        }
      },
      (error) => {
        reject(
          new Error(
            error.code === 'storage/unauthorized'
              ? 'Storage upload was denied. Make sure Firebase Storage is enabled and storage.rules are deployed.'
              : error.message || 'Could not upload file to cloud storage.'
          )
        );
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve({ storageUrl: url, storagePath });
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}

export async function deleteUserMediaFile(storagePath?: string): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch (err) {
    console.warn('Could not delete storage object (may already be removed):', err);
  }
}
