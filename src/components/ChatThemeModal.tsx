import { useRef, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Loader2,
  Palette,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { uploadUserMedia } from '../lib/mediaStorage';
import { upsertMediaItem } from '../lib/firestore';
import { todayISO } from '../lib/constants';
import { safeId } from '../lib/validation';
import { computeContrastInk } from '../lib/theme';
import {
  CHAT_THEME_PRESETS,
  DEFAULT_CHAT_THEME,
  extractPaletteFromImageUrl,
} from '../lib/chatThemes';
import type { ChatThemeConfig } from '../types';
import { SafeImage } from './SafeImage';

interface ChatThemeModalProps {
  open: boolean;
  currentTheme: ChatThemeConfig | null;
  onClose: () => void;
  onApplyToThis: (config: ChatThemeConfig) => Promise<void>;
  onApplyToAll: (config: ChatThemeConfig) => Promise<void>;
}

export function ChatThemeModal({
  open,
  currentTheme,
  onClose,
  onApplyToThis,
  onApplyToAll,
}: ChatThemeModalProps) {
  const { user } = useAuth();
  const { media, refreshMedia } = useData();
  const { showToast } = useToast();

  const [draft, setDraft] = useState<ChatThemeConfig>(currentTheme || DEFAULT_CHAT_THEME);
  const [tab, setTab] = useState<'presets' | 'colors' | 'image'>('presets');
  const [extracting, setExtracting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savingScope, setSavingScope] = useState<'this' | 'all' | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const galleryPhotos = media.filter((m) => m.type === 'photo' && m.storageUrl);

  const previewBgStyle: React.CSSProperties =
    draft.bgType === 'gradient'
      ? {
          background: `linear-gradient(${draft.bgGradientAngle ?? 150}deg, ${draft.bgColor}, ${draft.bgColor2 || draft.bgColor})`,
        }
      : { backgroundColor: draft.bgColor };

  const handleSelectImage = async (url: string) => {
    setDraft((prev) => ({
      ...prev,
      presetId: 'custom-image',
      bgType: 'image',
      bgImageUrl: url,
      bgOpacity: prev.bgOpacity ?? 0.72,
      bgBlur: prev.bgBlur ?? 3,
    }));
    await handleExtractPalette(url);
  };

  const handleExtractPalette = async (url?: string) => {
    const targetUrl = url || draft.bgImageUrl;
    if (!targetUrl) return;
    setExtracting(true);
    try {
      const res = await extractPaletteFromImageUrl(targetUrl);
      setDraft((prev) => ({
        ...prev,
        bgColor: res.suggestedBgTint,
        userBubbleColor: res.suggestedUserBubble,
        userTextColor: res.suggestedUserText,
        aiBubbleColor: res.suggestedAiBubble,
        aiTextColor: res.suggestedAiText,
        customPalette: res.palette,
      }));
      showToast('Matched colors from your photo.', 'success');
    } catch {
      showToast('Could not extract colors from this image. You can still customize them below.', 'info');
    } finally {
      setExtracting(false);
    }
  };

  const handleUploadImage = async (file: File) => {
    if (!user?.uid) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please pick an image file (JPG, PNG, or WebP).', 'error');
      return;
    }
    setUploading(true);
    try {
      const mediaId = safeId('med');
      const uploaded = await uploadUserMedia({
        uid: user.uid,
        mediaId,
        mediaType: 'photo',
        file,
        fileName: file.name,
        contentType: file.type,
      });
      const date = todayISO();
      await upsertMediaItem(user.uid, mediaId, {
        type: 'photo',
        title: file.name.replace(/\.[^.]+$/, '') || 'Chat background',
        description: 'Uploaded as a chat background',
        mimeType: uploaded.contentType,
        sizeBytes: uploaded.sizeBytes,
        storageUrl: uploaded.storageUrl,
        storagePath: uploaded.storagePath,
        storageProvider: uploaded.storageProvider,
        cloudinaryAssetId: uploaded.cloudinaryAssetId,
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        cloudinaryResourceType: uploaded.cloudinaryResourceType,
        cloudinaryFormat: uploaded.cloudinaryFormat,
        date,
        monthKey: date.slice(0, 7),
        year: Number(date.slice(0, 4)),
        isFavorite: false,
        inGallery: true,
        processingStatus: 'none',
      });
      await refreshMedia();
      await handleSelectImage(uploaded.storageUrl);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Background upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleApply = async (scope: 'this' | 'all') => {
    setSavingScope(scope);
    try {
      if (scope === 'this') await onApplyToThis(draft);
      else await onApplyToAll(draft);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save chat theme.', 'error');
    } finally {
      setSavingScope(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FFFFFF] dark:bg-[#161917] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E6E2DA] dark:border-[#2A302C]">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
            <h2 className="font-serif-display text-lg font-medium">Chat Theme</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat theme picker"
            className="p-1.5 rounded-lg text-[#6E6A63] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Preview */}
        <div className="px-5 pt-4">
          <div className="relative rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] overflow-hidden h-36 flex flex-col justify-center px-4 gap-2.5">
            {draft.bgType === 'image' && draft.bgImageUrl ? (
              <>
                <div
                  className="absolute inset-0 bg-cover bg-center scale-105"
                  style={{
                    backgroundImage: `url("${draft.bgImageUrl}")`,
                    filter: `blur(${draft.bgBlur ?? 4}px)`,
                    opacity: draft.bgOpacity ?? 0.72,
                  }}
                />
                <div
                  className="absolute inset-0"
                  style={{ backgroundColor: draft.bgColor, opacity: 1 - (draft.bgOpacity ?? 0.72) }}
                />
              </>
            ) : (
              <div className="absolute inset-0" style={previewBgStyle} />
            )}

            <div className="relative z-10 flex justify-start">
              <div
                className="px-3.5 py-2 rounded-2xl rounded-tl-sm text-xs max-w-[72%] shadow-sm"
                style={{ backgroundColor: draft.aiBubbleColor, color: draft.aiTextColor }}
              >
                How did that evening walk leave you feeling?
              </div>
            </div>
            <div className="relative z-10 flex justify-end">
              <div
                className="px-3.5 py-2 rounded-2xl rounded-tr-sm text-xs max-w-[72%] shadow-sm"
                style={{ backgroundColor: draft.userBubbleColor, color: draft.userTextColor }}
              >
                Lighter, clearer, and grateful for the quiet air.
              </div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-5 pt-4 border-b border-[#E6E2DA] dark:border-[#2A302C]">
          {[
            { id: 'presets' as const, label: 'Presets' },
            { id: 'colors' as const, label: 'Colors & Bubbles' },
            { id: 'image' as const, label: 'Photo Background' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
                tab === t.id
                  ? 'border-[#2F5D50] dark:border-[#6BA894] text-[#1C1917] dark:text-[#F3F2EE]'
                  : 'border-transparent text-[#6E6A63] dark:text-[#9EA39C] hover:text-[#1C1917]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {tab === 'presets' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {CHAT_THEME_PRESETS.map((preset) => {
                const selected = draft.presetId === preset.id;
                const bg =
                  preset.config.bgType === 'gradient'
                    ? `linear-gradient(${preset.config.bgGradientAngle ?? 150}deg, ${preset.config.bgColor}, ${preset.config.bgColor2})`
                    : preset.config.bgColor;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraft({ ...preset.config })}
                    className={`group rounded-xl border p-2 text-left transition-all ${
                      selected
                        ? 'border-[#2F5D50] dark:border-[#6BA894] ring-1 ring-[#2F5D50]/30'
                        : 'border-[#E6E2DA] dark:border-[#2A302C] hover:border-[#2F5D50]/50'
                    }`}
                  >
                    <div
                      className="h-14 rounded-lg mb-2 relative p-2 flex flex-col justify-between overflow-hidden"
                      style={{ background: bg }}
                    >
                      <span
                        className="w-10 h-2.5 rounded-full self-start shadow-xs"
                        style={{ backgroundColor: preset.config.aiBubbleColor }}
                      />
                      <span
                        className="w-12 h-2.5 rounded-full self-end shadow-xs"
                        style={{ backgroundColor: preset.config.userBubbleColor }}
                      />
                      {selected && (
                        <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-black/50 text-white flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-medium text-[#1C1917] dark:text-[#F3F2EE]">
                      {preset.label}
                    </p>
                    <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] truncate">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'colors' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium mb-2">Background Style</label>
                <div className="flex gap-2">
                  {(['solid', 'gradient'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          presetId: 'custom',
                          bgType: type,
                          bgColor2: prev.bgColor2 || '#E6EFEC',
                        }))
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs border capitalize ${
                        draft.bgType === type
                          ? 'bg-[#E6EFEC] dark:bg-[#1C2E28] border-[#2F5D50] text-[#1C1917] dark:text-[#F3F2EE] font-medium'
                          : 'border-[#E6E2DA] dark:border-[#2A302C] text-[#6E6A63]'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <ColorField
                  label="Background"
                  value={draft.bgColor}
                  onChange={(v) => setDraft((p) => ({ ...p, presetId: 'custom', bgColor: v }))}
                />
                {draft.bgType === 'gradient' && (
                  <ColorField
                    label="Gradient End"
                    value={draft.bgColor2 || draft.bgColor}
                    onChange={(v) => setDraft((p) => ({ ...p, presetId: 'custom', bgColor2: v }))}
                  />
                )}
                <ColorField
                  label="Your Bubble"
                  value={draft.userBubbleColor}
                  onChange={(v) =>
                    setDraft((p) => ({
                      ...p,
                      presetId: 'custom',
                      userBubbleColor: v,
                      userTextColor: computeContrastInk(v),
                    }))
                  }
                />
                <ColorField
                  label="Your Text"
                  value={draft.userTextColor}
                  onChange={(v) => setDraft((p) => ({ ...p, presetId: 'custom', userTextColor: v }))}
                />
                <ColorField
                  label="AI Bubble"
                  value={draft.aiBubbleColor}
                  onChange={(v) =>
                    setDraft((p) => ({
                      ...p,
                      presetId: 'custom',
                      aiBubbleColor: v,
                      aiTextColor: computeContrastInk(v),
                    }))
                  }
                />
                <ColorField
                  label="AI Text"
                  value={draft.aiTextColor}
                  onChange={(v) => setDraft((p) => ({ ...p, presetId: 'custom', aiTextColor: v }))}
                />
              </div>

              {draft.bgType === 'gradient' && (
                <div>
                  <label className="flex justify-between text-xs text-[#6E6A63] dark:text-[#9EA39C] mb-1">
                    <span>Gradient Angle</span>
                    <span className="tabular-nums">{draft.bgGradientAngle ?? 150}°</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={draft.bgGradientAngle ?? 150}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, presetId: 'custom', bgGradientAngle: Number(e.target.value) }))
                    }
                    className="w-full accent-[#2F5D50]"
                  />
                </div>
              )}

              <div>
                <p className="text-xs font-medium mb-2">Quick Contrast Modes</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        presetId: 'custom',
                        userTextColor: '#FFFFFF',
                        userBubbleColor: '#1C1917',
                        aiBubbleColor: '#FFFFFF',
                        aiTextColor: '#1C1917',
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg text-xs border border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB]"
                  >
                    High-Contrast Light
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        presetId: 'custom',
                        bgColor: '#0F1110',
                        userBubbleColor: '#2F5D50',
                        userTextColor: '#FFFFFF',
                        aiBubbleColor: '#1D2220',
                        aiTextColor: '#F3F2EE',
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg text-xs border border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB]"
                  >
                    High-Contrast Dark
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'image' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadImage(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#2F5D50] text-white hover:bg-[#254B40] disabled:opacity-60"
                >
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {uploading ? 'Uploading...' : 'Upload photo'}
                </button>
                {draft.bgType === 'image' && draft.bgImageUrl && (
                  <>
                    <button
                      type="button"
                      disabled={extracting}
                      onClick={() => handleExtractPalette()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB]"
                    >
                      {extracting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[#2F5D50]" />
                      )}
                      Auto-match colors
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft(DEFAULT_CHAT_THEME)}
                      className="text-xs text-[#6E6A63] hover:text-[#9F1239] ml-auto"
                    >
                      Remove image
                    </button>
                  </>
                )}
              </div>

              {draft.customPalette && draft.customPalette.length > 0 && (
                <div>
                  <p className="text-[11px] text-[#6E6A63] mb-1.5">Extracted photo palette (click to apply to your bubble)</p>
                  <div className="flex items-center gap-2">
                    {draft.customPalette.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            userBubbleColor: hex,
                            userTextColor: computeContrastInk(hex),
                          }))
                        }
                        title={hex}
                        className="w-7 h-7 rounded-full border border-black/15 shadow-xs hover:scale-105 transition-transform"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {draft.bgType === 'image' && draft.bgImageUrl && (
                <div className="grid sm:grid-cols-2 gap-3 p-3 rounded-xl bg-[#F5F3EE] dark:bg-[#1F2421]">
                  <div>
                    <label className="flex justify-between text-xs text-[#6E6A63] dark:text-[#9EA39C] mb-1">
                      <span>Image Visibility</span>
                      <span className="tabular-nums">{Math.round((draft.bgOpacity ?? 0.72) * 100)}%</span>
                    </label>
                    <input
                      type="range"
                      min={15}
                      max={100}
                      value={Math.round((draft.bgOpacity ?? 0.72) * 100)}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, bgOpacity: Number(e.target.value) / 100 }))
                      }
                      className="w-full accent-[#2F5D50]"
                    />
                  </div>
                  <div>
                    <label className="flex justify-between text-xs text-[#6E6A63] dark:text-[#9EA39C] mb-1">
                      <span>Blur</span>
                      <span className="tabular-nums">{draft.bgBlur ?? 4}px</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={16}
                      value={draft.bgBlur ?? 4}
                      onChange={(e) => setDraft((p) => ({ ...p, bgBlur: Number(e.target.value) }))}
                      className="w-full accent-[#2F5D50]"
                    />
                  </div>
                </div>
              )}

              <div>
                <p className="text-xs font-medium mb-2 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#6E6A63]" />
                  Pick from your Gallery
                </p>
                {galleryPhotos.length === 0 ? (
                  <p className="text-xs text-[#6E6A63] py-4 text-center rounded-xl border border-dashed border-[#E6E2DA] dark:border-[#2A302C]">
                    No gallery photos yet — upload one above or save images to your Gallery.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {galleryPhotos.slice(0, 16).map((photo) => {
                      const active = draft.bgType === 'image' && draft.bgImageUrl === photo.storageUrl;
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => photo.storageUrl && handleSelectImage(photo.storageUrl)}
                          className={`relative aspect-square rounded-lg overflow-hidden border-2 transition-all ${
                            active
                              ? 'border-[#2F5D50] dark:border-[#6BA894]'
                              : 'border-transparent hover:border-[#2F5D50]/50'
                          }`}
                        >
                          <SafeImage
                            src={photo.storageUrl}
                            alt={photo.title}
                            className="w-full h-full object-cover"
                            fallbackLabel="IMG"
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3.5 border-t border-[#E6E2DA] dark:border-[#2A302C] flex flex-wrap items-center justify-end gap-2 bg-[#FAF9F6] dark:bg-[#121513]">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-lg text-xs text-[#6E6A63] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={savingScope !== null}
            onClick={() => handleApply('all')}
            className="px-3.5 py-2 rounded-lg text-xs font-medium border border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] disabled:opacity-60"
          >
            {savingScope === 'all' ? 'Applying...' : 'Apply to all chats'}
          </button>
          <button
            type="button"
            disabled={savingScope !== null}
            onClick={() => handleApply('this')}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-[#2F5D50] dark:bg-[#6BA894] text-white dark:text-[#0F1110] hover:bg-[#254B40] disabled:opacity-60"
          >
            {savingScope === 'this' ? 'Saving...' : 'Apply to this chat'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C]">{label}</span>
      <div className="flex items-center gap-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] px-2 py-1 bg-[#FFFFFF] dark:bg-[#1F2421]">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#2F5D50'}
          onChange={(e) => onChange(e.target.value)}
          className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
        />
        <span className="text-[11px] font-mono truncate">{value}</span>
      </div>
    </label>
  );
}
