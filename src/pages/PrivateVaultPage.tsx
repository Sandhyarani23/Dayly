import { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Clock,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageCircle,
  NotebookPen,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useVault } from '../contexts/VaultContext';
import { useToast } from '../contexts/ToastContext';
import { saveEncryptedVaultItem } from '../lib/vault';
import type { VaultItemDecrypted, VaultItemKind } from '../types';
import { VaultLockScreen } from '../components/vault/VaultLockScreen';
import { VaultMediaModal } from '../components/vault/VaultMediaModal';
import { VaultRecorderModal } from '../components/vault/VaultRecorderModal';
import { VaultPrivacyModal } from '../components/vault/VaultPrivacyModal';

const VAULT_SECTIONS: Array<{
  id: VaultItemKind;
  label: string;
  icon: typeof Lock;
  emptyHint: string;
  accept?: string;
}> = [
  {
    id: 'photo',
    label: 'Private Photos',
    icon: ImageIcon,
    emptyHint: 'Upload encrypted photos or move photos from Gallery.',
    accept: 'image/*',
  },
  {
    id: 'video',
    label: 'Private Videos',
    icon: Film,
    emptyHint: 'Upload encrypted videos or move videos from Gallery.',
    accept: 'video/*',
  },
  {
    id: 'video-diary',
    label: 'Private Video Diaries',
    icon: Video,
    emptyHint: 'Record directly into your encrypted vault or move a video diary here.',
    accept: 'video/*,audio/*',
  },
  {
    id: 'chat',
    label: 'Private Chats',
    icon: MessageCircle,
    emptyHint: 'Move or copy Companion conversations here to hide and encrypt them.',
  },
  {
    id: 'journal',
    label: 'Private Journals',
    icon: BookOpen,
    emptyHint: 'Move or copy sensitive journals here with full revision snapshots preserved.',
  },
  {
    id: 'memory',
    label: 'Private Memories',
    icon: Sparkles,
    emptyHint: 'Move memories here so they stay excluded from ordinary AI retrieval.',
  },
  {
    id: 'note',
    label: 'Private Notes',
    icon: NotebookPen,
    emptyHint: 'Create encrypted notes that never leave your unlocked vault.',
  },
  {
    id: 'document',
    label: 'Private Documents',
    icon: FileText,
    emptyHint: 'Store encrypted PDFs, records, or sensitive files as opaque raw blobs.',
    accept: '.pdf,.txt,.md,.csv,.json,.doc,.docx,application/pdf,text/*',
  },
];

export function PrivateVaultPage() {
  const { user } = useAuth();
  const {
    config,
    isUnlocked,
    dek,
    items,
    itemsLoading,
    secondsUntilLock,
    refreshItems,
    lockVault,
  } = useVault();
  const { showToast } = useToast();

  const [activeSection, setActiveSection] = useState<VaultItemKind>('photo');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const [selectedItem, setSelectedItem] = useState<VaultItemDecrypted | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [recorderOpen, setRecorderOpen] = useState(false);
  const [newNoteOpen, setNewNoteOpen] = useState(false);

  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteFolder, setNoteFolder] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sectionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of VAULT_SECTIONS) counts[s.id] = 0;
    for (const it of items) {
      counts[it.meta.kind] = (counts[it.meta.kind] || 0) + 1;
    }
    return counts;
  }, [items]);

  const currentSectionItems = useMemo(
    () => items.filter((it) => it.meta.kind === activeSection),
    [items, activeSection]
  );

  const availableFolders = useMemo(() => {
    const set = new Set<string>();
    for (const it of currentSectionItems) {
      if (it.payload.folder) set.add(it.payload.folder);
    }
    return Array.from(set).sort();
  }, [currentSectionItems]);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const it of currentSectionItems) {
      for (const t of it.payload.tags || []) set.add(t);
    }
    return Array.from(set).sort();
  }, [currentSectionItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return currentSectionItems.filter((it) => {
      if (onlyFavorites && !it.meta.isFavorite) return false;
      if (selectedFolder !== 'all' && it.payload.folder !== selectedFolder) return false;
      if (selectedTag !== 'all' && !(it.payload.tags || []).includes(selectedTag)) return false;
      if (dateFilter && it.meta.date !== dateFilter) return false;
      if (!q) return true;
      return (
        (it.payload.title || '').toLowerCase().includes(q) ||
        (it.payload.body || '').toLowerCase().includes(q) ||
        (it.payload.folder || '').toLowerCase().includes(q) ||
        (it.payload.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [currentSectionItems, onlyFavorites, selectedFolder, selectedTag, dateFilter, searchQuery]);

  if (!isUnlocked) {
    return (
      <div className="min-h-[75vh] flex flex-col items-center justify-center py-4">
        <VaultLockScreen />
      </div>
    );
  }

  const activeMeta = VAULT_SECTIONS.find((s) => s.id === activeSection) || VAULT_SECTIONS[0];
  const hidePreviews = Boolean(config?.hideSensitivePreviews);

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !user?.uid || !dek) return;
    setUploading(true);
    setUploadPct(0);
    let okCount = 0;
    try {
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        await saveEncryptedVaultItem({
          uid: user.uid,
          dek,
          kind: activeSection,
          payload: {
            title: file.name.replace(/\.[^.]+$/, '') || 'Private File',
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            folder: selectedFolder !== 'all' ? selectedFolder : undefined,
            originalSection: 'vault',
          },
          rawFile: file,
          onProgress: setUploadPct,
        });
        okCount++;
      }
      await refreshItems();
      showToast(
        `${okCount} file${okCount === 1 ? '' : 's'} encrypted and saved to ${activeMeta.label}.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Encrypted upload failed.', 'error');
    } finally {
      setUploading(false);
      setUploadPct(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !dek) return;
    setSavingNote(true);
    try {
      await saveEncryptedVaultItem({
        uid: user.uid,
        dek,
        kind: activeSection === 'journal' ? 'journal' : 'note',
        payload: {
          title: noteTitle.trim() || 'Private Note',
          body: noteBody,
          folder: noteFolder.trim() || undefined,
          tags: noteTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 12),
          originalSection: 'vault',
        },
      });
      await refreshItems();
      setNoteTitle('');
      setNoteBody('');
      setNoteFolder('');
      setNoteTags('');
      setNewNoteOpen(false);
      showToast('Encrypted entry saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save entry.', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const lockLabel =
    secondsUntilLock === null
      ? 'Manual lock'
      : `Auto-lock ${Math.floor(secondsUntilLock / 60)}:${String(secondsUntilLock % 60).padStart(2, '0')}`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 rounded-3xl border border-[#DFD3EE] dark:border-[#342848] bg-gradient-to-br from-[#FBF8FE] via-[#F6F1FA] to-[#F4EFE6] dark:from-[#16101F] dark:via-[#140F1C] dark:to-[#110D16] p-4 sm:p-6 lg:p-8 text-[#2E1F47] dark:text-[#F4EEFC]"
    >
      {/* Top header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E3D8F0] dark:border-[#2C213D]">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#4B2E83] text-white flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <h1 className="font-serif-display text-2xl sm:text-3xl font-medium">
              Solis Private Vault
            </h1>
          </div>
          <p className="text-xs text-[#6B5B82] dark:text-[#BFAFD6] flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#4B2E83] dark:text-[#C4AFE9]" />
              AES-256-GCM Encrypted
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="w-3.5 h-3.5" />
              {lockLabel}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="px-3.5 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white/80 dark:bg-[#1E162B] hover:bg-[#EFE8F7] dark:hover:bg-[#281E38] text-xs font-medium flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#4B2E83] dark:text-[#C4AFE9]" />
            Privacy & Security
          </button>
          <button
            type="button"
            onClick={lockVault}
            className="px-3.5 py-2 rounded-xl bg-[#4B2E83] hover:bg-[#3C2469] text-white text-xs font-medium flex items-center gap-1.5"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock Now
          </button>
        </div>
      </header>

      {/* 8 Dedicated Vault Section Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {VAULT_SECTIONS.map((s) => {
          const Icon = s.icon;
          const active = activeSection === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setActiveSection(s.id);
                setSelectedFolder('all');
                setSelectedTag('all');
              }}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl border text-left transition-all ${
                active
                  ? 'border-[#4B2E83] bg-[#4B2E83] text-white shadow-sm'
                  : 'border-[#E2D6F0] dark:border-[#342848] bg-white/75 dark:bg-[#1B1424] text-[#4A3864] dark:text-[#D9CBEB] hover:bg-[#F1EAF9] dark:hover:bg-[#251C33]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="text-xs font-medium truncate">{s.label.replace('Private ', '')}</span>
              </span>
              <span
                className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-md ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-[#F0E8F8] dark:bg-[#2B203B] text-[#6B5B82] dark:text-[#C4AFE9]'
                }`}
              >
                {sectionCounts[s.id] || 0}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filters & primary action bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#7B6996] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${activeMeta.label.toLowerCase()}...`}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white/90 dark:bg-[#110C18] text-xs focus:outline-none focus:border-[#4B2E83]"
            />
          </div>

          {availableFolders.length > 0 && (
            <select
              value={selectedFolder}
              onChange={(e) => setSelectedFolder(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white/90 dark:bg-[#110C18] text-xs"
            >
              <option value="all">All folders</option>
              {availableFolders.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          )}

          {availableTags.length > 0 && (
            <select
              value={selectedTag}
              onChange={(e) => setSelectedTag(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white/90 dark:bg-[#110C18] text-xs"
            >
              <option value="all">All tags</option>
              {availableTags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          )}

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white/90 dark:bg-[#110C18] text-xs"
          />

          <button
            type="button"
            onClick={() => setOnlyFavorites((v) => !v)}
            className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 ${
              onlyFavorites
                ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                : 'border-[#D4C5E8] dark:border-[#413257] bg-white/90 dark:bg-[#110C18]'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-amber-400 text-amber-500' : ''}`} />
            Favourites
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeMeta.accept && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={activeMeta.accept}
                onChange={(e) => handleUploadFiles(e.target.files)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-[#4B2E83] hover:bg-[#3C2469] disabled:opacity-60 text-white text-xs font-medium flex items-center gap-1.5"
              >
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {uploading ? `Encrypting ${uploadPct}%` : 'Upload Encrypted'}
              </button>
            </>
          )}

          {activeSection === 'video-diary' && (
            <button
              type="button"
              onClick={() => setRecorderOpen(true)}
              className="px-3.5 py-2 rounded-xl border border-[#4B2E83] text-[#4B2E83] dark:text-[#D5C3F0] hover:bg-[#EFE8F7] dark:hover:bg-[#231B31] text-xs font-medium flex items-center gap-1.5"
            >
              <Video className="w-3.5 h-3.5" />
              Record Private Video
            </button>
          )}

          {(activeSection === 'note' || activeSection === 'journal') && (
            <button
              type="button"
              onClick={() => setNewNoteOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#4B2E83] hover:bg-[#3C2469] text-white text-xs font-medium flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              {activeSection === 'journal' ? 'New Private Journal' : 'New Private Note'}
            </button>
          )}
        </div>
      </div>

      {/* Items grid */}
      {itemsLoading ? (
        <div className="flex items-center justify-center py-20 text-sm text-[#6B5B82] dark:text-[#BFAFD6]">
          <Loader2 className="w-4 h-4 animate-spin mr-2" />
          Decrypting vault entries...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#D3C3E6] dark:border-[#3D2F53] bg-white/50 dark:bg-[#191322]/60 py-16 px-6 text-center space-y-2">
          <activeMeta.icon className="w-8 h-8 mx-auto text-[#8A73B0]" />
          <p className="text-sm font-medium text-[#382752] dark:text-[#E8DEF8]">
            No items in {activeMeta.label} yet
          </p>
          <p className="text-xs text-[#6B5B82] dark:text-[#BFAFD6] max-w-md mx-auto">
            {activeMeta.emptyHint}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredItems.map((item) => {
            const { meta, payload } = item;
            const Icon = activeMeta.icon;
            return (
              <button
                key={meta.id}
                type="button"
                onClick={() => setSelectedItem(item)}
                className="group text-left rounded-2xl border border-[#E0D4EF] dark:border-[#332746] bg-white/85 dark:bg-[#1A1324] hover:border-[#8E73BA] hover:shadow-sm p-4 space-y-2.5 transition-all"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#EFE7F8] dark:bg-[#291E3B] text-[#4B2E83] dark:text-[#C8B2EC] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-[#7D6A97] dark:text-[#B09FC9]">
                    {meta.isFavorite && <Star className="w-3 h-3 fill-amber-400 text-amber-500" />}
                    <span className="tabular-nums">{meta.date}</span>
                  </div>
                </div>

                <div>
                  <p className="text-sm font-medium truncate text-[#2E1F47] dark:text-[#F4EEFC]">
                    {payload.title}
                  </p>
                  <p
                    className={`text-xs text-[#6B5B82] dark:text-[#BFAFD6] line-clamp-2 mt-1 ${
                      hidePreviews ? 'blur-[4px] group-hover:blur-none transition-all' : ''
                    }`}
                  >
                    {payload.summary ||
                      payload.body ||
                      (meta.hasMedia
                        ? `${payload.mimeType || 'Encrypted file'} · ${(meta.sizeBytes / 1024).toFixed(0)} KB`
                        : 'Encrypted record')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] text-[#6B5B82] dark:text-[#BFAFD6]">
                  {payload.folder && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F2EBF9] dark:bg-[#271E36]">
                      <Folder className="w-2.5 h-2.5" />
                      {payload.folder}
                    </span>
                  )}
                  {(payload.tags || []).slice(0, 2).map((t) => (
                    <span
                      key={t}
                      className="px-2 py-0.5 rounded-md bg-[#F6F1FA] dark:bg-[#221A2F]"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* New private note/journal modal */}
      {newNoteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
          <form
            onSubmit={handleCreateNote}
            className="w-full max-w-lg rounded-3xl border border-[#D8C9EC] dark:border-[#3D2F53] bg-[#FCF9FF] dark:bg-[#171120] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-xl">
                {activeSection === 'journal' ? 'New Encrypted Journal' : 'New Encrypted Note'}
              </h3>
              <button
                type="button"
                onClick={() => setNewNoteOpen(false)}
                className="p-1.5 rounded-lg hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Title"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-sm focus:outline-none focus:border-[#4B2E83]"
            />
            <textarea
              rows={7}
              required
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder="Write privately. Encrypted on your device before saving..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-sm leading-relaxed focus:outline-none focus:border-[#4B2E83]"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={noteFolder}
                onChange={(e) => setNoteFolder(e.target.value)}
                placeholder="Folder (optional)"
                className="px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-xs"
              />
              <input
                type="text"
                value={noteTags}
                onChange={(e) => setNoteTags(e.target.value)}
                placeholder="Tags, comma separated"
                className="px-3 py-2 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewNoteOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#D4C5E8] text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingNote}
                className="px-4 py-2 rounded-xl bg-[#4B2E83] text-white text-xs font-medium flex items-center gap-1.5"
              >
                {savingNote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Encrypt & Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modals */}
      <VaultMediaModal
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        onChanged={() => {
          refreshItems();
        }}
      />
      <VaultRecorderModal
        open={recorderOpen}
        onClose={() => setRecorderOpen(false)}
        onSaved={() => refreshItems()}
      />
      <VaultPrivacyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </motion.div>
  );
}
