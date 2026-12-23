import React, { useState } from 'react';
import { Download, Trash2, Save, Plus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { deleteMemory, exportAllUserData, saveMemory } from '../lib/firestore';
import {
  LANGUAGES,
  MEMORY_CATEGORIES,
  PERSONALITIES,
  RESPONSE_LENGTHS,
  TTS_VOICES,
  WRITING_STYLES,
} from '../lib/constants';
import { getSavedVoiceConsent, setLocalVoiceConsent } from '../components/VoiceInputButton';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type {
  MemoryCategory,
  PersonalityType,
  ResponseLengthType,
  TtsVoice,
  VoiceAccessConsent,
  WritingStyleType,
} from '../types';

export function SettingsPage() {
  const { user, profile, settings, saveProfile, saveSettings, deleteAccount } = useAuth();
  const { memories, refreshMemories } = useData();
  const { showToast } = useToast();

  // Profile form
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [photoURL, setPhotoURL] = useState(profile?.photoURL || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Preferences form
  const [appName, setAppName] = useState(settings.appName || 'Solis');
  const [theme, setTheme] = useState(settings.theme);
  const [personality, setPersonality] = useState<PersonalityType>(settings.personality);
  const [writingStyle, setWritingStyle] = useState<WritingStyleType>(settings.writingStyle);
  const [responseLength, setResponseLength] = useState<ResponseLengthType>(settings.responseLength || 'balanced');
  const [customInstructions, setCustomInstructions] = useState(settings.customInstructions || '');
  const [language, setLanguage] = useState(settings.language || 'English');
  const [ttsVoice, setTtsVoice] = useState<TtsVoice>(settings.ttsVoice || 'Kore');
  const [voiceAccessConsent, setVoiceAccessConsent] = useState<VoiceAccessConsent>(
    getSavedVoiceConsent(user?.uid, settings.voiceAccessConsent)
  );
  const [autoSpeakReplies, setAutoSpeakReplies] = useState(Boolean(settings.autoSpeakReplies));
  const [memoryEnabled, setMemoryEnabled] = useState(settings.memoryEnabled);
  const [journalContextEnabled, setJournalContextEnabled] = useState(settings.journalContextEnabled);
  const [notificationsEnabled, setNotificationsEnabled] = useState(settings.notificationsEnabled);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Memory add/edit
  const [newMemCat, setNewMemCat] = useState<MemoryCategory>('preference');
  const [newMemText, setNewMemText] = useState('');
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemText, setEditingMemText] = useState('');

  // Export & Delete account
  const [exporting, setExporting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await saveProfile({ displayName, bio, photoURL });
      showToast('Profile updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      setLocalVoiceConsent(user?.uid, voiceAccessConsent);
      await saveSettings({
        appName: appName.trim() || 'Solis',
        theme,
        personality,
        writingStyle,
        responseLength,
        customInstructions: customInstructions.trim(),
        language,
        ttsVoice,
        voiceAccessConsent,
        autoSpeakReplies,
        memoryEnabled,
        journalContextEnabled,
        notificationsEnabled,
      });
      showToast('Preferences saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save preferences.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleExportData = async () => {
    if (!user) return;
    setExporting(true);
    try {
      const payload = await exportAllUserData(user.uid);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `solis-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Your data export has downloaded.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await deleteAccount();
      showToast('Your account and private data have been deleted.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Please sign out and back in before deleting your account.',
        'error'
      );
    } finally {
      setDeletingAccount(false);
      setConfirmDeleteOpen(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <header>
        <h1 className="font-serif-display text-3xl font-normal">Settings</h1>
        <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mt-1">
          Personalize your sanctuary, companion tone, privacy, memories, and data.
        </p>
      </header>

      {/* Profile */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-4"
      >
        <h2 className="font-serif-display text-xl font-medium">Personal profile</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">Display name</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">Profile picture URL</label>
            <input
              value={photoURL}
              onChange={(e) => setPhotoURL(e.target.value)}
              placeholder="https://..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            />
          </div>
        </div>
        <div>
          <label className="text-xs text-[#6E6A63] block mb-1">Short bio</label>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="A few words about your current season of life..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2F5D50] text-white text-sm font-medium"
          >
            <Save className="w-4 h-4" />
            {savingProfile ? 'Saving...' : 'Save profile'}
          </button>
        </div>
      </form>

      {/* Branding, Theme & AI Companion */}
      <form
        onSubmit={handleSavePrefs}
        className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-5"
      >
        <h2 className="font-serif-display text-xl font-medium">Appearance &amp; AI companion</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">Application name</label>
            <input
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              maxLength={40}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">Theme</label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'light' | 'dark' | 'system')}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System default</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">AI personality</label>
            <select
              value={personality}
              onChange={(e) => setPersonality(e.target.value as PersonalityType)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            >
              {PERSONALITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.value} — {p.desc}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">AI writing style</label>
            <select
              value={writingStyle}
              onChange={(e) => setWritingStyle(e.target.value as WritingStyleType)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            >
              {WRITING_STYLES.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.value} — {w.desc}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">Spoken voice (TTS)</label>
            <select
              value={ttsVoice}
              onChange={(e) => setTtsVoice(e.target.value as TtsVoice)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            >
              {TTS_VOICES.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.value} — {v.desc}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">Response length &amp; style</label>
            <select
              value={responseLength}
              onChange={(e) => setResponseLength(e.target.value as ResponseLengthType)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            >
              {RESPONSE_LENGTHS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label} — {r.desc}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">Voice / microphone access</label>
            <select
              value={voiceAccessConsent}
              onChange={(e) => setVoiceAccessConsent(e.target.value as VoiceAccessConsent)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            >
              <option value="unset">Ask once when talking to companion</option>
              <option value="granted">Allowed &amp; remembered</option>
              <option value="denied">Off (do not prompt)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs text-[#6E6A63] block mb-1">
            Custom instructions — how you want your AI companion to behave
          </label>
          <textarea
            rows={3}
            maxLength={1000}
            value={customInstructions}
            onChange={(e) => setCustomInstructions(e.target.value)}
            placeholder="e.g. Speak gently like a thoughtful mentor, ask one reflective follow-up question, avoid overly cheerful clichés..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm leading-relaxed"
          />
          <p className="text-[11px] text-[#6E6A63] mt-1 text-right font-mono tabular-nums">
            {customInstructions.length}/1000
          </p>
        </div>

        <div className="space-y-3 pt-3 border-t border-[#E6E2DA] dark:border-[#2A302C] text-sm">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSpeakReplies}
              onChange={(e) => setAutoSpeakReplies(e.target.checked)}
              className="accent-[#2F5D50]"
            />
            <span>Automatically read new companion replies aloud</span>
          </label>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={memoryEnabled}
              onChange={(e) => setMemoryEnabled(e.target.checked)}
              className="accent-[#2F5D50]"
            />
            <span>Share approved persistent memories with the AI companion</span>
          </label>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={journalContextEnabled}
              onChange={(e) => setJournalContextEnabled(e.target.checked)}
              className="accent-[#2F5D50]"
            />
            <span>Share recent journal summaries for context-aware replies</span>
          </label>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={notificationsEnabled}
              onChange={(e) => setNotificationsEnabled(e.target.checked)}
              className="accent-[#2F5D50]"
            />
            <span>Enable reminder notification preferences</span>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingPrefs}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2F5D50] text-white text-sm font-medium"
          >
            <Save className="w-4 h-4" />
            {savingPrefs ? 'Saving...' : 'Save preferences'}
          </button>
        </div>
      </form>

      {/* Memory Management */}
      <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-4">
        <h2 className="font-serif-display text-xl font-medium">Memory management</h2>
        <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
          View, edit, or delete facts your AI companion is allowed to remember. Nothing is shared across accounts.
        </p>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!user || !newMemText.trim()) return;
            await saveMemory(user.uid, {
              category: newMemCat,
              content: newMemText.trim(),
              approved: true,
              source: 'manual',
            });
            setNewMemText('');
            await refreshMemories();
            showToast('Memory saved.', 'success');
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <select
            value={newMemCat}
            onChange={(e) => setNewMemCat(e.target.value as MemoryCategory)}
            className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          >
            {MEMORY_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <input
            value={newMemText}
            onChange={(e) => setNewMemText(e.target.value)}
            placeholder="Add a personal fact, goal, or preference..."
            className="flex-1 px-3.5 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F5D50] text-white text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </form>

        <div className="divide-y divide-[#E6E2DA] dark:divide-[#2A302C]">
          {memories.length === 0 ? (
            <p className="text-sm text-[#6E6A63] py-3">No memories stored yet.</p>
          ) : (
            memories.map((mem) => (
              <div key={mem.id} className="py-3 flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] text-[#6E6A63] mb-1">
                    {mem.category} · {mem.source === 'manual' ? 'Added by you' : 'Approved suggestion'}
                  </p>
                  {editingMemId === mem.id ? (
                    <div className="flex gap-2">
                      <input
                        value={editingMemText}
                        onChange={(e) => setEditingMemText(e.target.value)}
                        className="flex-1 px-3 py-1.5 rounded-lg border border-[#E6E2DA] text-sm bg-[#FAF9F6] dark:bg-[#121513]"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user || !editingMemText.trim()) return;
                          await saveMemory(
                            user.uid,
                            {
                              category: mem.category,
                              content: editingMemText.trim(),
                              approved: mem.approved,
                              source: mem.source,
                            },
                            mem.id
                          );
                          setEditingMemId(null);
                          await refreshMemories();
                          showToast('Memory updated.', 'success');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#2F5D50] text-white text-xs"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <p className="text-sm">{mem.content}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMemId(mem.id);
                      setEditingMemText(mem.content);
                    }}
                    className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!user) return;
                      await deleteMemory(user.uid, mem.id);
                      await refreshMemories();
                      showToast('Memory deleted.', 'info');
                    }}
                    aria-label="Delete memory"
                    className="p-1 text-[#6E6A63] hover:text-[#9F1239]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Data Export & Danger Zone */}
      <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-5">
        <h2 className="font-serif-display text-xl font-medium">Privacy &amp; data</h2>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E6E2DA] dark:border-[#2A302C]">
          <div>
            <p className="text-sm font-medium">Export all personal data</p>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
              Download your journals, chats, moods, memories, media metadata, reminders, goals, and recaps as JSON.
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportData}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-sm font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Preparing...' : 'Export JSON'}
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#9F1239] dark:text-[#FCA5A5]">Delete account</p>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
              Permanently deletes your account and all private Firestore records. This cannot be undone.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#9F1239] hover:bg-[#881337] text-white text-sm font-medium whitespace-nowrap"
          >
            <Trash2 className="w-4 h-4" />
            Delete account
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Permanently delete your account?"
        description="All journals, conversations, memories, moods, reminders, recaps, and account records will be permanently removed. Export your data first if you want a backup."
        confirmLabel="Yes, delete everything"
        destructive
        loading={deletingAccount}
        onConfirm={handleDeleteAccount}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
