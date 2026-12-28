import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { useVault } from '../../contexts/VaultContext';
import { useToast } from '../../contexts/ToastContext';
import { evaluatePasswordStrength, isWebAuthnAvailable } from '../../lib/vaultCrypto';

interface VaultLockScreenProps {
  compact?: boolean;
  onUnlocked?: () => void;
}

type UnlockTab = 'password' | 'pin' | 'recovery';

export function VaultLockScreen({ compact = false, onUnlocked }: VaultLockScreenProps) {
  const {
    config,
    configLoading,
    configError,
    hasVault,
    cooldownSeconds,
    failedAttempts,
    createVault,
    unlockWithPassword,
    unlockWithPin,
    unlockWithRecoveryKey,
    unlockWithPasskey,
    refreshConfig,
  } = useVault();
  const { showToast } = useToast();

  // Setup state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [optionalPin, setOptionalPin] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState(15);
  const [showNewPw, setShowNewPw] = useState(false);
  const [generatedRecoveryKey, setGeneratedRecoveryKey] = useState<string | null>(null);
  const [recoverySavedAck, setRecoverySavedAck] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  // Unlock state
  const [tab, setTab] = useState<UnlockTab>('password');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = evaluatePasswordStrength(newPassword);
  const canUsePasskey = Boolean(config?.passkey?.prfSupported && isWebAuthnAvailable());

  const handleCopyRecovery = async () => {
    if (!generatedRecoveryKey) return;
    try {
      await navigator.clipboard.writeText(generatedRecoveryKey);
      setCopiedRecovery(true);
      showToast('Recovery key copied. Store it somewhere safe offline.', 'success');
      window.setTimeout(() => setCopiedRecovery(false), 2500);
    } catch {
      showToast('Please select and copy your recovery key manually.', 'error');
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError('Choose a vault password of at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Vault passwords do not match.');
      return;
    }
    if (optionalPin && !/^\d{4,8}$/.test(optionalPin)) {
      setError('Optional PIN must be 4 to 8 digits.');
      return;
    }

    setBusy(true);
    try {
      const recoveryKey = await createVault({
        password: newPassword,
        pin: optionalPin || undefined,
        autoLockMinutes,
      });
      setGeneratedRecoveryKey(recoveryKey);
      setNewPassword('');
      setConfirmPassword('');
      setOptionalPin('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create Private Vault.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (tab === 'password') {
        await unlockWithPassword(password);
        setPassword('');
      } else if (tab === 'pin') {
        await unlockWithPin(pin);
        setPin('');
      } else {
        await unlockWithRecoveryKey(recoveryInput);
        setRecoveryInput('');
      }
      showToast('Private Vault unlocked.', 'success');
      onUnlocked?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unlock Private Vault.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasskeyUnlock = async () => {
    setError(null);
    setBusy(true);
    try {
      await unlockWithPasskey();
      showToast('Private Vault unlocked with passkey.', 'success');
      onUnlocked?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Passkey unlock failed.');
    } finally {
      setBusy(false);
    }
  };

  if (configLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-[#6B5B82] dark:text-[#C8BBE0]">
        <Loader2 className="w-5 h-5 animate-spin mr-2.5" />
        <span className="text-sm">Checking encrypted vault status...</span>
      </div>
    );
  }

  if (configError) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 rounded-2xl border border-[#DFD4EC] dark:border-[#3E3152] bg-[#FAF7FD] dark:bg-[#191322] text-center space-y-4">
        <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
        <p className="text-sm text-[#382752] dark:text-[#E8DEF8]">{configError}</p>
        <button
          type="button"
          onClick={() => refreshConfig()}
          className="px-4 py-2 rounded-xl bg-[#4B2E83] text-white text-sm font-medium hover:bg-[#3D246C]"
        >
          Retry
        </button>
      </div>
    );
  }

  // One-time Recovery Key backup screen right after vault creation
  if (generatedRecoveryKey) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        className="max-w-lg mx-auto my-8 rounded-3xl border border-[#D9CBEB] dark:border-[#3E3152] bg-gradient-to-b from-[#FAF6FD] to-[#F3ECFA] dark:from-[#1B1424] dark:to-[#140F1C] p-6 sm:p-8 shadow-sm space-y-6"
      >
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#4B2E83] text-[#FAF6FD] flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-serif-display text-2xl text-[#2E1F47] dark:text-[#F4EEFC]">
              Save Your Recovery Key
            </h2>
            <p className="text-sm text-[#6B5B82] dark:text-[#BFAFD6] mt-1">
              This is the only time we can display this key. Because Solis Private Vault uses real
              client-side encryption, a forgotten password cannot be reset without it.
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-[#CFC0E5] dark:border-[#493A61] bg-white/90 dark:bg-[#110C18] p-4 space-y-3">
          <code className="block font-mono text-sm sm:text-base tracking-wider text-center break-all text-[#2E1F47] dark:text-[#EFE7FA] select-all">
            {generatedRecoveryKey}
          </code>
          <button
            type="button"
            onClick={handleCopyRecovery}
            className="w-full py-2 rounded-xl border border-[#CFC0E5] dark:border-[#493A61] text-xs font-medium text-[#4B2E83] dark:text-[#D5C3F0] hover:bg-[#F3ECFA] dark:hover:bg-[#231B30] flex items-center justify-center gap-1.5"
          >
            {copiedRecovery ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedRecovery ? 'Copied to clipboard' : 'Copy Recovery Key'}
          </button>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-[#4A3864] dark:text-[#D5C7E8] cursor-pointer">
          <input
            type="checkbox"
            checked={recoverySavedAck}
            onChange={(e) => setRecoverySavedAck(e.target.checked)}
            className="mt-0.5 accent-[#4B2E83]"
          />
          <span>
            I have stored this recovery key safely offline and understand that Solis cannot recover
            my encrypted vault if I lose both my password and this key.
          </span>
        </label>

        <button
          type="button"
          disabled={!recoverySavedAck}
          onClick={() => {
            setGeneratedRecoveryKey(null);
            onUnlocked?.();
          }}
          className="w-full py-3 rounded-2xl bg-[#4B2E83] hover:bg-[#3C2469] disabled:opacity-45 text-white text-sm font-medium transition-colors"
        >
          Enter Private Vault
        </button>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={`${compact ? 'w-full' : 'max-w-md mx-auto my-6 sm:my-12'} rounded-3xl border border-[#DED2EC] dark:border-[#392C4C] bg-gradient-to-b from-[#FCF9FF] via-[#F6F0FA] to-[#F3EDE4] dark:from-[#1B1425] dark:via-[#16111F] dark:to-[#120E18] p-6 sm:p-8 shadow-sm`}
    >
      <div className="text-center space-y-2 mb-6">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[#4B2E83] text-[#FAF6FD] flex items-center justify-center shadow-sm">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="font-serif-display text-2xl sm:text-3xl font-medium text-[#2E1F47] dark:text-[#F4EEFC]">
          {hasVault ? 'Solis Private Vault' : 'Create Private Vault'}
        </h1>
        <p className="text-xs sm:text-sm text-[#6B5B82] dark:text-[#BFAFD6] leading-relaxed">
          {hasVault
            ? 'Your private items are encrypted with AES-256-GCM before leaving your device.'
            : 'Protect sensitive photos, videos, chats, journals, and notes with a separate vault password.'}
        </p>
      </div>

      {!hasVault ? (
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#4A3864] dark:text-[#D5C7E8]">
              Vault Password
            </label>
            <div className="relative">
              <input
                type={showNewPw ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-sm text-[#2E1F47] dark:text-[#F4EEFC] focus:outline-none focus:border-[#4B2E83]"
              />
              <button
                type="button"
                onClick={() => setShowNewPw((v) => !v)}
                aria-label={showNewPw ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7D6A97] hover:text-[#4B2E83]"
              >
                {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {newPassword && (
              <div className="space-y-1 pt-1">
                <div className="flex gap-1">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className={`h-1.5 flex-1 rounded-full transition-colors ${
                        idx < Math.max(1, strength.score)
                          ? strength.colorClass
                          : 'bg-[#E7DDF2] dark:bg-[#2F243E]'
                      }`}
                    />
                  ))}
                </div>
                <p className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6]">
                  Strength: {strength.label}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#4A3864] dark:text-[#D5C7E8]">
              Confirm Vault Password
            </label>
            <input
              type={showNewPw ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat your vault password"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-sm text-[#2E1F47] dark:text-[#F4EEFC] focus:outline-none focus:border-[#4B2E83]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#4A3864] dark:text-[#D5C7E8]">
                Optional PIN (4–8 digits)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={optionalPin}
                onChange={(e) => setOptionalPin(e.target.value.replace(/\D/g, ''))}
                placeholder="Optional"
                className="w-full px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-sm text-[#2E1F47] dark:text-[#F4EEFC] focus:outline-none focus:border-[#4B2E83]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#4A3864] dark:text-[#D5C7E8]">
                Auto-lock
              </label>
              <select
                value={autoLockMinutes}
                onChange={(e) => setAutoLockMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-sm text-[#2E1F47] dark:text-[#F4EEFC] focus:outline-none focus:border-[#4B2E83]"
              >
                <option value={1}>1 min</option>
                <option value={5}>5 min</option>
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
                <option value={60}>1 hour</option>
                <option value={0}>Manual only</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl bg-[#EFE8F7] dark:bg-[#231B31] px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-[#564373] dark:text-[#CEBEE6]">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#4B2E83] dark:text-[#BFA8E8]" />
            <span>
              Your password and PIN are never saved in plaintext. A random 256-bit encryption key is
              created locally on your device.
            </span>
          </div>

          {error && (
            <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-2xl bg-[#4B2E83] hover:bg-[#3C2469] disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            {busy ? 'Generating encrypted vault...' : 'Create Encrypted Vault'}
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex rounded-xl bg-[#ECE3F6] dark:bg-[#231B30] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setTab('password');
                setError(null);
              }}
              className={`flex-1 py-1.5 rounded-lg transition-colors ${
                tab === 'password'
                  ? 'bg-white dark:bg-[#36284A] text-[#2E1F47] dark:text-[#F4EEFC] shadow-sm'
                  : 'text-[#6B5B82] dark:text-[#BFAFD6]'
              }`}
            >
              Password
            </button>
            {config?.pinEnabled && (
              <button
                type="button"
                onClick={() => {
                  setTab('pin');
                  setError(null);
                }}
                className={`flex-1 py-1.5 rounded-lg transition-colors ${
                  tab === 'pin'
                    ? 'bg-white dark:bg-[#36284A] text-[#2E1F47] dark:text-[#F4EEFC] shadow-sm'
                    : 'text-[#6B5B82] dark:text-[#BFAFD6]'
                }`}
              >
                PIN
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setTab('recovery');
                setError(null);
              }}
              className={`flex-1 py-1.5 rounded-lg transition-colors ${
                tab === 'recovery'
                  ? 'bg-white dark:bg-[#36284A] text-[#2E1F47] dark:text-[#F4EEFC] shadow-sm'
                  : 'text-[#6B5B82] dark:text-[#BFAFD6]'
              }`}
            >
              Recovery
            </button>
          </div>

          <form onSubmit={handleUnlockSubmit} className="space-y-3.5">
            {tab === 'password' && (
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  autoFocus
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter vault password"
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-sm text-[#2E1F47] dark:text-[#F4EEFC] focus:outline-none focus:border-[#4B2E83]"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7D6A97] hover:text-[#4B2E83]"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            )}

            {tab === 'pin' && (
              <input
                type="password"
                autoFocus
                inputMode="numeric"
                required
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="Enter your PIN"
                className="w-full px-3.5 py-2.5 text-center tracking-[0.4em] rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-base text-[#2E1F47] dark:text-[#F4EEFC] focus:outline-none focus:border-[#4B2E83]"
              />
            )}

            {tab === 'recovery' && (
              <div className="space-y-1.5">
                <textarea
                  autoFocus
                  rows={2}
                  required
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value)}
                  placeholder="XXXX-XXXX-XXXX-XXXX-..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] font-mono text-xs text-[#2E1F47] dark:text-[#F4EEFC] focus:outline-none focus:border-[#4B2E83]"
                />
                {config?.recoveryKeyHint && (
                  <p className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6]">
                    Backup key ends in: <span className="font-mono">{config.recoveryKeyHint}</span>
                  </p>
                )}
              </div>
            )}

            {error && (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            {cooldownSeconds > 0 && (
              <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 rounded-xl px-3 py-2">
                Security pause active: try again in {cooldownSeconds}s.
              </p>
            )}

            {failedAttempts > 0 && cooldownSeconds === 0 && (
              <p className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6] text-center">
                {failedAttempts} failed unlock attempt{failedAttempts === 1 ? '' : 's'} this session.
              </p>
            )}

            <button
              type="submit"
              disabled={busy || cooldownSeconds > 0}
              className="w-full py-3 rounded-2xl bg-[#4B2E83] hover:bg-[#3C2469] disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
              {busy ? 'Decrypting key...' : 'Unlock Vault'}
            </button>
          </form>

          {canUsePasskey && (
            <button
              type="button"
              disabled={busy}
              onClick={handlePasskeyUnlock}
              className="w-full py-2.5 rounded-2xl border border-[#D4C5E8] dark:border-[#413257] bg-white/80 dark:bg-[#231B30] hover:bg-[#F3ECFA] dark:hover:bg-[#2D223D] text-xs font-medium text-[#4B2E83] dark:text-[#E0D2F7] flex items-center justify-center gap-2 transition-colors"
            >
              <Fingerprint className="w-4 h-4" />
              Unlock with Passkey / Biometrics
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
}
