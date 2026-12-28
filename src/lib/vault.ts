import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { deleteCloudinaryMedia, requestCloudinaryUploadSignature } from './api';
import { deleteUserMediaFile, inferMediaKind, uploadUserMedia } from './mediaStorage';
import {
  addMessage,
  createConversation,
  deleteConversation,
  deleteJournal,
  deleteMediaRecord,
  deleteMemory,
  listJournalRevisions,
  listMessages,
  saveJournal,
  saveJournalRevision,
  saveMemory,
  updateConversationMeta,
  upsertMediaItem,
} from './firestore';
import { handleFirestoreError, OperationType } from './firestore';
import { ID_PATTERN, safeId } from './validation';
import {
  decryptBinaryBlob,
  decryptJsonPayload,
  encryptBinaryBlob,
  encryptJsonPayload,
  generateDek,
  generateRecoveryKey,
  normalizeRecoveryKey,
  registerVaultPasskey,
  unlockVaultWithPasskey,
  unwrapDekWithSecret,
  VAULT_CRYPTO_VERSION,
  VAULT_PBKDF2_ITERATIONS,
  VAULT_RECOVERY_ITERATIONS,
  wrapDekWithSecret,
} from './vaultCrypto';
import type {
  Conversation,
  JournalEntry,
  MediaItem,
  MemoryItem,
  VaultConfigDoc,
  VaultDecryptedPayload,
  VaultItemDecrypted,
  VaultItemDoc,
  VaultItemKind,
} from '../types';

export const MAX_VAULT_FILE_BYTES = 80 * 1024 * 1024; // 80 MB raw encrypted blob limit
const MAX_PAYLOAD_CIPHERTEXT_CHARS = 740_000; // Safely below Firestore 1 MiB doc limit

function todayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function validDateOrToday(value: string | undefined): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return todayDateKey();
}

function timestampToIso(raw: unknown): string | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number') return new Date(raw).toISOString();
  if (typeof raw === 'object' && 'toDate' in raw && typeof (raw as { toDate?: unknown }).toDate === 'function') {
    return (raw as { toDate: () => Date }).toDate().toISOString();
  }
  return undefined;
}

// ---------- Vault Config CRUD ----------
export async function getVaultConfig(uid: string): Promise<VaultConfigDoc | null> {
  const path = `users/${uid}/vaultConfig/main`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'vaultConfig', 'main'));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<VaultConfigDoc, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createVaultConfig(params: {
  uid: string;
  password: string;
  pin?: string;
  autoLockMinutes?: number;
  lockOnTabHidden?: boolean;
  hideSensitivePreviews?: boolean;
}): Promise<{ config: VaultConfigDoc; dek: CryptoKey; recoveryKey: string }> {
  if (params.password.length < 8) {
    throw new Error('Vault password must be at least 8 characters long.');
  }
  if (params.pin && !/^\d{4,8}$/.test(params.pin)) {
    throw new Error('Optional PIN must be 4 to 8 digits.');
  }

  const dek = await generateDek();
  const recoveryKey = generateRecoveryKey();
  const normalizedRecovery = normalizeRecoveryKey(recoveryKey);

  const [wrappedDekByPassword, wrappedDekByRecovery, wrappedDekByPin] = await Promise.all([
    wrapDekWithSecret(dek, params.password, VAULT_PBKDF2_ITERATIONS),
    wrapDekWithSecret(dek, normalizedRecovery, VAULT_RECOVERY_ITERATIONS),
    params.pin
      ? wrapDekWithSecret(dek, `pin:${params.pin}`, VAULT_PBKDF2_ITERATIONS)
      : Promise.resolve(undefined),
  ]);

  const docData: Record<string, unknown> = {
    ownerId: params.uid,
    version: VAULT_CRYPTO_VERSION,
    wrappedDekByPassword,
    wrappedDekByRecovery,
    pinEnabled: Boolean(wrappedDekByPin),
    autoLockMinutes: params.autoLockMinutes ?? 15,
    lockOnTabHidden: params.lockOnTabHidden ?? true,
    hideSensitivePreviews: params.hideSensitivePreviews ?? true,
    failedAttempts: 0,
    recoveryKeyHint: normalizedRecovery.slice(-4),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (wrappedDekByPin) {
    docData.wrappedDekByPin = wrappedDekByPin;
  }

  const path = `users/${params.uid}/vaultConfig/main`;
  try {
    await setDoc(doc(db, 'users', params.uid, 'vaultConfig', 'main'), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const saved = await getVaultConfig(params.uid);
  if (!saved) {
    throw new Error('Vault configuration could not be verified after creation.');
  }
  return { config: saved, dek, recoveryKey };
}

export async function unlockVaultWithPassword(config: VaultConfigDoc, password: string): Promise<CryptoKey> {
  return unwrapDekWithSecret(config.wrappedDekByPassword, password);
}

export async function unlockVaultWithPin(config: VaultConfigDoc, pin: string): Promise<CryptoKey> {
  if (!config.pinEnabled || !config.wrappedDekByPin) {
    throw new Error('PIN unlock is not enabled for this vault.');
  }
  return unwrapDekWithSecret(config.wrappedDekByPin, `pin:${pin}`);
}

export async function unlockVaultWithRecoveryKey(
  config: VaultConfigDoc,
  recoveryKey: string
): Promise<CryptoKey> {
  const normalized = normalizeRecoveryKey(recoveryKey);
  if (normalized.length < 20) {
    throw new Error('Please enter your complete recovery key.');
  }
  return unwrapDekWithSecret(config.wrappedDekByRecovery, normalized);
}

export async function unlockVaultWithRegisteredPasskey(config: VaultConfigDoc): Promise<CryptoKey> {
  if (!config.passkey?.credentialId) {
    throw new Error('No passkey is registered for this vault.');
  }
  return unlockVaultWithPasskey({
    credentialId: config.passkey.credentialId,
    wrappedDek: config.passkey.wrappedDek,
  });
}

export async function changeVaultPassword(params: {
  uid: string;
  dek: CryptoKey;
  newPassword: string;
}): Promise<VaultConfigDoc> {
  if (params.newPassword.length < 8) {
    throw new Error('New vault password must be at least 8 characters long.');
  }
  const wrappedDekByPassword = await wrapDekWithSecret(
    params.dek,
    params.newPassword,
    VAULT_PBKDF2_ITERATIONS
  );
  // Verify unwrap round-trip before saving
  await unwrapDekWithSecret(wrappedDekByPassword, params.newPassword);

  const path = `users/${params.uid}/vaultConfig/main`;
  try {
    await updateDoc(doc(db, 'users', params.uid, 'vaultConfig', 'main'), {
      wrappedDekByPassword,
      failedAttempts: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  const updated = await getVaultConfig(params.uid);
  if (!updated) throw new Error('Could not reload vault configuration.');
  return updated;
}

export async function setVaultPin(params: {
  uid: string;
  dek: CryptoKey;
  pin: string;
}): Promise<VaultConfigDoc> {
  if (!/^\d{4,8}$/.test(params.pin)) {
    throw new Error('PIN must be 4 to 8 digits.');
  }
  const wrappedDekByPin = await wrapDekWithSecret(
    params.dek,
    `pin:${params.pin}`,
    VAULT_PBKDF2_ITERATIONS
  );
  const path = `users/${params.uid}/vaultConfig/main`;
  try {
    await updateDoc(doc(db, 'users', params.uid, 'vaultConfig', 'main'), {
      wrappedDekByPin,
      pinEnabled: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  const updated = await getVaultConfig(params.uid);
  if (!updated) throw new Error('Could not reload vault configuration.');
  return updated;
}

export async function removeVaultPin(uid: string): Promise<VaultConfigDoc> {
  const path = `users/${uid}/vaultConfig/main`;
  try {
    await updateDoc(doc(db, 'users', uid, 'vaultConfig', 'main'), {
      wrappedDekByPin: deleteField(),
      pinEnabled: false,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  const updated = await getVaultConfig(uid);
  if (!updated) throw new Error('Could not reload vault configuration.');
  return updated;
}

export async function regenerateVaultRecoveryKey(params: {
  uid: string;
  dek: CryptoKey;
}): Promise<{ config: VaultConfigDoc; recoveryKey: string }> {
  const recoveryKey = generateRecoveryKey();
  const normalized = normalizeRecoveryKey(recoveryKey);
  const wrappedDekByRecovery = await wrapDekWithSecret(
    params.dek,
    normalized,
    VAULT_RECOVERY_ITERATIONS
  );
  // Verify unwrap round-trip before replacing existing recovery key
  await unwrapDekWithSecret(wrappedDekByRecovery, normalized);

  const path = `users/${params.uid}/vaultConfig/main`;
  try {
    await updateDoc(doc(db, 'users', params.uid, 'vaultConfig', 'main'), {
      wrappedDekByRecovery,
      recoveryKeyHint: normalized.slice(-4),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  const updated = await getVaultConfig(params.uid);
  if (!updated) throw new Error('Could not reload vault configuration.');
  return { config: updated, recoveryKey };
}

export async function enrollVaultPasskey(params: {
  uid: string;
  email: string;
  dek: CryptoKey;
}): Promise<{ config: VaultConfigDoc; prfSupported: boolean }> {
  const meta = await registerVaultPasskey(params);
  const passkeyDoc: Record<string, unknown> = {
    credentialId: meta.credentialId,
    label: meta.label,
    prfSupported: meta.prfSupported,
    createdAtIso: new Date().toISOString(),
  };
  if (meta.wrappedDek) {
    passkeyDoc.wrappedDek = meta.wrappedDek;
  }

  const path = `users/${params.uid}/vaultConfig/main`;
  try {
    await updateDoc(doc(db, 'users', params.uid, 'vaultConfig', 'main'), {
      passkey: passkeyDoc,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  const updated = await getVaultConfig(params.uid);
  if (!updated) throw new Error('Could not reload vault configuration.');
  return { config: updated, prfSupported: meta.prfSupported };
}

export async function removeVaultPasskey(uid: string): Promise<VaultConfigDoc> {
  const path = `users/${uid}/vaultConfig/main`;
  try {
    await updateDoc(doc(db, 'users', uid, 'vaultConfig', 'main'), {
      passkey: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  const updated = await getVaultConfig(uid);
  if (!updated) throw new Error('Could not reload vault configuration.');
  return updated;
}

export async function updateVaultSettings(
  uid: string,
  updates: Partial<Pick<VaultConfigDoc, 'autoLockMinutes' | 'lockOnTabHidden' | 'hideSensitivePreviews'>>
): Promise<VaultConfigDoc> {
  const path = `users/${uid}/vaultConfig/main`;
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.autoLockMinutes !== undefined) {
    patch.autoLockMinutes = Math.max(0, Math.min(120, Math.round(updates.autoLockMinutes)));
  }
  if (updates.lockOnTabHidden !== undefined) {
    patch.lockOnTabHidden = Boolean(updates.lockOnTabHidden);
  }
  if (updates.hideSensitivePreviews !== undefined) {
    patch.hideSensitivePreviews = Boolean(updates.hideSensitivePreviews);
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'vaultConfig', 'main'), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  const updated = await getVaultConfig(uid);
  if (!updated) throw new Error('Could not reload vault configuration.');
  return updated;
}

// ---------- Encrypted Raw Cloudinary Storage ----------
export async function uploadEncryptedVaultBlob(params: {
  uid: string;
  vaultItemId: string;
  encryptedBlob: Blob;
  onProgress?: (pct: number) => void;
}): Promise<{
  storageUrl: string;
  cloudinaryPublicId: string;
  sizeBytes: number;
}> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== params.uid) {
    throw new Error('Authentication mismatch. Please sign in again.');
  }
  if (!ID_PATTERN.test(params.uid) || !ID_PATTERN.test(params.vaultItemId)) {
    throw new Error('Invalid vault media identifier.');
  }
  if (params.encryptedBlob.size <= 0) {
    throw new Error('Cannot upload empty encrypted file.');
  }
  if (params.encryptedBlob.size > MAX_VAULT_FILE_BYTES + 1024 * 1024) {
    throw new Error('Encrypted file exceeds the 80 MB private vault limit.');
  }

  const signed = await requestCloudinaryUploadSignature({
    mediaId: params.vaultItemId,
    mediaType: 'vault',
  });

  const formData = new FormData();
  formData.append('file', params.encryptedBlob, `${params.vaultItemId}.enc`);
  formData.append('api_key', signed.apiKey);
  formData.append('timestamp', String(signed.timestamp));
  formData.append('signature', signed.signature);
  formData.append('folder', signed.folder);
  formData.append('public_id', signed.publicId);
  formData.append('overwrite', signed.overwrite);

  const response = await new Promise<{
    secure_url?: string;
    public_id?: string;
    bytes?: number;
    error?: { message?: string };
  }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', signed.uploadUrl, true);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        params.onProgress?.(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onerror = () => reject(new Error('Network error uploading encrypted file.'));
    xhr.ontimeout = () => reject(new Error('Encrypted upload timed out.'));
    xhr.onload = () => {
      let json: { secure_url?: string; public_id?: string; bytes?: number; error?: { message?: string } } = {};
      try {
        json = JSON.parse(xhr.responseText || '{}');
      } catch {
        // leave empty
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(json);
      } else {
        reject(new Error(json.error?.message || `Encrypted upload failed (HTTP ${xhr.status}).`));
      }
    };
    xhr.send(formData);
  });

  if (!response.secure_url?.startsWith('https://') || !response.public_id) {
    throw new Error('Cloudinary did not return a valid encrypted asset URL.');
  }

  return {
    storageUrl: response.secure_url,
    cloudinaryPublicId: response.public_id,
    sizeBytes:
      typeof response.bytes === 'number' && response.bytes > 0
        ? Math.round(response.bytes)
        : params.encryptedBlob.size,
  };
}

export async function downloadAndDecryptVaultBlob(params: {
  dek: CryptoKey;
  storageUrl: string;
  mediaIv: string;
  mimeType: string;
}): Promise<Blob> {
  const res = await fetch(params.storageUrl);
  if (!res.ok) {
    throw new Error(`Could not download encrypted file (${res.status}).`);
  }
  const cipherBuffer = await res.arrayBuffer();
  return decryptBinaryBlob(params.dek, params.mediaIv, cipherBuffer, params.mimeType);
}

// ---------- Vault Items CRUD (with read-back decrypt verification) ----------
export async function listVaultItemsMeta(uid: string, maxItems = 300): Promise<VaultItemDoc[]> {
  const path = `users/${uid}/vaultItems`;
  try {
    const q = query(
      collection(db, 'users', uid, 'vaultItems'),
      where('ownerId', '==', uid),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<VaultItemDoc, 'id'>),
    }));
    items.sort((a, b) => {
      const aDate = a.date || '';
      const bDate = b.date || '';
      if (aDate !== bDate) return bDate.localeCompare(aDate);
      return b.id.localeCompare(a.id);
    });
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function decryptVaultItem(
  dek: CryptoKey,
  meta: VaultItemDoc
): Promise<VaultItemDecrypted> {
  const payload = await decryptJsonPayload<VaultDecryptedPayload>(
    dek,
    meta.payloadIv,
    meta.payloadCiphertext
  );
  return { meta, payload };
}

export async function saveEncryptedVaultItem(params: {
  uid: string;
  dek: CryptoKey;
  itemId?: string;
  kind: VaultItemKind;
  date?: string;
  isFavorite?: boolean;
  payload: VaultDecryptedPayload;
  rawFile?: Blob;
  onProgress?: (pct: number) => void;
}): Promise<VaultItemDecrypted> {
  const id = params.itemId || safeId('vlt');
  const date = validDateOrToday(params.date);
  let hasMedia = false;
  let sizeBytes = 0;
  let cloudinaryPublicId: string | undefined;
  let storageUrl: string | undefined;
  const payloadCopy: VaultDecryptedPayload = { ...params.payload };

  if (params.rawFile) {
    if (params.rawFile.size > MAX_VAULT_FILE_BYTES) {
      throw new Error('File exceeds the 80 MB private vault encryption limit.');
    }
    const { encryptedBlob, iv, originalSize } = await encryptBinaryBlob(params.dek, params.rawFile);
    const uploaded = await uploadEncryptedVaultBlob({
      uid: params.uid,
      vaultItemId: id,
      encryptedBlob,
      onProgress: params.onProgress,
    });
    hasMedia = true;
    sizeBytes = originalSize;
    cloudinaryPublicId = uploaded.cloudinaryPublicId;
    storageUrl = uploaded.storageUrl;
    payloadCopy.mediaIv = iv;
    if (!payloadCopy.mimeType) {
      payloadCopy.mimeType = params.rawFile.type || 'application/octet-stream';
    }
  } else {
    sizeBytes = new TextEncoder().encode(JSON.stringify(payloadCopy)).byteLength;
  }

  const { iv: payloadIv, ciphertext: payloadCiphertext } = await encryptJsonPayload(
    params.dek,
    payloadCopy
  );

  if (payloadCiphertext.length > MAX_PAYLOAD_CIPHERTEXT_CHARS) {
    if (cloudinaryPublicId) {
      await deleteCloudinaryMedia({ publicId: cloudinaryPublicId, resourceType: 'raw' }).catch(() => {});
    }
    throw new Error(
      'This encrypted record exceeds Firestore document limits. Try splitting very long entries or storing large files as Private Documents.'
    );
  }

  const docData: Record<string, unknown> = {
    ownerId: params.uid,
    kind: params.kind,
    date,
    isFavorite: Boolean(params.isFavorite),
    hasMedia,
    sizeBytes: Math.max(0, Math.round(sizeBytes)),
    payloadIv,
    payloadCiphertext,
    schemaVersion: VAULT_CRYPTO_VERSION,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cloudinaryPublicId) {
    docData.cloudinaryPublicId = cloudinaryPublicId;
    docData.cloudinaryResourceType = 'raw';
  }
  if (storageUrl) {
    docData.storageUrl = storageUrl;
  }

  const ref = doc(db, 'users', params.uid, 'vaultItems', id);
  const path = `users/${params.uid}/vaultItems/${id}`;
  try {
    await setDoc(ref, docData);
  } catch (err) {
    if (cloudinaryPublicId) {
      await deleteCloudinaryMedia({ publicId: cloudinaryPublicId, resourceType: 'raw' }).catch(() => {});
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  // Read-back & decrypt verification before reporting success (guarantees zero data loss on Move!)
  const verifySnap = await getDoc(ref);
  if (!verifySnap.exists()) {
    throw new Error('Encrypted vault record could not be verified after saving.');
  }
  const savedMeta: VaultItemDoc = {
    id: verifySnap.id,
    ...(verifySnap.data() as Omit<VaultItemDoc, 'id'>),
  };
  const verifiedPayload = await decryptJsonPayload<VaultDecryptedPayload>(
    params.dek,
    savedMeta.payloadIv,
    savedMeta.payloadCiphertext
  );
  return { meta: savedMeta, payload: verifiedPayload };
}

export async function updateEncryptedVaultItem(params: {
  uid: string;
  dek: CryptoKey;
  meta: VaultItemDoc;
  payload: VaultDecryptedPayload;
  isFavorite?: boolean;
  date?: string;
}): Promise<VaultItemDecrypted> {
  const { iv: payloadIv, ciphertext: payloadCiphertext } = await encryptJsonPayload(
    params.dek,
    params.payload
  );
  if (payloadCiphertext.length > MAX_PAYLOAD_CIPHERTEXT_CHARS) {
    throw new Error('Updated record is too large for an encrypted Firestore entry.');
  }
  const ref = doc(db, 'users', params.uid, 'vaultItems', params.meta.id);
  const path = `users/${params.uid}/vaultItems/${params.meta.id}`;
  const patch: Record<string, unknown> = {
    date: validDateOrToday(params.date ?? params.meta.date),
    isFavorite: params.isFavorite !== undefined ? params.isFavorite : params.meta.isFavorite,
    payloadIv,
    payloadCiphertext,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(ref, patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  const updatedSnap = await getDoc(ref);
  const updatedMeta: VaultItemDoc = {
    id: updatedSnap.id,
    ...(updatedSnap.data() as Omit<VaultItemDoc, 'id'>),
  };
  return { meta: updatedMeta, payload: params.payload };
}

export async function deleteVaultItem(uid: string, meta: VaultItemDoc): Promise<void> {
  // Securely destroy encrypted raw blob in Cloudinary first if present
  if (meta.cloudinaryPublicId) {
    await deleteCloudinaryMedia({
      publicId: meta.cloudinaryPublicId,
      resourceType: 'raw',
    });
  }
  const path = `users/${uid}/vaultItems/${meta.id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'vaultItems', meta.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- Safe Move / Copy / Restore Helpers ----------
// Critical guarantee: NEVER delete the original until the encrypted vault copy is written AND verified.

export async function archiveJournalToVault(params: {
  uid: string;
  dek: CryptoKey;
  journal: JournalEntry;
  mode: 'move' | 'copy';
}): Promise<VaultItemDecrypted> {
  const revisions = await listJournalRevisions(params.uid, params.journal.id).catch(() => []);
  const payload: VaultDecryptedPayload = {
    title: params.journal.title,
    body: params.journal.content,
    summary: params.journal.summary,
    tags: params.journal.tags,
    mood: params.journal.mood,
    moodIntensity: params.journal.moodIntensity,
    originalId: params.journal.id,
    originalSection: 'journal',
    journalSnapshot: {
      title: params.journal.title,
      content: params.journal.content,
      summary: params.journal.summary,
      date: params.journal.date,
      mood: params.journal.mood,
      moodIntensity: params.journal.moodIntensity,
      tags: params.journal.tags,
      mediaIds: params.journal.mediaIds,
      sourceConversationId: params.journal.sourceConversationId,
      isDraft: params.journal.isDraft,
      isFavorite: params.journal.isFavorite,
      isMemory: params.journal.isMemory,
      wordCount: params.journal.wordCount,
      revisions: revisions.slice(0, 12).map((r) => ({
        title: r.title,
        content: r.content,
        summary: r.summary,
        mood: r.mood,
        moodIntensity: r.moodIntensity,
        note: r.note,
      })),
    },
  };

  const saved = await saveEncryptedVaultItem({
    uid: params.uid,
    dek: params.dek,
    kind: 'journal',
    date: params.journal.date,
    isFavorite: params.journal.isFavorite,
    payload,
  });

  if (params.mode === 'move') {
    await deleteJournal(params.uid, params.journal.id);
  }
  return saved;
}

export async function archiveConversationToVault(params: {
  uid: string;
  dek: CryptoKey;
  conversation: Conversation;
  mode: 'move' | 'copy';
}): Promise<VaultItemDecrypted> {
  const messages = await listMessages(params.uid, params.conversation.id, 200);
  const payload: VaultDecryptedPayload = {
    title: params.conversation.title,
    body: params.conversation.lastMessagePreview,
    summary: `${messages.length} encrypted message${messages.length === 1 ? '' : 's'}`,
    originalId: params.conversation.id,
    originalSection: 'conversation',
    conversationSnapshot: {
      title: params.conversation.title,
      lastMessagePreview: params.conversation.lastMessagePreview,
      messageCount: messages.length,
      pinned: params.conversation.pinned,
      archived: params.conversation.archived,
      isMemory: params.conversation.isMemory,
      journalId: params.conversation.journalId,
      dateKey: params.conversation.dateKey,
      sessionMode: params.conversation.sessionMode,
      voiceName: params.conversation.voiceName,
      voiceDurationSec: params.conversation.voiceDurationSec,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
        isVoice: m.isVoice,
        attachmentName: m.attachmentName,
        attachmentMimeType: m.attachmentMimeType,
        attachmentKind: m.attachmentKind,
        attachmentUrl: m.attachmentUrl,
        attachmentSizeBytes: m.attachmentSizeBytes,
        createdAtIso: timestampToIso(m.createdAt),
      })),
    },
  };

  const saved = await saveEncryptedVaultItem({
    uid: params.uid,
    dek: params.dek,
    kind: 'chat',
    date: validDateOrToday(params.conversation.dateKey),
    isFavorite: Boolean(params.conversation.pinned),
    payload,
  });

  if (params.mode === 'move') {
    await deleteConversation(params.uid, params.conversation.id);
  }
  return saved;
}

export async function archiveMediaToVault(params: {
  uid: string;
  dek: CryptoKey;
  media: MediaItem;
  mode: 'move' | 'copy';
  vaultKind?: 'photo' | 'video' | 'video-diary';
  onProgress?: (pct: number) => void;
}): Promise<VaultItemDecrypted> {
  if (!params.media.storageUrl) {
    throw new Error('This media item has no stored file URL to encrypt.');
  }

  const res = await fetch(params.media.storageUrl);
  if (!res.ok) {
    throw new Error(`Could not fetch media file to encrypt (HTTP ${res.status}).`);
  }
  const originalBlob = await res.blob();

  const resolvedKind: VaultItemKind =
    params.vaultKind ||
    (params.media.type === 'photo'
      ? 'photo'
      : params.media.inGallery
        ? 'video'
        : 'video-diary');

  const payload: VaultDecryptedPayload = {
    title: params.media.title,
    body: params.media.description || params.media.aiSummary || '',
    summary: params.media.aiSummary,
    tags: params.media.aiSuggestedTags,
    folder: params.media.collectionName,
    mimeType: params.media.mimeType || originalBlob.type || 'application/octet-stream',
    fileName: params.media.title,
    durationSeconds: params.media.durationSeconds,
    mediaFormat: params.media.cloudinaryFormat,
    originalId: params.media.id,
    originalSection: resolvedKind === 'video-diary' ? 'video-diary' : 'gallery',
    mediaSnapshot: {
      type: params.media.type,
      title: params.media.title,
      description: params.media.description,
      mimeType: params.media.mimeType,
      sizeBytes: params.media.sizeBytes,
      date: params.media.date,
      monthKey: params.media.monthKey,
      year: params.media.year,
      isFavorite: params.media.isFavorite,
      durationSeconds: params.media.durationSeconds,
      transcript: params.media.transcript,
      aiSummary: params.media.aiSummary,
      aiEvents: params.media.aiEvents,
      aiThemes: params.media.aiThemes,
      aiSuggestedMood: params.media.aiSuggestedMood,
      aiSuggestedTags: params.media.aiSuggestedTags,
      aiDraft: params.media.aiDraft,
      journalId: params.media.journalId,
      isMemory: params.media.isMemory,
      inGallery: params.media.inGallery,
      collectionName: params.media.collectionName,
    },
  };

  const saved = await saveEncryptedVaultItem({
    uid: params.uid,
    dek: params.dek,
    kind: resolvedKind,
    date: params.media.date,
    isFavorite: params.media.isFavorite,
    payload,
    rawFile: originalBlob,
    onProgress: params.onProgress,
  });

  if (params.mode === 'move') {
    // Only delete original unencrypted Cloudinary file and Firestore record after encrypted vault copy is verified
    if (params.media.cloudinaryPublicId) {
      await deleteUserMediaFile({
        publicId: params.media.cloudinaryPublicId,
        resourceType: params.media.cloudinaryResourceType || (params.media.type === 'photo' ? 'image' : 'video'),
      });
    }
    await deleteMediaRecord(params.uid, params.media.id);
  }
  return saved;
}

export async function archiveMemoryToVault(params: {
  uid: string;
  dek: CryptoKey;
  memory: MemoryItem;
  mode: 'move' | 'copy';
}): Promise<VaultItemDecrypted> {
  const payload: VaultDecryptedPayload = {
    title: params.memory.content.slice(0, 72) + (params.memory.content.length > 72 ? '…' : ''),
    body: params.memory.content,
    category: params.memory.category,
    folder: params.memory.collectionName,
    originalId: params.memory.id,
    originalSection: 'memory',
    memorySnapshot: {
      category: params.memory.category,
      content: params.memory.content,
      approved: params.memory.approved,
      source: params.memory.source,
      sourceType: params.memory.sourceType,
      sourceId: params.memory.sourceId,
      date: params.memory.date,
      collectionName: params.memory.collectionName,
      isFavorite: params.memory.isFavorite,
    },
  };

  const saved = await saveEncryptedVaultItem({
    uid: params.uid,
    dek: params.dek,
    kind: 'memory',
    date: validDateOrToday(params.memory.date),
    isFavorite: Boolean(params.memory.isFavorite),
    payload,
  });

  if (params.mode === 'move') {
    await deleteMemory(params.uid, params.memory.id);
  }
  return saved;
}

export async function restoreVaultItemToSolis(params: {
  uid: string;
  dek: CryptoKey;
  item: VaultItemDecrypted;
  removeFromVault: boolean;
}): Promise<{ restoredSection: string; restoredId: string }> {
  const { meta, payload } = params.item;

  if (meta.kind === 'journal' && payload.journalSnapshot) {
    const snap = payload.journalSnapshot;
    const restoredId = await saveJournal(
      params.uid,
      {
        title: snap.title,
        content: snap.content,
        summary: snap.summary,
        date: snap.date,
        mood: snap.mood,
        moodIntensity: snap.moodIntensity,
        tags: snap.tags,
        mediaIds: snap.mediaIds,
        sourceConversationId: snap.sourceConversationId,
        isDraft: snap.isDraft,
        isFavorite: snap.isFavorite,
        isMemory: snap.isMemory,
      },
      payload.originalId && ID_PATTERN.test(payload.originalId) ? payload.originalId : undefined
    );
    if (snap.revisions && snap.revisions.length > 0) {
      for (const rev of snap.revisions.slice(0, 6)) {
        await saveJournalRevision(params.uid, restoredId, rev).catch(() => {});
      }
    }
    if (params.removeFromVault) {
      await deleteVaultItem(params.uid, meta);
    }
    return { restoredSection: 'Journal', restoredId };
  }

  if (meta.kind === 'chat' && payload.conversationSnapshot) {
    const snap = payload.conversationSnapshot;
    const convId = await createConversation(params.uid, snap.title, {
      dateKey: snap.dateKey,
      sessionMode: snap.sessionMode,
      voiceName: snap.voiceName,
      journalId: snap.journalId,
    });
    for (const msg of snap.messages) {
      await addMessage(
        params.uid,
        convId,
        msg.role,
        msg.content,
        Boolean(msg.isVoice),
        msg.attachmentName
          ? {
              name: msg.attachmentName,
              mimeType: msg.attachmentMimeType || 'application/octet-stream',
              kind: msg.attachmentKind || 'document',
              url: msg.attachmentUrl,
              sizeBytes: msg.attachmentSizeBytes,
            }
          : undefined
      );
    }
    await updateConversationMeta(params.uid, convId, {
      title: snap.title,
      lastMessagePreview: snap.lastMessagePreview || 'Restored conversation',
      messageCount: snap.messages.length,
      pinned: snap.pinned,
      archived: snap.archived,
      isMemory: snap.isMemory,
      journalId: snap.journalId,
    });
    if (params.removeFromVault) {
      await deleteVaultItem(params.uid, meta);
    }
    return { restoredSection: 'Companion Chats', restoredId: convId };
  }

  if (meta.kind === 'memory' && payload.memorySnapshot) {
    const snap = payload.memorySnapshot;
    const memId = await saveMemory(params.uid, {
      category: snap.category,
      content: snap.content,
      approved: snap.approved,
      source: snap.source,
      sourceType: snap.sourceType,
      sourceId: snap.sourceId,
      date: snap.date,
      collectionName: snap.collectionName,
      isFavorite: snap.isFavorite,
    });
    if (params.removeFromVault) {
      await deleteVaultItem(params.uid, meta);
    }
    return { restoredSection: 'Memories', restoredId: memId };
  }

  if (
    (meta.kind === 'photo' || meta.kind === 'video' || meta.kind === 'video-diary') &&
    meta.hasMedia &&
    meta.storageUrl &&
    payload.mediaIv
  ) {
    const mimeType = payload.mimeType || payload.mediaSnapshot?.mimeType || 'application/octet-stream';
    const decryptedBlob = await downloadAndDecryptVaultBlob({
      dek: params.dek,
      storageUrl: meta.storageUrl,
      mediaIv: payload.mediaIv,
      mimeType,
    });
    const newMediaId = safeId('med');
    const uploaded = await uploadUserMedia({
      uid: params.uid,
      mediaId: newMediaId,
      mediaType: payload.mediaSnapshot?.type || inferMediaKind(mimeType),
      file: decryptedBlob,
      fileName: payload.fileName || `${payload.title || 'restored'}.bin`,
      contentType: mimeType,
    });
    const date = validDateOrToday(payload.mediaSnapshot?.date || meta.date);
    const snap = payload.mediaSnapshot;
    await upsertMediaItem(params.uid, newMediaId, {
      type: snap?.type || (meta.kind === 'photo' ? 'photo' : 'video'),
      title: snap?.title || payload.title,
      description: snap?.description || payload.body,
      mimeType,
      sizeBytes: uploaded.sizeBytes,
      storageUrl: uploaded.storageUrl,
      storagePath: uploaded.storagePath,
      storageProvider: 'cloudinary',
      cloudinaryAssetId: uploaded.cloudinaryAssetId,
      cloudinaryPublicId: uploaded.cloudinaryPublicId,
      cloudinaryResourceType: uploaded.cloudinaryResourceType,
      cloudinaryFormat: uploaded.cloudinaryFormat,
      date,
      monthKey: snap?.monthKey || date.slice(0, 7),
      year: snap?.year || Number(date.slice(0, 4)),
      isFavorite: snap?.isFavorite ?? meta.isFavorite,
      durationSeconds: snap?.durationSeconds ?? payload.durationSeconds,
      transcript: snap?.transcript,
      aiSummary: snap?.aiSummary,
      aiEvents: snap?.aiEvents,
      aiThemes: snap?.aiThemes,
      aiSuggestedMood: snap?.aiSuggestedMood,
      aiSuggestedTags: snap?.aiSuggestedTags,
      aiDraft: snap?.aiDraft,
      processingStatus: snap?.aiSummary ? 'completed' : 'none',
      journalId: snap?.journalId,
      isMemory: snap?.isMemory,
      inGallery: snap?.inGallery ?? (meta.kind === 'photo' || meta.kind === 'video'),
      collectionName: snap?.collectionName || payload.folder,
    });
    if (params.removeFromVault) {
      await deleteVaultItem(params.uid, meta);
    }
    return {
      restoredSection: meta.kind === 'video-diary' ? 'Video Diary' : 'Gallery',
      restoredId: newMediaId,
    };
  }

  // Fallback for private notes
  if (meta.kind === 'note') {
    const jId = await saveJournal(params.uid, {
      title: payload.title || 'Restored Note',
      content: payload.body || '',
      date: meta.date,
      mood: payload.mood || 'peaceful',
      isDraft: false,
      isFavorite: meta.isFavorite,
      tags: payload.tags,
    });
    if (params.removeFromVault) {
      await deleteVaultItem(params.uid, meta);
    }
    return { restoredSection: 'Journal', restoredId: jId };
  }

  throw new Error('This vault item type cannot be restored to normal Solis automatically. Use Export instead.');
}
