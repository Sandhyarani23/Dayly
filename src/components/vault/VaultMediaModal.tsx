import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  Download,
  FileText,
  Loader2,
  Lock,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useVault } from '../../contexts/VaultContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../lib/api';
import {
  deleteVaultItem,
  downloadAndDecryptVaultBlob,
  restoreVaultItemToSolis,
  updateEncryptedVaultItem,
} from '../../lib/vault';
import type { VaultItemDecrypted } from '../../types';

interface VaultMediaModalProps {
  item: VaultItemDecrypted | null;
  onClose: () => void;
  onChanged: () => void;
}

export function VaultMediaModal({ item, onClose, onChanged }: VaultMediaModalProps) {
  const { user } = useAuth();
  const { dek, registerBlobUrl } = useVault();
  const { showToast } = useToast();

  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [decryptedBlob, setDecryptedBlob] = useState<Blob | null>(null);
  const [loadingBlob, setLoadingBlob] = useState(false);
  const [blobError, setBlobError] = useState<string | null>(null);

  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editFolder, setEditFolder] = useState('');
  const [editTags, setEditTags] = useState('');
  const [saving, setSaving] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Explicit per-item AI consent flow (vault items are NEVER sent to Gemini silently)
  const [showAiConsent, setShowAiConsent] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);

  useEffect(() => {
    setBlobUrl(null);
    setDecryptedBlob(null);
    setBlobError(null);
    setConfirmDelete(false);
    setShowAiConsent(false);
    setAiSummary(null);

    if (!item) return;
    setEditTitle(item.payload.title || '');
    setEditBody(item.payload.body || '');
    setEditFolder(item.payload.folder || '');
    setEditTags((item.payload.tags || []).join(', '));

    if (!item.meta.hasMedia || !item.meta.storageUrl || !item.payload.mediaIv || !dek) {
      return;
    }

    let cancelled = false;
    let localUrl = '';
    setLoadingBlob(true);
    downloadAndDecryptVaultBlob({
      dek,
      storageUrl: item.meta.storageUrl,
      mediaIv: item.payload.mediaIv,
      mimeType: item.payload.mimeType || 'application/octet-stream',
    })
      .then((blob) => {
        if (cancelled) return;
        localUrl = URL.createObjectURL(blob);
        registerBlobUrl(localUrl);
        setDecryptedBlob(blob);
        setBlobUrl(localUrl);
      })
      .catch((err) => {
        if (!cancelled) {
          setBlobError(err instanceof Error ? err.message : 'Could not decrypt media file.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingBlob(false);
      });

    return () => {
      cancelled = true;
      if (localUrl) {
        try {
          URL.revokeObjectURL(localUrl);
        } catch {
          // ignore
        }
      }
    };
  }, [item, dek, registerBlobUrl]);

  if (!item) return null;

  const { meta, payload } = item;
  const isImage = meta.kind === 'photo' || (payload.mimeType || '').startsWith('image/');
  const isVideo =
    meta.kind === 'video' || meta.kind === 'video-diary' || (payload.mimeType || '').startsWith('video/');
  const isAudio = (payload.mimeType || '').startsWith('audio/');
  const canRestore =
    meta.kind === 'journal' ||
    meta.kind === 'chat' ||
    meta.kind === 'memory' ||
    meta.kind === 'note' ||
    ((meta.kind === 'photo' || meta.kind === 'video' || meta.kind === 'video-diary') && meta.hasMedia);

  const handleSaveMeta = async () => {
    if (!user?.uid || !dek) return;
    setSaving(true);
    try {
      const tags = editTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 12);
      await updateEncryptedVaultItem({
        uid: user.uid,
        dek,
        meta,
        payload: {
          ...payload,
          title: editTitle.trim() || 'Untitled',
          body: editBody,
          folder: editFolder.trim() || undefined,
          tags,
        },
      });
      showToast('Encrypted changes saved.', 'success');
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save changes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFavorite = async () => {
    if (!user?.uid || !dek) return;
    try {
      await updateEncryptedVaultItem({
        uid: user.uid,
        dek,
        meta,
        payload,
        isFavorite: !meta.isFavorite,
      });
      onChanged();
    } catch {
      showToast('Could not update favorite state.', 'error');
    }
  };

  const handleExportDecrypted = () => {
    if (decryptedBlob) {
      const url = URL.createObjectURL(decryptedBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = payload.fileName || payload.title || `vault-${meta.id}`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Decrypted copy downloaded locally.', 'success');
      return;
    }

    const textExport = JSON.stringify(
      {
        kind: meta.kind,
        date: meta.date,
        ...payload,
      },
      null,
      2
    );
    const blob = new Blob([textExport], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(payload.title || meta.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Decrypted JSON exported locally.', 'success');
  };

  const handleRestore = async (removeFromVault: boolean) => {
    if (!user?.uid || !dek) return;
    setRestoring(true);
    try {
      const res = await restoreVaultItemToSolis({
        uid: user.uid,
        dek,
        item,
        removeFromVault,
      });
      showToast(
        removeFromVault
          ? `Restored to ${res.restoredSection} and removed from Private Vault.`
          : `Copied back to ${res.restoredSection}.`,
        'success'
      );
      onChanged();
      if (removeFromVault) onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Restore failed.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const handleDelete = async () => {
    if (!user?.uid) return;
    setDeleting(true);
    try {
      await deleteVaultItem(user.uid, meta);
      showToast('Permanently deleted from Private Vault.', 'success');
      onChanged();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete item.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleAuthorizedAiReflection = async () => {
    setAiBusy(true);
    try {
      const text = [
        payload.title,
        payload.body || '',
        payload.conversationSnapshot
          ? payload.conversationSnapshot.messages.map((m) => `${m.role}: ${m.content}`).join('\n')
          : '',
      ]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 8000);

      const res = await apiFetch<{ summary?: string; safeContent?: string }>('/api/ai/community-meta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, kind: 'journal' }),
      });
      setAiSummary(res.summary || 'Reflection generated.');
      setShowAiConsent(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not run AI reflection.', 'error');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-3 sm:p-6">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl border border-[#D8C9EC] dark:border-[#3D2F53] bg-[#FCF9FF] dark:bg-[#171120] text-[#2E1F47] dark:text-[#F4EEFC] shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 border-b border-[#E7DCF4] dark:border-[#2E233F] bg-[#FCF9FF]/95 dark:bg-[#171120]/95 backdrop-blur-sm">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 text-[#4B2E83] dark:text-[#C4AFE9] shrink-0" />
            <span className="text-xs font-medium uppercase tracking-wide text-[#6B5B82] dark:text-[#BFAFD6] truncate">
              Encrypted {meta.kind.replace('-', ' ')} · {meta.date}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleFavorite}
              aria-label="Toggle favorite"
              className="p-2 rounded-xl hover:bg-[#EFE7F8] dark:hover:bg-[#271E36]"
            >
              <Star
                className={`w-4 h-4 ${meta.isFavorite ? 'fill-amber-400 text-amber-500' : 'text-[#6B5B82]'}`}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-2 rounded-xl hover:bg-[#EFE7F8] dark:hover:bg-[#271E36]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Decrypted media preview */}
          {meta.hasMedia && (
            <div className="rounded-2xl overflow-hidden border border-[#E2D6F0] dark:border-[#342848] bg-[#16101F] min-h-[180px] flex items-center justify-center">
              {loadingBlob ? (
                <div className="flex items-center gap-2 py-12 text-[#DCCCF6] text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Decrypting media in memory...
                </div>
              ) : blobError ? (
                <p className="p-6 text-xs text-rose-300 text-center">{blobError}</p>
              ) : blobUrl && isImage ? (
                <img
                  src={blobUrl}
                  alt={payload.title}
                  className="max-h-[55vh] w-auto object-contain"
                />
              ) : blobUrl && isVideo ? (
                <video
                  src={blobUrl}
                  controls
                  playsInline
                  className="w-full max-h-[55vh] bg-black"
                />
              ) : blobUrl && isAudio ? (
                <div className="p-6 w-full">
                  <audio src={blobUrl} controls className="w-full" />
                </div>
              ) : (
                <div className="p-8 text-center text-[#DCCCF6] space-y-2">
                  <FileText className="w-10 h-10 mx-auto opacity-80" />
                  <p className="text-sm font-medium">{payload.fileName || payload.title}</p>
                  <p className="text-xs opacity-70">{payload.mimeType}</p>
                </div>
              )}
            </div>
          )}

          {/* Chat transcript preview */}
          {meta.kind === 'chat' && payload.conversationSnapshot && (
            <div className="rounded-2xl border border-[#E2D6F0] dark:border-[#342848] bg-white dark:bg-[#110C18] p-4 max-h-80 overflow-y-auto space-y-3">
              {payload.conversationSnapshot.messages.length === 0 ? (
                <p className="text-xs text-[#6B5B82]">No messages stored in this chat.</p>
              ) : (
                payload.conversationSnapshot.messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl px-3.5 py-2 text-xs leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[#EFE8F7] dark:bg-[#2B1F3D] ml-6'
                        : 'bg-[#F8F5FC] dark:bg-[#1B1424] mr-6 border border-[#E9E0F3] dark:border-[#2F243F]'
                    }`}
                  >
                    <p className="text-[10px] uppercase tracking-wide opacity-65 mb-0.5">
                      {m.role === 'user' ? 'You' : 'Companion'}
                      {m.attachmentName ? ` · ${m.attachmentName}` : ''}
                    </p>
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Editable encrypted fields */}
          <div className="space-y-3">
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Title"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-sm font-medium focus:outline-none focus:border-[#4B2E83]"
            />

            {meta.kind !== 'chat' && (
              <textarea
                rows={meta.kind === 'journal' || meta.kind === 'note' ? 8 : 3}
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                placeholder={meta.hasMedia ? 'Private description or caption...' : 'Encrypted content...'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-sm leading-relaxed focus:outline-none focus:border-[#4B2E83]"
              />
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={editFolder}
                onChange={(e) => setEditFolder(e.target.value)}
                placeholder="Folder / album (encrypted)"
                className="px-3.5 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-xs focus:outline-none focus:border-[#4B2E83]"
              />
              <input
                type="text"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
                placeholder="Tags, comma separated (encrypted)"
                className="px-3.5 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-xs focus:outline-none focus:border-[#4B2E83]"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveMeta}
                className="px-4 py-2 rounded-xl bg-[#4B2E83] hover:bg-[#3C2469] disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save Encrypted Changes
              </button>
            </div>
          </div>

          {/* Optional one-time AI summary result */}
          {aiSummary && (
            <div className="rounded-2xl border border-[#CFC0E5] dark:border-[#493A61] bg-[#F3ECFA] dark:bg-[#231B31] p-4 space-y-1">
              <p className="text-[11px] font-medium uppercase tracking-wide text-[#4B2E83] dark:text-[#CBB5EE] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> One-time AI Summary
              </p>
              <p className="text-xs leading-relaxed text-[#382752] dark:text-[#EFE7FA]">{aiSummary}</p>
            </div>
          )}

          {/* Explicit AI consent gate */}
          {showAiConsent && (
            <div className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>
                  Private Vault items are never sent to AI automatically. By confirming, the
                  decrypted text of <strong>this item only</strong> will be sent once to Gemini to
                  generate a short summary. It will not be saved to normal AI memories.
                </p>
              </div>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowAiConsent(false)}
                  className="px-3 py-1.5 rounded-lg text-xs border border-amber-300 dark:border-amber-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={handleAuthorizedAiReflection}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#4B2E83] text-white flex items-center gap-1.5"
                >
                  {aiBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Authorize AI for this item
                </button>
              </div>
            </div>
          )}

          {/* Permanent delete confirmation */}
          {confirmDelete && (
            <div className="rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 space-y-3">
              <p className="text-xs text-rose-900 dark:text-rose-200">
                Permanently delete <strong>{payload.title}</strong> and its encrypted cloud blob?
                This cannot be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 rounded-lg text-xs border border-rose-300 dark:border-rose-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-600 text-white flex items-center gap-1.5"
                >
                  {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Delete Permanently
                </button>
              </div>
            </div>
          )}

          {/* Footer actions */}
          <div className="pt-3 border-t border-[#E7DCF4] dark:border-[#2E233F] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportDecrypted}
                className="px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] text-xs font-medium hover:bg-[#F3ECFA] dark:hover:bg-[#231B30] flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export Decrypted
              </button>
              {canRestore && (
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => handleRestore(true)}
                  className="px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] text-xs font-medium hover:bg-[#F3ECFA] dark:hover:bg-[#231B30] flex items-center gap-1.5"
                >
                  {restoring ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArchiveRestore className="w-3.5 h-3.5" />
                  )}
                  Restore to Solis
                </button>
              )}
              {!meta.hasMedia && (
                <button
                  type="button"
                  onClick={() => setShowAiConsent(true)}
                  className="px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] text-xs font-medium text-[#4B2E83] dark:text-[#D5C3F0] hover:bg-[#F3ECFA] dark:hover:bg-[#231B30] flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  AI Summary (Opt-in)
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="px-3 py-2 rounded-xl text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
