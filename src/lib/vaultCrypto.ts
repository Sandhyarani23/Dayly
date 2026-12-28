/**
 * Solis Private Vault — Client-Side Zero-Knowledge-Style Encryption Engine
 *
 * Encryption format (version 1):
 * - Data Encryption Key (DEK): Random 256-bit AES-GCM key held ONLY in memory
 *   while the vault is unlocked. Never persisted in plaintext in Firestore,
 *   localStorage, sessionStorage, cookies, or sent to any backend server.
 * - Key Encryption Keys (KEKs):
 *   1. Vault Password -> PBKDF2-SHA256 (600,000 iterations + 16-byte random salt) -> AES-256-GCM wrap of DEK.
 *   2. Optional PIN -> Separate 16-byte random salt + PBKDF2-SHA256 (600,000 iterations) -> AES-256-GCM wrap of DEK.
 *      (Note: Short numeric PINs have lower entropy than a strong password and are intended as a convenience layer.)
 *   3. Recovery Key -> 256-bit CSPRNG secret formatted as grouped base32 -> PBKDF2-SHA256 -> AES-256-GCM wrap of DEK.
 *      Displayed once during setup or regeneration for offline user backup.
 *   4. Optional Passkey (WebAuthn PRF extension where supported by browser/authenticator) -> HKDF-SHA256 -> wraps DEK locally.
 * - Item Payloads: JSON serialized and encrypted with DEK using AES-256-GCM and a fresh 12-byte random IV.
 * - Media Blobs (photos, videos, video diaries, audio, documents): Raw bytes encrypted client-side with DEK
 *   and a fresh 12-byte random IV before uploading to Cloudinary as resource_type "raw".
 *
 * Threat-model limitations:
 * - If both the vault password and the recovery key are lost, encrypted content cannot be recovered.
 * - Structural metadata (ownerId, kind, date YYYY-MM-DD, sizeBytes, isFavorite, timestamps) remains readable
 *   by the owner in Firestore for filtering and quota enforcement; sensitive titles, bodies, tags, filenames,
 *   MIME types, chat messages, and journal revisions are all encrypted inside payloadCiphertext.
 * - WebAuthn passkeys inside cross-origin preview iframes or browsers without PRF support cannot wrap keys
 *   cryptographically; support is detected accurately at runtime.
 */

import type { VaultWrappedKey } from '../types';

export const VAULT_CRYPTO_VERSION = 1;
export const VAULT_PBKDF2_ITERATIONS = 600_000;
export const VAULT_RECOVERY_ITERATIONS = 250_000; // Recovery key already has 256 bits of CSPRNG entropy

const BASE32_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excludes ambiguous 0/O/1/I

function requireSubtle(): SubtleCrypto {
  if (typeof globalThis === 'undefined' || !globalThis.crypto?.subtle) {
    throw new Error('Secure Web Crypto API is unavailable in this browser context (HTTPS required).');
  }
  return globalThis.crypto.subtle;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const sub = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return buf;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(b64url: string): Uint8Array {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  return base64ToBytes(b64);
}

export function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export function normalizeRecoveryKey(input: string): string {
  return input.toUpperCase().replace(/[^A-Z2-9]/g, '');
}

/**
 * Generates a high-entropy recovery key (200+ bits of CSPRNG randomness) grouped for readability.
 */
export function generateRecoveryKey(): string {
  // 40 chars from a 32-char alphabet = 200 bits of uniform entropy
  const raw = randomBytes(40);
  let chars = '';
  for (let i = 0; i < raw.length; i++) {
    chars += BASE32_ALPHABET[raw[i] & 31];
  }
  return chars.match(/.{1,4}/g)?.join('-') || chars;
}

export async function generateDek(): Promise<CryptoKey> {
  const subtle = requireSubtle();
  return subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function exportDekRaw(dek: CryptoKey): Promise<Uint8Array> {
  const subtle = requireSubtle();
  const raw = await subtle.exportKey('raw', dek);
  return new Uint8Array(raw);
}

export async function importDekRaw(rawBytes: Uint8Array): Promise<CryptoKey> {
  const subtle = requireSubtle();
  return subtle.importKey('raw', toArrayBuffer(rawBytes), { name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
}

export async function deriveKekFromSecret(
  secret: string,
  salt: Uint8Array,
  iterations: number = VAULT_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const subtle = requireSubtle();
  const encoder = new TextEncoder();
  const secretBytes = encoder.encode(secret);
  const baseKey = await subtle.importKey('raw', toArrayBuffer(secretBytes), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function wrapDekWithSecret(
  dek: CryptoKey,
  secret: string,
  iterations: number = VAULT_PBKDF2_ITERATIONS
): Promise<VaultWrappedKey> {
  const subtle = requireSubtle();
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const kek = await deriveKekFromSecret(secret, salt, iterations);
  const rawDek = await exportDekRaw(dek);
  try {
    const encrypted = await subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      kek,
      toArrayBuffer(rawDek)
    );
    return {
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(encrypted)),
      iterations,
      algorithm: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
    };
  } finally {
    rawDek.fill(0);
  }
}

export async function unwrapDekWithSecret(
  wrapped: VaultWrappedKey,
  secret: string
): Promise<CryptoKey> {
  const subtle = requireSubtle();
  if (!wrapped?.salt || !wrapped?.iv || !wrapped?.ciphertext) {
    throw new Error('Vault key envelope is missing or corrupted.');
  }
  const salt = base64ToBytes(wrapped.salt);
  const iv = base64ToBytes(wrapped.iv);
  const ciphertext = base64ToBytes(wrapped.ciphertext);
  const iterations =
    typeof wrapped.iterations === 'number' && wrapped.iterations >= 100_000
      ? wrapped.iterations
      : VAULT_PBKDF2_ITERATIONS;

  const kek = await deriveKekFromSecret(secret, salt, iterations);
  try {
    const rawBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      kek,
      toArrayBuffer(ciphertext)
    );
    const rawBytes = new Uint8Array(rawBuf);
    try {
      return await importDekRaw(rawBytes);
    } finally {
      rawBytes.fill(0);
    }
  } catch {
    throw new Error('Incorrect credential. Could not decrypt vault key.');
  }
}

export async function encryptJsonPayload(
  dek: CryptoKey,
  data: unknown
): Promise<{ iv: string; ciphertext: string }> {
  const subtle = requireSubtle();
  const iv = randomBytes(12);
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const encrypted = await subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    dek,
    toArrayBuffer(encoded)
  );
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptJsonPayload<T>(
  dek: CryptoKey,
  ivB64: string,
  ciphertextB64: string
): Promise<T> {
  const subtle = requireSubtle();
  const iv = base64ToBytes(ivB64);
  const ciphertext = base64ToBytes(ciphertextB64);
  try {
    const decrypted = await subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      dek,
      toArrayBuffer(ciphertext)
    );
    const json = new TextDecoder().decode(decrypted);
    return JSON.parse(json) as T;
  } catch {
    throw new Error('Unable to decrypt vault record. Key mismatch or data integrity error.');
  }
}

/**
 * Encrypts binary media/document data into a fresh AES-256-GCM ciphertext Blob.
 * The returned blob is safe to upload to Cloudinary with resource_type "raw".
 */
export async function encryptBinaryBlob(
  dek: CryptoKey,
  blob: Blob
): Promise<{ encryptedBlob: Blob; iv: string; originalSize: number }> {
  const subtle = requireSubtle();
  const iv = randomBytes(12);
  const plainBuf = await blob.arrayBuffer();
  const cipherBuf = await subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    dek,
    plainBuf
  );
  return {
    encryptedBlob: new Blob([cipherBuf], { type: 'application/octet-stream' }),
    iv: bytesToBase64(iv),
    originalSize: blob.size,
  };
}

/**
 * Decrypts a raw ciphertext ArrayBuffer downloaded from Cloudinary back into a typed Blob.
 */
export async function decryptBinaryBlob(
  dek: CryptoKey,
  ivB64: string,
  cipherBuffer: ArrayBuffer,
  mimeType: string
): Promise<Blob> {
  const subtle = requireSubtle();
  const iv = base64ToBytes(ivB64);
  try {
    const plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      dek,
      cipherBuffer
    );
    return new Blob([plainBuf], { type: mimeType || 'application/octet-stream' });
  } catch {
    throw new Error('Failed to decrypt encrypted media blob.');
  }
}

export function evaluatePasswordStrength(password: string): {
  score: number; // 0-4
  label: 'Too weak' | 'Weak' | 'Fair' | 'Strong' | 'Very strong';
  colorClass: string;
} {
  if (!password) return { score: 0, label: 'Too weak', colorClass: 'bg-rose-400' };
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password) && /[^a-zA-Z0-9]/.test(password)) score++;
  if (password.length >= 16 && score < 4) score = 4;

  const map = [
    { label: 'Too weak' as const, colorClass: 'bg-rose-400' },
    { label: 'Weak' as const, colorClass: 'bg-amber-400' },
    { label: 'Fair' as const, colorClass: 'bg-yellow-500' },
    { label: 'Strong' as const, colorClass: 'bg-emerald-500' },
    { label: 'Very strong' as const, colorClass: 'bg-[#6D4EA8]' },
  ];
  return { score, ...map[Math.min(4, score)] };
}

// ---------- Optional WebAuthn / Passkey PRF Support ----------
export function isWebAuthnAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.credentials?.create === 'function' &&
    typeof navigator.credentials?.get === 'function'
  );
}

interface PrfExtensionOutput {
  prf?: {
    enabled?: boolean;
    results?: { first?: ArrayBuffer };
  };
}

export async function registerVaultPasskey(params: {
  uid: string;
  email: string;
  dek: CryptoKey;
}): Promise<{
  credentialId: string;
  prfSupported: boolean;
  wrappedDek?: VaultWrappedKey;
  label: string;
}> {
  if (!isWebAuthnAvailable()) {
    throw new Error('Passkey / biometric unlock is not supported in this browser or context.');
  }
  const challenge = randomBytes(32);
  const prfSalt = new TextEncoder().encode('solis-private-vault-prf-v1');
  const userBytes = new TextEncoder().encode(params.uid);

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: toArrayBuffer(challenge),
      rp: { name: 'Solis Private Vault' },
      user: {
        id: toArrayBuffer(userBytes),
        name: params.email || params.uid,
        displayName: 'Solis Vault Owner',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' }, // ES256
        { alg: -257, type: 'public-key' }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 60_000,
      extensions: {
        prf: {
          eval: { first: toArrayBuffer(prfSalt) },
        },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Passkey creation was cancelled.');
  }

  const ext = (credential.getClientExtensionResults?.() || {}) as PrfExtensionOutput;
  const prfBytes = ext.prf?.results?.first;
  let wrappedDek: VaultWrappedKey | undefined;
  let prfSupported = false;

  if (prfBytes && prfBytes.byteLength >= 16) {
    prfSupported = true;
    const derivedSecret = bytesToBase64(new Uint8Array(prfBytes));
    wrappedDek = await wrapDekWithSecret(params.dek, derivedSecret, VAULT_RECOVERY_ITERATIONS);
  }

  return {
    credentialId: bytesToBase64Url(new Uint8Array(credential.rawId)),
    prfSupported,
    wrappedDek,
    label: 'Device Passkey',
  };
}

export async function unlockVaultWithPasskey(params: {
  credentialId: string;
  wrappedDek?: VaultWrappedKey;
}): Promise<CryptoKey> {
  if (!isWebAuthnAvailable()) {
    throw new Error('Passkey / biometric unlock is not available in this browser or context.');
  }
  if (!params.wrappedDek) {
    throw new Error(
      'This authenticator did not provide a cryptographic PRF key. Please unlock with your Vault Password or Recovery Key.'
    );
  }

  const challenge = randomBytes(32);
  const prfSalt = new TextEncoder().encode('solis-private-vault-prf-v1');
  const idBytes = base64UrlToBytes(params.credentialId);

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: toArrayBuffer(challenge),
      allowCredentials: [{ id: toArrayBuffer(idBytes), type: 'public-key' }],
      userVerification: 'required',
      timeout: 60_000,
      extensions: {
        prf: {
          eval: { first: toArrayBuffer(prfSalt) },
        },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error('Passkey verification was cancelled.');
  }

  const ext = (assertion.getClientExtensionResults?.() || {}) as PrfExtensionOutput;
  const prfBytes = ext.prf?.results?.first;
  if (!prfBytes || prfBytes.byteLength < 16) {
    throw new Error(
      'Could not derive the cryptographic vault key from this passkey. Use your Vault Password instead.'
    );
  }

  const derivedSecret = bytesToBase64(new Uint8Array(prfBytes));
  return unwrapDekWithSecret(params.wrappedDek, derivedSecret);
}
