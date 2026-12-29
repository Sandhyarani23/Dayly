import React, { useEffect, useRef, useState } from 'react';
import { Download, Trash2, Save, Plus, Palette, Sparkles, RotateCcw, Phone, Volume2, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { deleteMemory, exportAllUserData, saveMemory } from '../lib/firestore';
import { fetchLiveVoiceInfo, synthesizeSpeech } from '../lib/api';
import {
  LANGUAGES,
  MEMORY_CATEGORIES,
  PERSONALITIES,
  RESPONSE_LENGTHS,
  TTS_VOICES,
  VOICE_TONES,
  WRITING_STYLES,
} from '../lib/constants';
import { ACCENT_PRESETS, computeResolvedTokens, SEASON_CONFIGS } from '../lib/theme';
import { getSavedVoiceConsent, setLocalVoiceConsent } from '../components/VoiceInputButton';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ColorStudioCard } from '../components/ColorStudioCard';
import type {
  BgTintType,
  FontStyleType,
  MemoryCategory,
  MemoryFrequencyType,
  PersonalityType,
  ResponseLengthType,
  SeasonMode,
  SeasonType,
  TtsVoice,
  VoiceAccessConsent,
  WritingStyleType,
} from '../types';

export function SettingsPage() {
  const { user, profile, settings, saveProfile, saveSettings, previewTheme, deleteAccount } = useAuth();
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
  const [seasonMode, setSeasonMode] = useState<SeasonMode>(settings.seasonMode || 'auto');
  const [manualSeason, setManualSeason] = useState<SeasonType>(settings.manualSeason || 'spring');
  const [hemisphere, setHemisphere] = useState<'north' | 'south'>(settings.hemisphere || 'north');
  const [accentColor, setAccentColor] = useState(settings.accentColor || '');
  const [bgTint, setBgTint] = useState<BgTintType>(settings.bgTint || 'default');
  const [fontStyle, setFontStyle] = useState<FontStyleType>(settings.fontStyle || 'serif');
  const [autoMemorySuggestions, setAutoMemorySuggestions] = useState(settings.autoMemorySuggestions !== false);
  const [autoRecapGeneration, setAutoRecapGeneration] = useState(settings.autoRecapGeneration !== false);
  const [askBeforeSavingMemory, setAskBeforeSavingMemory] = useState(settings.askBeforeSavingMemory !== false);
  const [memoryFrequency, setMemoryFrequency] = useState<MemoryFrequencyType>(settings.memoryFrequency || 'weekly');

  const [personality, setPersonality] = useState<PersonalityType>(settings.personality);
  const [writingStyle, setWritingStyle] = useState<WritingStyleType>(settings.writingStyle);
  const [responseLength, setResponseLength] = useState<ResponseLengthType>(settings.responseLength || 'balanced');
  const [customInstructions, setCustomInstructions] = useState(settings.customInstructions || '');
  const [language, setLanguage] = useState(settings.language || 'English');
  const [ttsVoice, setTtsVoice] = useState<TtsVoice>(settings.ttsVoice || 'Kore');
  const [voiceSpeed, setVoiceSpeed] = useState<number>(settings.voiceSpeed ?? 1.0);
  const [voiceTone, setVoiceTone] = useState<string>(settings.voiceTone || 'Warm and gentle');
  const [liveVoiceModel, setLiveVoiceModel] = useState<string>('gemini-4-live');
  const [availableVoices, setAvailableVoices] = useState<Array<{ name: string; label: string; desc: string }>>(
    TTS_VOICES.map((v) => ({ name: v.value, label: v.value, desc: v.desc }))
  );
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [voiceAccessConsent, setVoiceAccessConsent] = useState<VoiceAccessConsent>(
    getSavedVoiceConsent(user?.uid, settings.voiceAccessConsent)
  );
  const [autoSpeakReplies, setAutoSpeakReplies] = useState(Boolean(settings.autoSpeakReplies));
  const [memoryEnabled, setMemoryEnabled] = useState(settings.memoryEnabled);
  const [journalContextEnabled, setJournalContextEnabled] = useState(settings.journalContextEnabled);
  const [notificationsEnabled, setNotificationsEnabled] = useState(settings.notificationsEnabled);
  const [savingPrefs, setSavingPrefs] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchLiveVoiceInfo()
      .then((info) => {
        if (cancelled) return;
        setLiveVoiceModel(info.model);
        if (info.voices?.length) {
          setAvailableVoices(info.voices.map((v) => ({ name: v.name, label: v.label, desc: v.desc })));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      previewAudioRef.current?.pause();
    };
  }, []);

  const handlePreviewVoice = async () => {
    setPreviewingVoice(true);
    try {
      const sample = `Hi${profile?.displayName ? ` ${profile.displayName.split(' ')[0]}` : ''}, I'm Solis. I'm right here whenever you feel like talking through your day.`;
      const res = await synthesizeSpeech(sample, ttsVoice);
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      previewAudioRef.current?.pause();
      previewAudioRef.current = audio;
      await audio.play();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not preview voice.', 'error');
    } finally {
      setPreviewingVoice(false);
    }
  };

  const liveDraftTheme = {
    theme,
    seasonMode,
    manualSeason,
    hemisphere,
    accentColor,
    bgTint,
    fontStyle,
  };
  const prefersDark =
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const previewIsDark = theme === 'dark' || (theme === 'system' && prefersDark);
  const previewTokens = computeResolvedTokens(liveDraftTheme, previewIsDark);

  const triggerLivePreview = (patch: Partial<typeof liveDraftTheme>) => {
    previewTheme({ ...liveDraftTheme, ...patch });
  };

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
        seasonMode,
        manualSeason,
        hemisphere,
        accentColor,
        bgTint,
        fontStyle,
        autoMemorySuggestions,
        autoRecapGeneration,
        askBeforeSavingMemory,
        memoryFrequency,
        personality,
        writingStyle,
        responseLength,
        customInstructions: customInstructions.trim(),
        language,
        ttsVoice,
        voiceSpeed,
        voiceTone,
        voiceAccessConsent,
        autoSpeakReplies,
        memoryEnabled,
        journalContextEnabled,
        notificationsEnabled,
      });
      showToast('Preferences & theme saved.', 'success');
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
            <label className="text-xs text-[#6E6A63] block mb-1">Color mode</label>
            <select
              value={theme}
              onChange={(e) => {
                const v = e.target.value as 'light' | 'dark' | 'system';
                setTheme(v);
                triggerLivePreview({ theme: v });
              }}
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

        {/* Real-Time Voice Companion Preferences */}
        <div className="pt-4 border-t border-[#E6E2DA] dark:border-[#2A302C] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-serif-display text-lg font-medium flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
                Voice Companion Preferences
              </h3>
              <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
                Voices supported by your real-time live voice model (<span className="font-mono">{liveVoiceModel}</span>).
              </p>
            </div>
            <button
              type="button"
              onClick={handlePreviewVoice}
              disabled={previewingVoice}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] disabled:opacity-50"
            >
              {previewingVoice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
              Preview voice
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-[#6E6A63] block mb-1">Default voice</label>
              <select
                value={ttsVoice}
                onChange={(e) => setTtsVoice(e.target.value as TtsVoice)}
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
              >
                {availableVoices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.label} — {v.desc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-[#6E6A63] block mb-1">Conversation tone</label>
              <select
                value={voiceTone}
                onChange={(e) => setVoiceTone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
              >
                {VOICE_TONES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.value} — {t.desc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between text-xs text-[#6E6A63] mb-1">
                <span>Speaking pace</span>
                <span className="font-mono tabular-nums">{voiceSpeed.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.25}
                step={0.05}
                value={voiceSpeed}
                onChange={(e) => setVoiceSpeed(Number(e.target.value))}
                className="w-full accent-[#2F5D50] mt-2"
              />
            </div>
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

        {/* Complete Seasonal & Theme Studio */}
        <div className="pt-5 border-t border-[#E6E2DA] dark:border-[#2A302C] space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="font-serif-display text-lg font-medium flex items-center gap-2">
              <Palette className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
              Seasonal Theme &amp; Personalization
            </h3>
            <button
              type="button"
              onClick={() => {
                setSeasonMode('auto');
                setHemisphere('north');
                setAccentColor('');
                setBgTint('default');
                setFontStyle('serif');
                triggerLivePreview({
                  seasonMode: 'auto',
                  hemisphere: 'north',
                  accentColor: '',
                  bgTint: 'default',
                  fontStyle: 'serif',
                });
              }}
              className="inline-flex items-center gap-1 text-xs text-[#6E6A63] hover:text-[#2F5D50]"
            >
              <RotateCcw className="w-3 h-3" />
              Reset to saved auto
            </button>
          </div>

          {/* Live Preview Card */}
          <div
            className="p-4 rounded-xl border transition-all"
            style={{
              backgroundColor: previewTokens.bg,
              borderColor: previewTokens.border,
              color: previewTokens.ink,
            }}
          >
            <div
              className="rounded-lg p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: previewTokens.surface,
                borderColor: previewTokens.border,
              }}
            >
              <div>
                <p className="text-[11px] uppercase tracking-wide" style={{ color: previewTokens.muted }}>
                  Live preview · {previewTokens.activeSeason ? SEASON_CONFIGS[previewTokens.activeSeason].label : 'Classic'}
                </p>
                <p
                  className="text-base font-medium mt-0.5"
                  style={{
                    fontFamily:
                      fontStyle === 'sans'
                        ? "'Inter', sans-serif"
                        : fontStyle === 'editorial'
                          ? "'Fraunces', Georgia, serif"
                          : "'Newsreader', Georgia, serif",
                  }}
                >
                  A calm page for today’s reflection
                </p>
              </div>
              <span
                className="px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 self-start sm:self-center"
                style={{
                  backgroundColor: previewTokens.accent,
                  color: previewTokens.accentInk,
                }}
              >
                Sample button
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-[#6E6A63] block mb-1">Seasonal theme mode</label>
              <select
                value={seasonMode}
                onChange={(e) => {
                  const v = e.target.value as SeasonMode;
                  setSeasonMode(v);
                  triggerLivePreview({ seasonMode: v });
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
              >
                <option value="auto">Auto (current season)</option>
                <option value="manual">Manual season</option>
                <option value="off">Off (classic Solis)</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[#6E6A63] block mb-1">Hemisphere</label>
              <select
                value={hemisphere}
                onChange={(e) => {
                  const v = e.target.value as 'north' | 'south';
                  setHemisphere(v);
                  triggerLivePreview({ hemisphere: v });
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
              >
                <option value="north">Northern Hemisphere</option>
                <option value="south">Southern Hemisphere</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[#6E6A63] block mb-1">Typography</label>
              <select
                value={fontStyle}
                onChange={(e) => {
                  const v = e.target.value as FontStyleType;
                  setFontStyle(v);
                  triggerLivePreview({ fontStyle: v });
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
              >
                <option value="serif">Warm Serif</option>
                <option value="sans">Clean Sans</option>
                <option value="editorial">Editorial</option>
              </select>
            </div>
          </div>

          {seasonMode === 'manual' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(['winter', 'spring', 'summer', 'autumn'] as SeasonType[]).map((s) => {
                const cfg = SEASON_CONFIGS[s];
                const active = manualSeason === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setManualSeason(s);
                      triggerLivePreview({ seasonMode: 'manual', manualSeason: s });
                    }}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      active ? 'border-[#2F5D50] ring-2 ring-[#2F5D50]/20' : 'border-[#E6E2DA] dark:border-[#2A302C]'
                    }`}
                  >
                    <div className="flex gap-1 mb-2">
                      {cfg.swatches.map((hex) => (
                        <span key={hex} className="w-4 h-4 rounded-full border border-black/10" style={{ backgroundColor: hex }} />
                      ))}
                    </div>
                    <p className="text-xs font-medium">{cfg.label}</p>
                    <p className="text-[10px] text-[#6E6A63] mt-0.5 line-clamp-1">{cfg.tagline}</p>
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-[#6E6A63] block mb-1.5">Custom accent color</label>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    title={p.label}
                    onClick={() => {
                      setAccentColor(p.hex);
                      triggerLivePreview({ accentColor: p.hex });
                    }}
                    className={`w-7 h-7 rounded-full border-2 transition-transform ${
                      accentColor === p.hex ? 'border-[#1C1917] dark:border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: p.hex }}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Pick custom accent color"
                  value={accentColor || previewTokens.accent}
                  onChange={(e) => {
                    setAccentColor(e.target.value);
                    triggerLivePreview({ accentColor: e.target.value });
                  }}
                  className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                />
                {accentColor && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccentColor('');
                      triggerLivePreview({ accentColor: '' });
                    }}
                    className="text-[11px] text-[#6E6A63] underline"
                  >
                    Use season
                  </button>
                )}
              </div>
            </div>
            <div>
              <label className="text-xs text-[#6E6A63] block mb-1.5">Background tone</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['default', 'paper', 'soft', 'crisp'] as BgTintType[]).map((bt) => (
                  <button
                    key={bt}
                    type="button"
                    onClick={() => {
                      setBgTint(bt);
                      triggerLivePreview({ bgTint: bt });
                    }}
                    className={`px-2 py-1.5 rounded-lg border text-xs capitalize ${
                      bgTint === bt
                        ? 'border-[#2F5D50] bg-[#E6EFEC] dark:bg-[#1C2E28] font-medium'
                        : 'border-[#E6E2DA] dark:border-[#2A302C]'
                    }`}
                  >
                    {bt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* AI Memories & Recaps Controls */}
        <div className="pt-5 border-t border-[#E6E2DA] dark:border-[#2A302C] space-y-3 text-sm">
          <h3 className="font-serif-display text-lg font-medium flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
            AI Memories &amp; Recaps
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={autoMemorySuggestions}
                onChange={(e) => setAutoMemorySuggestions(e.target.checked)}
                className="accent-[#2F5D50]"
              />
              <span>Proactively suggest meaningful memories</span>
            </label>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRecapGeneration}
                onChange={(e) => setAutoRecapGeneration(e.target.checked)}
                className="accent-[#2F5D50]"
              />
              <span>Offer periodic AI recaps</span>
            </label>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={askBeforeSavingMemory}
                onChange={(e) => setAskBeforeSavingMemory(e.target.checked)}
                className="accent-[#2F5D50]"
              />
              <span>Ask before saving AI-suggested memories</span>
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#6E6A63]">Recap cadence:</span>
              <select
                value={memoryFrequency}
                onChange={(e) => setMemoryFrequency(e.target.value as MemoryFrequencyType)}
                className="px-2.5 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
          </div>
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

      {/* Global Colour Palette Studio */}
      <ColorStudioCard />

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

      {/* Solis AI Buddy Controls */}
      <section className="rounded-2xl border border-[#DFD2EC] dark:border-[#392C4E] bg-[#FAF6FD] dark:bg-[#191322] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-display text-xl font-medium text-[#2E1F47] dark:text-[#F4EEFC]">
              Solis AI Buddy
            </h2>
            <p className="text-xs text-[#6B5B82] dark:text-[#BFAFD6] mt-0.5">
              Floating personal assistant for memory retrieval, chat search, navigation, and voice shortcuts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('solis-buddy-open'))}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#4B2E83] hover:bg-[#3B236A] text-white text-xs font-medium whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Show &amp; Open Buddy
          </button>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent('solis-buddy-prefs', { detail: { enabled: true, position: 'bottom-right' } })
              );
              showToast('Solis AI Buddy placed at bottom-right.', 'info');
            }}
            className="px-3 py-1.5 rounded-lg border border-[#D4C5E8] dark:border-[#413257] hover:bg-[#EFE8F7] dark:hover:bg-[#271E36]"
          >
            Bottom-right
          </button>
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent('solis-buddy-prefs', { detail: { enabled: true, position: 'bottom-left' } })
              );
              showToast('Solis AI Buddy placed at bottom-left.', 'info');
            }}
            className="px-3 py-1.5 rounded-lg border border-[#D4C5E8] dark:border-[#413257] hover:bg-[#EFE8F7] dark:hover:bg-[#271E36]"
          >
            Bottom-left
          </button>
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent('solis-buddy-prefs', { detail: { enabled: false } })
              );
              showToast('Solis AI Buddy hidden.', 'info');
            }}
            className="px-3 py-1.5 rounded-lg border border-[#D4C5E8] dark:border-[#413257] text-[#6B5B82] dark:text-[#BFAFD6] hover:bg-[#EFE8F7] dark:hover:bg-[#271E36]"
          >
            Hide Buddy
          </button>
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
