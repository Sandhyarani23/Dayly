import { useState } from 'react';
import { Copy, Loader2, Lock, MoveRight, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useVault } from '../../contexts/VaultContext';
import { useToast } from '../../contexts/ToastContext';
import {
  archiveConversationToVault,
  archiveJournalToVault,
  archiveMediaToVault,
  archiveMemoryToVault,
} from '../../lib/vault';
import type { Conversation, JournalEntry, MediaItem, MemoryItem } from '../../types';
import { VaultLockScreen } from './VaultLockScreen';

type SendTarget =
  | { type: 'journal'; item: JournalEntry }
  | { type: 'conversation'; item: Conversation }
  | { type: 'media'; item: MediaItem; vaultKind?: 'photo' | 'video' | 'video-diary' }
  | { type: 'memory'; item: MemoryItem };

interface SendToVaultButtonProps {
  target: SendTarget;
  label?: string;
  compact?: boolean;
  className?: string;
  onMoved?: () => void;
  onCopied?: () => void;
}

export function SendToVaultButton({
  target,
  label = 'Vault',
  compact = false,
  className = '',
  onMoved,
  onCopied,
}: SendToVaultButtonProps) {
  const { user } = useAuth();
  const { isUnlocked, dek, refreshItems } = useVault();
  const { showToast } = useToast();

  const [open, setOpen] = useState(false);
  const [busyMode, setBusyMode] = useState<'copy' | 'move' | null>(null);
  const [progress, setProgress] = useState(0);

  const execute = async (mode: 'copy' | 'move') => {
    if (!user?.uid || !dek) return;
    setBusyMode(mode);
    setProgress(0);
    try {
      if (target.type === 'journal') {
        await archiveJournalToVault({ uid: user.uid, dek, journal: target.item, mode });
      } else if (target.type === 'conversation') {
        await archiveConversationToVault({ uid: user.uid, dek, conversation: target.item, mode });
      } else if (target.type === 'media') {
        await archiveMediaToVault({
          uid: user.uid,
          dek,
          media: target.item,
          mode,
          vaultKind: target.vaultKind,
          onProgress: setProgress,
        });
      } else if (target.type === 'memory') {
        await archiveMemoryToVault({ uid: user.uid, dek, memory: target.item, mode });
      }

      await refreshItems();
      setOpen(false);
      if (mode === 'move') {
        showToast('Moved and encrypted in Private Vault. Original removed safely.', 'success');
        onMoved?.();
      } else {
        showToast('Encrypted copy saved to Private Vault.', 'success');
        onCopied?.();
      }
    } catch (err) {
      showToast(
        err instanceof Error
          ? `${err.message} Original item was kept untouched.`
          : 'Could not archive to vault. Original item was kept untouched.',
        'error'
      );
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        title="Copy or move to Private Vault"
        className={
          className ||
          `inline-flex items-center gap-1.5 rounded-lg border border-[#D4C5E8] dark:border-[#413257] bg-[#F7F2FC] dark:bg-[#221A30] text-[#4B2E83] dark:text-[#D5C3F0] hover:bg-[#ECE1F7] dark:hover:bg-[#2D223E] transition-colors ${
            compact ? 'p-1.5 text-xs' : 'px-2.5 py-1.5 text-xs font-medium'
          }`
        }
      >
        <Lock className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>{label}</span>}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          onClick={(e) => {
            e.stopPropagation();
            if (!busyMode) setOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-[#D8C9EC] dark:border-[#3D2F53] bg-[#FCF9FF] dark:bg-[#171120] p-5 sm:p-6 space-y-4 text-[#2E1F47] dark:text-[#F4EEFC]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-xl flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#4B2E83] dark:text-[#C4AFE9]" />
                Send to Private Vault
              </h3>
              <button
                type="button"
                disabled={Boolean(busyMode)}
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!isUnlocked ? (
              <div className="space-y-3">
                <p className="text-xs text-[#6B5B82] dark:text-[#BFAFD6]">
                  Unlock your Private Vault first so this item can be encrypted locally before moving
                  or copying.
                </p>
                <VaultLockScreen compact />
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-[#6B5B82] dark:text-[#BFAFD6]">
                  This item will be encrypted with AES-256-GCM and verified before any original is
                  removed. Vault items never appear in normal Gallery, Journal, Search, Community,
                  or AI memories.
                </p>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={Boolean(busyMode)}
                    onClick={() => execute('copy')}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] hover:bg-[#F3ECFA] dark:hover:bg-[#231B30] text-left transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Copy className="w-4 h-4 text-[#4B2E83] dark:text-[#C4AFE9]" />
                      <div>
                        <p className="text-sm font-medium">Copy to Private Vault</p>
                        <p className="text-[11px] text-[#6B5B82] dark:text-[#BFAFD6]">
                          Keeps the original in Solis and saves an encrypted backup.
                        </p>
                      </div>
                    </div>
                    {busyMode === 'copy' && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(busyMode)}
                    onClick={() => execute('move')}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#4B2E83] hover:bg-[#3C2469] text-white text-left transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <MoveRight className="w-4 h-4" />
                      <div>
                        <p className="text-sm font-medium">Move to Private Vault</p>
                        <p className="text-[11px] text-white/80">
                          Encrypts & verifies first, then removes the normal Solis copy.
                        </p>
                      </div>
                    </div>
                    {busyMode === 'move' && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                  </button>
                </div>

                {busyMode && target.type === 'media' && progress > 0 && (
                  <div className="space-y-1">
                    <div className="h-1.5 rounded-full bg-[#E8DEF4] overflow-hidden">
                      <div
                        className="h-full bg-[#4B2E83] transition-all"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-[#6B5B82] text-right tabular-nums">
                      Encrypting & uploading {progress}%
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
