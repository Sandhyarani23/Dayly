import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useVault } from '../../contexts/VaultContext';
import { useToast } from '../../contexts/ToastContext';
import { evaluatePasswordStrength, isWebAuthnAvailable } from '../../lib/vaultCrypto';

interface VaultPrivacyModalProps {
  open: boolean;
  onClose: () => void;
}

export function VaultPrivacyModal({ open, onClose }: VaultPrivacyModalProps) {
  const {
    config,
    items,
    secondsUntilLock,
    updateSettings,
    changePassword,
    configurePin,
    disablePin,
    rotateRecoveryKey,
    registerPasskey,
    disablePasskey,
    lockVault,
  } = useVault();
  const { showToast } = useToast();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!open || !config) return null;

  const strength = evaluatePasswordStrength(newPassword);
  const webAuthnOk = isWebAuthnAvailable();
  const totalBytes = items.reduce((acc, i) => acc + (i.meta.sizeBytes || 0), 0);
  const totalLabel =
    totalBytes < 1024 * 1024
      ? `${(totalBytes / 1024).toFixed(1)} KB`
      : `${(totalBytes / (1024 * 1024)).toFixed(2)} MB`;

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      showToast('New password must be at least 8 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPw) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    setBusy('password');
    try {
      await changePassword(newPassword);
      setNewPassword('');
      setConfirmPw('');
      showToast('Vault password updated. Your encryption key was safely re-wrapped.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change password.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleSetPin = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,8}$/.test(pinInput)) {
      showToast('PIN must be 4 to 8 digits.', 'error');
      return;
    }
    setBusy('pin');
    try {
      await configurePin(pinInput);
      setPinInput('');
      showToast('Optional PIN enabled.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not set PIN.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleRotateRecovery = async () => {
    setBusy('recovery');
    try {
      const key = await rotateRecoveryKey();
      setNewRecoveryKey(key);
      showToast('New recovery key generated. Save it offline immediately.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not rotate recovery key.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleEnrollPasskey = async () => {
    setBusy('passkey');
    try {
      const prfSupported = await registerPasskey();
      if (prfSupported) {
        showToast('Passkey registered with real PRF encryption support.', 'success');
      } else {
        showToast(
          'Passkey registered, but this browser/device does not expose the WebAuthn PRF key extension. Password unlock remains required.',
          'error'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Passkey registration failed or blocked.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-3 sm:p-6">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-[#D8C9EC] dark:border-[#3D2F53] bg-[#FCF9FF] dark:bg-[#171120] text-[#2E1F47] dark:text-[#F4EEFC] p-5 sm:p-7 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#4B2E83] dark:text-[#C4AFE9]" />
            <h2 className="font-serif-display text-2xl">Privacy & Security Dashboard</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-black/5">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary stats */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-[#F2EBF9] dark:bg-[#231B31] p-3.5">
            <p className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6]">Encrypted Items</p>
            <p className="text-xl font-semibold mt-0.5 tabular-nums">{items.length}</p>
          </div>
          <div className="rounded-2xl bg-[#F2EBF9] dark:bg-[#231B31] p-3.5">
            <p className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6]">Vault Size</p>
            <p className="text-xl font-semibold mt-0.5 tabular-nums">{totalLabel}</p>
          </div>
          <div className="rounded-2xl bg-[#F2EBF9] dark:bg-[#231B31] p-3.5">
            <p className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6]">Auto-Lock</p>
            <p className="text-xl font-semibold mt-0.5 tabular-nums">
              {secondsUntilLock === null
                ? 'Manual'
                : `${Math.floor(secondsUntilLock / 60)}:${String(secondsUntilLock % 60).padStart(2, '0')}`}
            </p>
          </div>
        </div>

        {/* Privacy toggles */}
        <div className="space-y-3 rounded-2xl border border-[#E2D6F0] dark:border-[#342848] p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6B5B82] dark:text-[#BFAFD6]">
            Lock & Privacy Controls
          </h3>
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">Inactivity Auto-Lock</p>
              <p className="text-xs text-[#6B5B82] dark:text-[#BFAFD6]">
                Clears the decryption key from memory automatically.
              </p>
            </div>
            <select
              value={config.autoLockMinutes}
              onChange={(e) => updateSettings({ autoLockMinutes: Number(e.target.value) })}
              className="px-3 py-1.5 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-xs"
            >
              <option value={1}>1 min</option>
              <option value={5}>5 min</option>
              <option value={15}>15 min</option>
              <option value={30}>30 min</option>
              <option value={60}>1 hour</option>
              <option value={0}>Manual only</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium">Lock when tab is hidden</p>
              <p className="text-xs text-[#6B5B82] dark:text-[#BFAFD6]">
                Immediately locks the vault when switching apps or browser tabs.
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.lockOnTabHidden}
              onChange={(e) => updateSettings({ lockOnTabHidden: e.target.checked })}
              className="w-4 h-4 accent-[#4B2E83]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium">Blur previews by default</p>
              <p className="text-xs text-[#6B5B82] dark:text-[#BFAFD6]">
                Hides sensitive text previews in the vault grid until opened.
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.hideSensitivePreviews}
              onChange={(e) => updateSettings({ hideSensitivePreviews: e.target.checked })}
              className="w-4 h-4 accent-[#4B2E83]"
            />
          </label>
        </div>

        {/* Change password */}
        <form
          onSubmit={handlePasswordChange}
          className="space-y-3 rounded-2xl border border-[#E2D6F0] dark:border-[#342848] p-4"
        >
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6B5B82] dark:text-[#BFAFD6]">
            Change Vault Password
          </h3>
          <div className="grid sm:grid-cols-2 gap-2.5">
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-xs"
            />
            <input
              type="password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              placeholder="Confirm new password"
              className="px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-xs"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#6B5B82]">
              {newPassword ? `Strength: ${strength.label}` : 'Re-wraps your key without re-encrypting files.'}
            </span>
            <button
              type="submit"
              disabled={busy === 'password'}
              className="px-3.5 py-1.5 rounded-xl bg-[#4B2E83] text-white text-xs font-medium flex items-center gap-1.5"
            >
              {busy === 'password' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Update Password
            </button>
          </div>
        </form>

        {/* Optional PIN */}
        <div className="space-y-3 rounded-2xl border border-[#E2D6F0] dark:border-[#342848] p-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6B5B82] dark:text-[#BFAFD6]">
                Optional Unlock PIN
              </h3>
              <p className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6] mt-0.5">
                {config.pinEnabled
                  ? 'PIN unlock is enabled (shorter numeric PINs have lower entropy than a strong password).'
                  : 'Add an optional 4–8 digit convenience PIN.'}
              </p>
            </div>
            {config.pinEnabled && (
              <button
                type="button"
                onClick={async () => {
                  await disablePin();
                  showToast('PIN unlock disabled.', 'success');
                }}
                className="text-xs text-rose-600 hover:underline"
              >
                Remove PIN
              </button>
            )}
          </div>
          <form onSubmit={handleSetPin} className="flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="4–8 digits"
              className="flex-1 px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-xs"
            />
            <button
              type="submit"
              disabled={busy === 'pin'}
              className="px-3.5 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] text-xs font-medium hover:bg-[#F2EBF9]"
            >
              {config.pinEnabled ? 'Update PIN' : 'Enable PIN'}
            </button>
          </form>
        </div>

        {/* Recovery key & Passkey */}
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[#E2D6F0] dark:border-[#342848] p-4 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6B5B82] dark:text-[#BFAFD6] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5" /> Recovery Key
            </h3>
            <p className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6]">
              Current backup ends in <span className="font-mono">{config.recoveryKeyHint || '—'}</span>.
            </p>
            <button
              type="button"
              disabled={busy === 'recovery'}
              onClick={handleRotateRecovery}
              className="w-full py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] text-xs font-medium hover:bg-[#F2EBF9] dark:hover:bg-[#231B31]"
            >
              {busy === 'recovery' ? 'Generating...' : 'Regenerate Recovery Key'}
            </button>
            {newRecoveryKey && (
              <div className="rounded-xl bg-[#F2EBF9] dark:bg-[#231B31] p-2.5 space-y-1.5">
                <code className="block font-mono text-[10px] break-all select-all">{newRecoveryKey}</code>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(newRecoveryKey);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  }}
                  className="text-[11px] text-[#4B2E83] dark:text-[#D5C3F0] flex items-center gap-1"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy new key'}
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#E2D6F0] dark:border-[#342848] p-4 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#6B5B82] dark:text-[#BFAFD6] flex items-center gap-1.5">
              <Fingerprint className="w-3.5 h-3.5" /> Passkey / Biometrics
            </h3>
            <p className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6]">
              {!webAuthnOk
                ? 'Not available in this browser or iframe context.'
                : config.passkey
                  ? config.passkey.prfSupported
                    ? 'Enabled with cryptographic PRF key wrapping.'
                    : 'Registered, but authenticator lacks PRF encryption support.'
                  : 'Use your device passkey where WebAuthn PRF is supported.'}
            </p>
            {config.passkey ? (
              <button
                type="button"
                onClick={async () => {
                  await disablePasskey();
                  showToast('Passkey removed.', 'success');
                }}
                className="w-full py-2 rounded-xl border border-rose-300 text-xs text-rose-600"
              >
                Remove Passkey
              </button>
            ) : (
              <button
                type="button"
                disabled={!webAuthnOk || busy === 'passkey'}
                onClick={handleEnrollPasskey}
                className="w-full py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] text-xs font-medium disabled:opacity-45 hover:bg-[#F2EBF9] dark:hover:bg-[#231B31]"
              >
                {busy === 'passkey' ? 'Waiting for device...' : 'Register Passkey'}
              </button>
            )}
          </div>
        </div>

        {/* Honest encryption & limitations summary */}
        <div className="rounded-2xl bg-[#F4EEF9] dark:bg-[#21182D] p-4 text-[11px] leading-relaxed text-[#544171] dark:text-[#CEBEE6] space-y-1.5">
          <p className="font-semibold text-[#2E1F47] dark:text-[#F4EEFC]">
            Encryption Format & Limitations
          </p>
          <p>
            Every record payload and uploaded media file is encrypted locally using Web Crypto
            AES-256-GCM with fresh 12-byte IVs. Your 256-bit Data Encryption Key is wrapped with
            PBKDF2-SHA256 (600,000 iterations) and kept only in memory while unlocked. Encrypted
            media blobs are stored in Cloudinary as opaque <code>raw</code> binaries.
          </p>
          <p>
            Vault entries are strictly excluded from normal Gallery, Journal, Memories, Global
            Search, Community feeds, and automatic AI memory retrieval. Note: if both your vault
            password and recovery key are lost, encrypted contents cannot be recovered.
          </p>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              lockVault();
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-[#4B2E83] text-white text-xs font-medium flex items-center gap-1.5"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock Vault Now
          </button>
        </div>
      </div>
    </div>
  );
}
