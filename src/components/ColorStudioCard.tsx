import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  Eye,
  Heart,
  ImagePlus,
  Loader2,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  computeContrastInk,
  extractPaletteFromImage,
  FULL_PALETTE_PRESETS,
  getContrastRatio,
  parseCustomPaletteJson,
  serializeCustomPalette,
} from '../lib/theme';
import { safeId } from '../lib/validation';
import type { CustomColorPalette } from '../types';

const COLOR_FIELDS: Array<{ key: keyof PaletteColorFields; label: string }> = [
  { key: 'bg', label: 'App Background' },
  { key: 'surface', label: 'Cards & Surfaces' },
  { key: 'inset', label: 'Inset / Inputs' },
  { key: 'border', label: 'Borders & Lines' },
  { key: 'ink', label: 'Primary Text' },
  { key: 'muted', label: 'Muted Text' },
  { key: 'accent', label: 'Primary Accent' },
  { key: 'sidebarBg', label: 'Sidebar Surface' },
  { key: 'navActiveBg', label: 'Active Nav Fill' },
  { key: 'iconColor', label: 'Icon Colour' },
  { key: 'buttonBg', label: 'Button Fill' },
  { key: 'buttonText', label: 'Button Text' },
  { key: 'calendarHighlight', label: 'Calendar Dots' },
];

type PaletteColorFields = {
  bg: string;
  surface: string;
  inset: string;
  border: string;
  ink: string;
  muted: string;
  accent: string;
  sidebarBg: string;
  navActiveBg: string;
  iconColor: string;
  buttonBg: string;
  buttonText: string;
  calendarHighlight: string;
  gradientEnabled: boolean;
  gradientFrom: string;
  gradientTo: string;
};

const FALLBACK_COLORS: PaletteColorFields = {
  bg: '#FAF9F6',
  surface: '#FFFFFF',
  inset: '#F2F0EB',
  border: '#E6E2DA',
  ink: '#1C1917',
  muted: '#6E6A63',
  accent: '#2F5D50',
  sidebarBg: '#F5F3EE',
  navActiveBg: '#E6EFEC',
  iconColor: '#2F5D50',
  buttonBg: '#2F5D50',
  buttonText: '#FFFFFF',
  calendarHighlight: '#B45309',
  gradientEnabled: false,
  gradientFrom: '#FAF9F6',
  gradientTo: '#E6EFEC',
};

export function ColorStudioCard() {
  const { settings, saveSettings, previewTheme } = useAuth();
  const { showToast } = useToast();
  const imgInputRef = useRef<HTMLInputElement | null>(null);

  const savedObj = useMemo(
    () => parseCustomPaletteJson(settings.customPaletteJson),
    [settings.customPaletteJson]
  );

  const [draft, setDraft] = useState<PaletteColorFields>(() => ({
    ...FALLBACK_COLORS,
    ...(savedObj
      ? {
          bg: savedObj.bg || FALLBACK_COLORS.bg,
          surface: savedObj.surface || FALLBACK_COLORS.surface,
          inset: savedObj.inset || FALLBACK_COLORS.inset,
          border: savedObj.border || FALLBACK_COLORS.border,
          ink: savedObj.ink || FALLBACK_COLORS.ink,
          muted: savedObj.muted || FALLBACK_COLORS.muted,
          accent: savedObj.accent || FALLBACK_COLORS.accent,
          sidebarBg: savedObj.sidebarBg || FALLBACK_COLORS.sidebarBg,
          navActiveBg: savedObj.navActiveBg || FALLBACK_COLORS.navActiveBg,
          iconColor: savedObj.iconColor || FALLBACK_COLORS.iconColor,
          buttonBg: savedObj.buttonBg || FALLBACK_COLORS.buttonBg,
          buttonText: savedObj.buttonText || FALLBACK_COLORS.buttonText,
          calendarHighlight: savedObj.calendarHighlight || FALLBACK_COLORS.calendarHighlight,
          gradientEnabled: Boolean(savedObj.gradientEnabled),
          gradientFrom: savedObj.gradientFrom || FALLBACK_COLORS.bg,
          gradientTo: savedObj.gradientTo || FALLBACK_COLORS.navActiveBg,
        }
      : {}),
  }));

  const [savedPalettes, setSavedPalettes] = useState<
    NonNullable<CustomColorPalette['savedPalettes']>
  >(savedObj?.savedPalettes || []);
  const [paletteName, setPaletteName] = useState('');
  const [extractedSwatches, setExtractedSwatches] = useState<string[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [previewingLive, setPreviewingLive] = useState(false);
  const [saving, setSaving] = useState(false);

  const textContrast = useMemo(() => getContrastRatio(draft.ink, draft.surface), [draft.ink, draft.surface]);
  const btnContrast = useMemo(
    () => getContrastRatio(draft.buttonText, draft.buttonBg),
    [draft.buttonText, draft.buttonBg]
  );

  const buildPayload = (nextDraft: PaletteColorFields, nextSaved = savedPalettes): CustomColorPalette => ({
    ...nextDraft,
    savedPalettes: nextSaved.slice(0, 12),
  });

  const handleFieldChange = (key: keyof PaletteColorFields, value: string | boolean) => {
    const updated = { ...draft, [key]: value };
    if (key === 'buttonBg' && typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) {
      updated.buttonText = computeContrastInk(value);
    }
    setDraft(updated);
    if (previewingLive) {
      previewTheme({ customPaletteJson: serializeCustomPalette(buildPayload(updated)) });
    }
  };

  const handleToggleLivePreview = () => {
    if (!previewingLive) {
      setPreviewingLive(true);
      previewTheme({ customPaletteJson: serializeCustomPalette(buildPayload(draft)) });
    } else {
      setPreviewingLive(false);
      previewTheme({ customPaletteJson: settings.customPaletteJson || '' });
    }
  };

  const handleApplyPreset = (preset: (typeof FULL_PALETTE_PRESETS)[number]) => {
    const next: PaletteColorFields = {
      ...FALLBACK_COLORS,
      ...preset.colors,
      gradientEnabled: Boolean(preset.colors.gradientEnabled),
      gradientFrom: preset.colors.gradientFrom || preset.colors.bg,
      gradientTo: preset.colors.gradientTo || preset.colors.navActiveBg,
    };
    setDraft(next);
    setPreviewingLive(true);
    previewTheme({
      theme: preset.isDark ? 'dark' : 'light',
      customPaletteJson: serializeCustomPalette(buildPayload(next)),
    });
    showToast(`Previewing "${preset.name}" — click Apply palette to save.`, 'info');
  };

  const handleImageExtract = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please choose an image file (JPG, PNG, or WebP).', 'error');
      return;
    }
    setExtracting(true);
    try {
      const res = await extractPaletteFromImage(file);
      setExtractedSwatches(res.swatches);
      const next: PaletteColorFields = {
        ...draft,
        ...res.suggested,
        gradientEnabled: Boolean(res.suggested.gradientEnabled),
        gradientFrom: res.suggested.gradientFrom || res.suggested.bg,
        gradientTo: res.suggested.gradientTo || res.suggested.navActiveBg || draft.inset,
      };
      setDraft(next);
      setPreviewingLive(true);
      previewTheme({ customPaletteJson: serializeCustomPalette(buildPayload(next)) });
      showToast('Palette extracted from image! Previewing now.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not extract colors from image.', 'error');
    } finally {
      setExtracting(false);
    }
  };

  const handleSavePalette = async () => {
    setSaving(true);
    try {
      const payload = buildPayload(draft, savedPalettes);
      await saveSettings({ customPaletteJson: serializeCustomPalette(payload) });
      setPreviewingLive(false);
      showToast('Global color palette saved and synced across devices.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save color palette.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNamedPalette = async () => {
    const clean = paletteName.trim();
    if (!clean) {
      showToast('Give your custom palette a short name first.', 'info');
      return;
    }
    const nextSaved = [
      { id: safeId('pal'), name: clean.slice(0, 32), colors: { ...draft } },
      ...savedPalettes,
    ].slice(0, 10);
    setSavedPalettes(nextSaved);
    setPaletteName('');
    try {
      await saveSettings({ customPaletteJson: serializeCustomPalette(buildPayload(draft, nextSaved)) });
      showToast(`Saved "${clean}" to your palette library.`, 'success');
    } catch {
      showToast('Saved locally; could not sync yet.', 'error');
    }
  };

  const handleDeleteNamedPalette = async (id: string) => {
    const nextSaved = savedPalettes.filter((p) => p.id !== id);
    setSavedPalettes(nextSaved);
    await saveSettings({ customPaletteJson: serializeCustomPalette(buildPayload(draft, nextSaved)) }).catch(() => {});
  };

  const handleResetDefault = async () => {
    setSaving(true);
    try {
      const cleared: CustomColorPalette | null =
        savedPalettes.length > 0 ? { savedPalettes } : null;
      await saveSettings({ customPaletteJson: serializeCustomPalette(cleared) });
      setDraft(FALLBACK_COLORS);
      setPreviewingLive(false);
      showToast('Restored default seasonal Solis colors.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reset palette.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif-display text-xl font-medium flex items-center gap-2">
            <Palette className="w-5 h-5 text-[#2F5D50] dark:text-[#6BA894]" />
            Global Colour Palette Studio
          </h2>
          <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-1">
            Customize backgrounds, surfaces, sidebar, navigation, buttons, calendar dots, gradients, and every icon across Solis.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleToggleLivePreview}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              previewingLive
                ? 'border-[#2F5D50] bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894]'
                : 'border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            {previewingLive ? 'Cancel Preview' : 'Preview Live'}
          </button>
          <button
            type="button"
            onClick={handleResetDefault}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Live Mini App Preview + Accessibility Contrast */}
      <div
        className="rounded-xl border overflow-hidden grid grid-cols-12 min-h-[140px]"
        style={{
          backgroundColor: draft.bg,
          backgroundImage: draft.gradientEnabled
            ? `linear-gradient(135deg, ${draft.gradientFrom}, ${draft.gradientTo})`
            : undefined,
          borderColor: draft.border,
          color: draft.ink,
        }}
      >
        <div
          className="col-span-4 sm:col-span-3 p-3 border-r flex flex-col gap-1.5"
          style={{ backgroundColor: draft.sidebarBg, borderColor: draft.border }}
        >
          <span className="font-serif-display text-sm font-medium mb-1">Solis</span>
          <div
            className="px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1.5"
            style={{ backgroundColor: draft.navActiveBg }}
          >
            <BookOpen className="w-3 h-3" style={{ color: draft.iconColor }} />
            <span>Journal</span>
          </div>
          <div className="px-2 py-1 text-[11px] flex items-center gap-1.5" style={{ color: draft.muted }}>
            <Calendar className="w-3 h-3" style={{ color: draft.iconColor }} />
            <span>Calendar</span>
          </div>
          <div className="px-2 py-1 text-[11px] flex items-center gap-1.5" style={{ color: draft.muted }}>
            <Heart className="w-3 h-3" style={{ color: draft.calendarHighlight }} />
            <span>Moods</span>
          </div>
        </div>
        <div className="col-span-8 sm:col-span-9 p-4 flex flex-col justify-between gap-3">
          <div
            className="rounded-lg p-3 border flex items-center justify-between gap-3"
            style={{ backgroundColor: draft.surface, borderColor: draft.border }}
          >
            <div>
              <p className="text-xs font-medium">Preview card surface</p>
              <p className="text-[11px]" style={{ color: draft.muted }}>
                Contrast: Text {textContrast.toFixed(1)}:1 · Button {btnContrast.toFixed(1)}:1
              </p>
            </div>
            <span
              className="px-3 py-1.5 rounded-lg text-[11px] font-medium shrink-0"
              style={{ backgroundColor: draft.buttonBg, color: draft.buttonText }}
            >
              Action Button
            </span>
          </div>
          <div className="flex items-center gap-2 text-[10px]">
            <span
              className="px-2 py-0.5 rounded font-medium"
              style={{
                backgroundColor: textContrast >= 4.5 ? '#E6EFEC' : '#FEE2E2',
                color: textContrast >= 4.5 ? '#1D4438' : '#991B1B',
              }}
            >
              {textContrast >= 4.5 ? 'Text AA Pass' : 'Low Text Contrast'}
            </span>
            <span
              className="px-2 py-0.5 rounded font-medium"
              style={{
                backgroundColor: btnContrast >= 4.5 ? '#E6EFEC' : '#FEE2E2',
                color: btnContrast >= 4.5 ? '#1D4438' : '#991B1B',
              }}
            >
              {btnContrast >= 4.5 ? 'Button AA Pass' : 'Low Button Contrast'}
            </span>
            <span className="inline-flex items-center gap-1 ml-auto" style={{ color: draft.muted }}>
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: draft.calendarHighlight }} />
              Calendar highlight
            </span>
          </div>
        </div>
      </div>

      {/* Preset Palettes */}
      <div>
        <p className="text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C] mb-2.5">Preset palettes</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {FULL_PALETTE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleApplyPreset(preset)}
              className="p-3 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] hover:border-[#2F5D50] text-left transition-all"
            >
              <div className="flex gap-1 mb-2">
                {[preset.colors.bg, preset.colors.sidebarBg, preset.colors.accent, preset.colors.calendarHighlight].map(
                  (hex, idx) => (
                    <span
                      key={idx}
                      className="w-4 h-4 rounded-full border border-black/10"
                      style={{ backgroundColor: hex }}
                    />
                  )
                )}
              </div>
              <p className="text-xs font-medium truncate">{preset.name}</p>
              <p className="text-[10px] text-[#6E6A63] dark:text-[#9EA39C] line-clamp-1">{preset.tagline}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Image Palette Extractor */}
      <div className="rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#2F5D50] dark:text-[#6BA894]" />
            Extract palette from any image
          </p>
          <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
            Upload a photo locally to pull matching background, accent, and icon colors automatically.
          </p>
          {extractedSwatches.length > 0 && (
            <div className="flex items-center gap-1.5 mt-2">
              {extractedSwatches.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  title={`Use ${hex} as accent`}
                  onClick={() => handleFieldChange('accent', hex)}
                  className="w-5 h-5 rounded-full border border-black/15"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          )}
        </div>
        <div>
          <input
            ref={imgInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageExtract}
            className="hidden"
          />
          <button
            type="button"
            disabled={extracting}
            onClick={() => imgInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] whitespace-nowrap"
          >
            {extracting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
            Upload photo
          </button>
        </div>
      </div>

      {/* Individual HEX Colour Pickers */}
      <div>
        <p className="text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C] mb-2.5">Custom HEX colours</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {COLOR_FIELDS.map(({ key, label }) => {
            const val = String(draft[key] || '');
            return (
              <div
                key={key}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513]"
              >
                <span className="text-xs truncate">{label}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="text"
                    value={val}
                    maxLength={7}
                    onChange={(e) => handleFieldChange(key, e.target.value)}
                    aria-label={`${label} HEX`}
                    className="w-[70px] font-mono text-[11px] uppercase bg-transparent text-right focus:outline-none"
                  />
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(val) ? val : '#2F5D50'}
                    onChange={(e) => handleFieldChange(key, e.target.value)}
                    aria-label={`Pick ${label}`}
                    className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Gradient Toggle */}
      <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C] text-xs">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.gradientEnabled}
            onChange={(e) => handleFieldChange('gradientEnabled', e.target.checked)}
            className="accent-[#2F5D50]"
          />
          <span>Enable soft background gradient</span>
        </label>
        {draft.gradientEnabled && (
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5">
              <span className="text-[#6E6A63]">From</span>
              <input
                type="color"
                value={draft.gradientFrom}
                onChange={(e) => handleFieldChange('gradientFrom', e.target.value)}
                className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-[#6E6A63]">To</span>
              <input
                type="color"
                value={draft.gradientTo}
                onChange={(e) => handleFieldChange('gradientTo', e.target.value)}
                className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
              />
            </label>
          </div>
        )}
      </div>

      {/* Save Named Palette */}
      <div className="pt-3 border-t border-[#E6E2DA] dark:border-[#2A302C] space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={paletteName}
            onChange={(e) => setPaletteName(e.target.value)}
            placeholder="Name this palette (e.g. Rainy Morning)"
            maxLength={32}
            className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs"
          />
          <button
            type="button"
            onClick={handleSaveNamedPalette}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
          >
            <Save className="w-3.5 h-3.5" />
            Save to library
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSavePalette}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F5D50] dark:bg-[#6BA894] text-white dark:text-[#0F1110] text-xs font-medium disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            Apply palette
          </button>
        </div>

        {savedPalettes.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {savedPalettes.map((pal) => (
              <div
                key={pal.id}
                className="inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    const next: PaletteColorFields = {
                      ...FALLBACK_COLORS,
                      ...pal.colors,
                      gradientEnabled: Boolean(pal.colors.gradientEnabled),
                      gradientFrom: pal.colors.gradientFrom || pal.colors.bg,
                      gradientTo: pal.colors.gradientTo || pal.colors.navActiveBg || pal.colors.inset,
                    };
                    setDraft(next);
                    setPreviewingLive(true);
                    previewTheme({ customPaletteJson: serializeCustomPalette(buildPayload(next)) });
                  }}
                  className="flex items-center gap-1.5 hover:underline"
                >
                  <span
                    className="w-3 h-3 rounded-full border border-black/15"
                    style={{ backgroundColor: pal.colors.accent }}
                  />
                  <span>{pal.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteNamedPalette(pal.id)}
                  aria-label={`Delete ${pal.name}`}
                  className="p-0.5 text-[#6E6A63] hover:text-[#9F1239]"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
