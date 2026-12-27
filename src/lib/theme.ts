import type { BgTintType, CustomColorPalette, FontStyleType, SeasonMode, SeasonType, UserSettings } from '../types';

export interface SeasonPalette {
  id: SeasonType;
  label: string;
  tagline: string;
  monthsNorth: string;
  monthsSouth: string;
  light: {
    bg: string;
    surface: string;
    inset: string;
    border: string;
    ink: string;
    muted: string;
    accent: string;
    accentHover: string;
    accentSoft: string;
    accentInk: string;
    glow: string;
  };
  dark: {
    bg: string;
    surface: string;
    inset: string;
    border: string;
    ink: string;
    muted: string;
    accent: string;
    accentHover: string;
    accentSoft: string;
    accentInk: string;
    glow: string;
  };
  swatches: string[];
  particleColors: string[];
}

export const SEASON_CONFIGS: Record<SeasonType, SeasonPalette> = {
  winter: {
    id: 'winter',
    label: 'Winter',
    tagline: 'Cool blue, silver frost & quiet snowfall',
    monthsNorth: 'Dec – Feb',
    monthsSouth: 'Jun – Aug',
    light: {
      bg: '#F3F7FB',
      surface: '#FFFFFF',
      inset: '#E8EFF6',
      border: '#D5E0EC',
      ink: '#17212B',
      muted: '#5A6B7C',
      accent: '#2B5B84',
      accentHover: '#204768',
      accentSoft: '#E2EEF8',
      accentInk: '#FFFFFF',
      glow: 'rgba(130, 178, 224, 0.22)',
    },
    dark: {
      bg: '#0C1117',
      surface: '#131A23',
      inset: '#1B2531',
      border: '#273444',
      ink: '#ECF2F8',
      muted: '#93A6B8',
      accent: '#78AEE0',
      accentHover: '#92C1EC',
      accentSoft: '#19293A',
      accentInk: '#0B1218',
      glow: 'rgba(120, 174, 224, 0.14)',
    },
    swatches: ['#F3F7FB', '#D5E0EC', '#2B5B84', '#78AEE0'],
    particleColors: ['#93B8DC', '#BFD4EA', '#CBD5E1'],
  },
  spring: {
    id: 'spring',
    label: 'Spring',
    tagline: 'Pastel sage, blush petals & soft lavender',
    monthsNorth: 'Mar – May',
    monthsSouth: 'Sep – Nov',
    light: {
      bg: '#F6FAF5',
      surface: '#FFFFFF',
      inset: '#EDF3EA',
      border: '#DCE6D7',
      ink: '#1E251D',
      muted: '#5E6B5C',
      accent: '#4F7A5A',
      accentHover: '#3E6248',
      accentSoft: '#E7F1E9',
      accentInk: '#FFFFFF',
      glow: 'rgba(244, 184, 206, 0.2)',
    },
    dark: {
      bg: '#0F1410',
      surface: '#161D17',
      inset: '#1F2820',
      border: '#2C382D',
      ink: '#F0F5EE',
      muted: '#9CAE9B',
      accent: '#88B994',
      accentHover: '#9FC9A9',
      accentSoft: '#1E2F22',
      accentInk: '#0F1410',
      glow: 'rgba(224, 170, 206, 0.14)',
    },
    swatches: ['#F6FAF5', '#F3D7E2', '#D8CEE8', '#4F7A5A'],
    particleColors: ['#F2B8CC', '#D8C4EC', '#BBD9C2'],
  },
  summer: {
    id: 'summer',
    label: 'Summer',
    tagline: 'Warm cream, sunlit amber & golden ease',
    monthsNorth: 'Jun – Aug',
    monthsSouth: 'Dec – Feb',
    light: {
      bg: '#FDF9F0',
      surface: '#FFFFFF',
      inset: '#F6EEDF',
      border: '#EBDFC6',
      ink: '#292014',
      muted: '#73644F',
      accent: '#B4690E',
      accentHover: '#94550A',
      accentSoft: '#FBF0D9',
      accentInk: '#FFFFFF',
      glow: 'rgba(251, 191, 36, 0.2)',
    },
    dark: {
      bg: '#14110B',
      surface: '#1D1810',
      inset: '#261F15',
      border: '#372D1F',
      ink: '#FAF3E6',
      muted: '#B5A38A',
      accent: '#E8AC4F',
      accentHover: '#F0BF6F',
      accentSoft: '#312412',
      accentInk: '#1A1308',
      glow: 'rgba(232, 172, 79, 0.14)',
    },
    swatches: ['#FDF9F0', '#FDE68A', '#F59E0B', '#B4690E'],
    particleColors: ['#F6C453', '#F29F58', '#FDE68A'],
  },
  autumn: {
    id: 'autumn',
    label: 'Autumn',
    tagline: 'Cozy terracotta, warm brown & soft amber',
    monthsNorth: 'Sep – Nov',
    monthsSouth: 'Mar – May',
    light: {
      bg: '#FBF6F1',
      surface: '#FFFFFF',
      inset: '#F2E8DE',
      border: '#E5D5C6',
      ink: '#291E18',
      muted: '#725C50',
      accent: '#9A4A2E',
      accentHover: '#7E3B23',
      accentSoft: '#F6E6DF',
      accentInk: '#FFFFFF',
      glow: 'rgba(194, 114, 72, 0.18)',
    },
    dark: {
      bg: '#140F0C',
      surface: '#1D1612',
      inset: '#261D18',
      border: '#382B23',
      ink: '#F7EFE9',
      muted: '#B29B8E',
      accent: '#D88765',
      accentHover: '#E49F81',
      accentSoft: '#311E17',
      accentInk: '#1A100C',
      glow: 'rgba(216, 135, 101, 0.14)',
    },
    swatches: ['#FBF6F1', '#E5C4AD', '#C26D47', '#9A4A2E'],
    particleColors: ['#C96F43', '#D9914A', '#A8583B'],
  },
};

export const DEFAULT_SOLIS_LIGHT = {
  bg: '#FAF9F6',
  surface: '#FFFFFF',
  inset: '#F2F0EB',
  border: '#E6E2DA',
  ink: '#1C1917',
  muted: '#6E6A63',
  accent: '#2F5D50',
  accentHover: '#254B40',
  accentSoft: '#E6EFEC',
  accentInk: '#FFFFFF',
  glow: 'rgba(47, 93, 80, 0.08)',
};

export const DEFAULT_SOLIS_DARK = {
  bg: '#0F1110',
  surface: '#161917',
  inset: '#1F2421',
  border: '#2A302C',
  ink: '#F3F2EE',
  muted: '#9EA39C',
  accent: '#6BA894',
  accentHover: '#82BAA7',
  accentSoft: '#1C2E28',
  accentInk: '#0F1110',
  glow: 'rgba(107, 168, 148, 0.08)',
};

export const ACCENT_PRESETS: Array<{ label: string; hex: string }> = [
  { label: 'Classic Sage', hex: '#2F5D50' },
  { label: 'Winter Blue', hex: '#2B5B84' },
  { label: 'Terracotta', hex: '#9A4A2E' },
  { label: 'Sunlit Amber', hex: '#B4690E' },
  { label: 'Lavender', hex: '#6B5B95' },
  { label: 'Blush Rose', hex: '#9F3E5D' },
  { label: 'Forest Moss', hex: '#3F6A4A' },
  { label: 'Slate Indigo', hex: '#3D5278' },
];

export function detectSeason(date = new Date(), hemisphere: 'north' | 'south' = 'north'): SeasonType {
  const month = date.getMonth() + 1; // 1-12
  let north: SeasonType;
  if (month === 12 || month <= 2) north = 'winter';
  else if (month >= 3 && month <= 5) north = 'spring';
  else if (month >= 6 && month <= 8) north = 'summer';
  else north = 'autumn';

  if (hemisphere === 'north') return north;
  const opposite: Record<SeasonType, SeasonType> = {
    winter: 'summer',
    spring: 'autumn',
    summer: 'winter',
    autumn: 'spring',
  };
  return opposite[north];
}

export function resolveActiveSeason(settings: {
  seasonMode?: SeasonMode;
  manualSeason?: SeasonType;
  hemisphere?: 'north' | 'south';
}): SeasonType | null {
  const mode = settings.seasonMode || 'auto';
  if (mode === 'off') return null;
  if (mode === 'manual') return settings.manualSeason || 'spring';
  return detectSeason(new Date(), settings.hemisphere || 'north');
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function mixHex(hex: string, target: { r: number; g: number; b: number }, amount: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const r = Math.round(rgb.r + (target.r - rgb.r) * amount);
  const g = Math.round(rgb.g + (target.g - rgb.g) * amount);
  const b = Math.round(rgb.b + (target.b - rgb.b) * amount);
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
}

export function computeContrastInk(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#FFFFFF';
  const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return lum > 0.62 ? '#141312' : '#FFFFFF';
}

export interface PalettePreset {
  id: string;
  name: string;
  tagline: string;
  isDark: boolean;
  colors: {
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
    gradientEnabled?: boolean;
    gradientFrom?: string;
    gradientTo?: string;
  };
}

export const FULL_PALETTE_PRESETS: PalettePreset[] = [
  {
    id: 'classic-sage',
    name: 'Classic Sage',
    tagline: 'Calm warm paper & botanical sage',
    isDark: false,
    colors: {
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
    },
  },
  {
    id: 'ocean-mist',
    name: 'Ocean Mist',
    tagline: 'Crisp coastal blue & airy slate',
    isDark: false,
    colors: {
      bg: '#F2F7FA',
      surface: '#FFFFFF',
      inset: '#E5EFF5',
      border: '#CEE0EB',
      ink: '#14232E',
      muted: '#536A7B',
      accent: '#1E6091',
      sidebarBg: '#EAF2F7',
      navActiveBg: '#DCEBF5',
      iconColor: '#1E6091',
      buttonBg: '#1E6091',
      buttonText: '#FFFFFF',
      calendarHighlight: '#0E7490',
      gradientEnabled: true,
      gradientFrom: '#F2F7FA',
      gradientTo: '#E8F3F1',
    },
  },
  {
    id: 'terracotta-paper',
    name: 'Warm Terracotta',
    tagline: 'Sun-baked clay & cozy parchment',
    isDark: false,
    colors: {
      bg: '#FBF5F0',
      surface: '#FFFFFF',
      inset: '#F3E7DD',
      border: '#E4D2C2',
      ink: '#2A1D16',
      muted: '#745D50',
      accent: '#A1462A',
      sidebarBg: '#F5ECE4',
      navActiveBg: '#F2DDD2',
      iconColor: '#A1462A',
      buttonBg: '#A1462A',
      buttonText: '#FFFFFF',
      calendarHighlight: '#B4690E',
    },
  },
  {
    id: 'lavender-dawn',
    name: 'Lavender Dawn',
    tagline: 'Soft iris & whisper-light cream',
    isDark: false,
    colors: {
      bg: '#F8F5FB',
      surface: '#FFFFFF',
      inset: '#EFE9F5',
      border: '#E1D8EA',
      ink: '#221C2B',
      muted: '#6A617A',
      accent: '#634A8E',
      sidebarBg: '#F2ECF8',
      navActiveBg: '#E7DDF2',
      iconColor: '#634A8E',
      buttonBg: '#634A8E',
      buttonText: '#FFFFFF',
      calendarHighlight: '#9F3E5D',
      gradientEnabled: true,
      gradientFrom: '#F8F5FB',
      gradientTo: '#FBF2F6',
    },
  },
  {
    id: 'solar-cream',
    name: 'Solar Cream',
    tagline: 'Golden morning light & linen',
    isDark: false,
    colors: {
      bg: '#FDF9F0',
      surface: '#FFFFFF',
      inset: '#F5EDDD',
      border: '#E7DBC1',
      ink: '#281F12',
      muted: '#736249',
      accent: '#9A5B0C',
      sidebarBg: '#F8F1E4',
      navActiveBg: '#F5E5C4',
      iconColor: '#9A5B0C',
      buttonBg: '#9A5B0C',
      buttonText: '#FFFFFF',
      calendarHighlight: '#B45309',
    },
  },
  {
    id: 'midnight-forest',
    name: 'Midnight Forest',
    tagline: 'Deep pine dusk & soft mint',
    isDark: true,
    colors: {
      bg: '#0E1311',
      surface: '#151B18',
      inset: '#1E2723',
      border: '#2B3631',
      ink: '#F1F5F2',
      muted: '#9AA8A1',
      accent: '#6FB49D',
      sidebarBg: '#121815',
      navActiveBg: '#1E312A',
      iconColor: '#6FB49D',
      buttonBg: '#6FB49D',
      buttonText: '#0B1210',
      calendarHighlight: '#E0A458',
    },
  },
  {
    id: 'nordic-slate',
    name: 'Nordic Slate',
    tagline: 'Quiet midnight indigo & frost',
    isDark: true,
    colors: {
      bg: '#0D1117',
      surface: '#151B23',
      inset: '#1E2632',
      border: '#2D3746',
      ink: '#ECF1F7',
      muted: '#96A4B7',
      accent: '#7CAEE0',
      sidebarBg: '#11161D',
      navActiveBg: '#1B2A3C',
      iconColor: '#7CAEE0',
      buttonBg: '#7CAEE0',
      buttonText: '#0B1219',
      calendarHighlight: '#C084FC',
      gradientEnabled: true,
      gradientFrom: '#0D1117',
      gradientTo: '#131A26',
    },
  },
  {
    id: 'plum-dusk',
    name: 'Plum Dusk',
    tagline: 'Velvet twilight & soft rose gold',
    isDark: true,
    colors: {
      bg: '#141016',
      surface: '#1D1720',
      inset: '#28202C',
      border: '#382D3E',
      ink: '#F5EFF7',
      muted: '#AE9FB5',
      accent: '#D291BC',
      sidebarBg: '#18131B',
      navActiveBg: '#2F2235',
      iconColor: '#D291BC',
      buttonBg: '#D291BC',
      buttonText: '#1A111D',
      calendarHighlight: '#F0B87F',
    },
  },
];

export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0.5;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

export function getContrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

export function parseCustomPaletteJson(raw?: string | null): CustomColorPalette | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as CustomColorPalette;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function serializeCustomPalette(palette: CustomColorPalette | null): string {
  if (!palette) return '';
  try {
    return JSON.stringify(palette);
  } catch {
    return '';
  }
}

/**
 * Extracts a harmonious color palette from an uploaded image locally using HTML5 Canvas.
 * Runs 100% client-side with zero external dependencies or uploads.
 */
export async function extractPaletteFromImage(file: File): Promise<{
  swatches: string[];
  suggested: NonNullable<CustomColorPalette['savedPalettes']>[number]['colors'];
}> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    const size = 64;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas not available.');
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    // Quantize pixels into coarse buckets to find dominant colors
    const buckets = new Map<string, { r: number; g: number; b: number; count: number; sat: number }>();
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 180) continue;
      const qr = Math.round(r / 24) * 24;
      const qg = Math.round(g / 24) * 24;
      const qb = Math.round(b / 24) * 24;
      const key = `${qr},${qg},${qb}`;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      const prev = buckets.get(key) || { r: 0, g: 0, b: 0, count: 0, sat: 0 };
      prev.r += r;
      prev.g += g;
      prev.b += b;
      prev.count += 1;
      prev.sat = Math.max(prev.sat, sat);
      buckets.set(key, prev);
    }

    const toHex = (r: number, g: number, b: number) =>
      `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

    const ranked = Array.from(buckets.values())
      .map((entry) => ({
        hex: toHex(entry.r / entry.count, entry.g / entry.count, entry.b / entry.count),
        count: entry.count,
        sat: entry.sat,
        lum: relativeLuminance(toHex(entry.r / entry.count, entry.g / entry.count, entry.b / entry.count)),
      }))
      .sort((a, b) => b.count - a.count);

    const swatches: string[] = [];
    for (const c of ranked) {
      if (swatches.length >= 6) break;
      const tooClose = swatches.some((s) => {
        const a1 = hexToRgb(s);
        const a2 = hexToRgb(c.hex);
        if (!a1 || !a2) return false;
        return Math.abs(a1.r - a2.r) + Math.abs(a1.g - a2.g) + Math.abs(a1.b - a2.b) < 75;
      });
      if (!tooClose) swatches.push(c.hex);
    }

    const accentCandidate =
      [...ranked].sort((a, b) => b.sat * Math.sqrt(b.count) - a.sat * Math.sqrt(a.count)).find((c) => c.lum > 0.06 && c.lum < 0.72) ||
      ranked[0];

    const accent = accentCandidate?.hex || '#2F5D50';
    const bg = mixHex(accent, { r: 252, g: 251, b: 249 }, 0.92);
    const sidebarBg = mixHex(accent, { r: 246, g: 244, b: 240 }, 0.86);
    const inset = mixHex(accent, { r: 242, g: 240, b: 235 }, 0.84);
    const border = mixHex(accent, { r: 226, g: 222, b: 214 }, 0.78);
    const navActiveBg = mixHex(accent, { r: 255, g: 255, b: 255 }, 0.82);
    const buttonText = computeContrastInk(accent);

    return {
      swatches: swatches.length > 0 ? swatches : [accent, bg, sidebarBg, border],
      suggested: {
        bg,
        surface: '#FFFFFF',
        inset,
        border,
        ink: '#1C1917',
        muted: '#65615C',
        accent,
        sidebarBg,
        navActiveBg,
        iconColor: accent,
        buttonBg: accent,
        buttonText,
        calendarHighlight: swatches[1] || accent,
        gradientEnabled: true,
        gradientFrom: bg,
        gradientTo: mixHex(swatches[1] || accent, { r: 255, g: 255, b: 255 }, 0.9),
      },
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function computeResolvedTokens(
  settings: Partial<UserSettings>,
  isDark: boolean
) {
  const activeSeason = resolveActiveSeason(settings);
  const base = activeSeason
    ? isDark
      ? SEASON_CONFIGS[activeSeason].dark
      : SEASON_CONFIGS[activeSeason].light
    : isDark
      ? DEFAULT_SOLIS_DARK
      : DEFAULT_SOLIS_LIGHT;

  const tint: BgTintType = settings.bgTint || 'default';
  let bg = base.bg;
  let inset = base.inset;
  if (!isDark) {
    if (tint === 'paper') {
      bg = '#FBF9F4';
      inset = '#F1EDE4';
    } else if (tint === 'crisp') {
      bg = '#F7F8FA';
      inset = '#ECEFF3';
    } else if (tint === 'soft') {
      bg = mixHex(base.accent, { r: 255, g: 255, b: 255 }, 0.94);
      inset = mixHex(base.accent, { r: 255, g: 255, b: 255 }, 0.87);
    }
  } else {
    if (tint === 'paper') {
      bg = '#13110F';
      inset = '#1F1C18';
    } else if (tint === 'crisp') {
      bg = '#0B0E12';
      inset = '#161B22';
    } else if (tint === 'soft') {
      bg = mixHex(base.accent, { r: 14, g: 16, b: 18 }, 0.92);
      inset = mixHex(base.accent, { r: 20, g: 22, b: 26 }, 0.85);
    }
  }

  const palette = parseCustomPaletteJson(settings.customPaletteJson);
  const validHex = (val?: string) => (val && hexToRgb(val) ? val : '');

  const customAccent = validHex(palette?.accent) || validHex(settings.accentColor);
  const accent = customAccent || base.accent;
  const accentHover = customAccent
    ? mixHex(customAccent, isDark ? { r: 255, g: 255, b: 255 } : { r: 0, g: 0, b: 0 }, 0.16)
    : base.accentHover;
  const accentSoft = customAccent
    ? mixHex(customAccent, isDark ? { r: 20, g: 22, b: 26 } : { r: 255, g: 255, b: 255 }, isDark ? 0.8 : 0.88)
    : base.accentSoft;
  const accentInk = customAccent ? computeContrastInk(customAccent) : base.accentInk;

  const finalBg = validHex(palette?.bg) || bg;
  const finalSurface = validHex(palette?.surface) || base.surface;
  const finalInset = validHex(palette?.inset) || inset;
  const finalBorder = validHex(palette?.border) || base.border;
  const finalInk = validHex(palette?.ink) || base.ink;
  const finalMuted = validHex(palette?.muted) || base.muted;
  const sidebarBg = validHex(palette?.sidebarBg) || finalInset;
  const navActiveBg = validHex(palette?.navActiveBg) || accentSoft;
  const iconColor = validHex(palette?.iconColor) || accent;
  const buttonBg = validHex(palette?.buttonBg) || accent;
  const buttonText = validHex(palette?.buttonText) || computeContrastInk(buttonBg);
  const calendarHighlight = validHex(palette?.calendarHighlight) || accent;
  const gradientEnabled = Boolean(palette?.gradientEnabled && validHex(palette?.gradientFrom) && validHex(palette?.gradientTo));
  const bgGradient = gradientEnabled
    ? `linear-gradient(135deg, ${palette!.gradientFrom} 0%, ${palette!.gradientTo} 100%)`
    : 'none';

  return {
    activeSeason,
    ...base,
    bg: finalBg,
    surface: finalSurface,
    inset: finalInset,
    border: finalBorder,
    ink: finalInk,
    muted: finalMuted,
    accent,
    accentHover,
    accentSoft,
    accentInk,
    sidebarBg,
    navActiveBg,
    iconColor,
    buttonBg,
    buttonText,
    calendarHighlight,
    gradientEnabled,
    bgGradient,
    fontStyle: (settings.fontStyle || 'serif') as FontStyleType,
  };
}

export function applyAppTheme(settings: Partial<UserSettings>) {
  if (typeof document === 'undefined') return;
  const theme = settings.theme || 'light';
  const prefersDark =
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);

  const root = document.documentElement;
  root.classList.toggle('dark', isDark);

  const tokens = computeResolvedTokens(settings, isDark);
  if (tokens.activeSeason) {
    root.setAttribute('data-season', tokens.activeSeason);
  } else {
    root.removeAttribute('data-season');
  }
  root.setAttribute('data-bg-tint', settings.bgTint || 'default');
  root.setAttribute('data-font-style', tokens.fontStyle);
  root.setAttribute('data-has-gradient', tokens.gradientEnabled ? 'true' : 'false');

  root.style.setProperty('--solis-bg', tokens.bg);
  root.style.setProperty('--solis-surface', tokens.surface);
  root.style.setProperty('--solis-inset', tokens.inset);
  root.style.setProperty('--solis-border', tokens.border);
  root.style.setProperty('--solis-ink', tokens.ink);
  root.style.setProperty('--solis-muted', tokens.muted);
  root.style.setProperty('--solis-accent', tokens.accent);
  root.style.setProperty('--solis-accent-hover', tokens.accentHover);
  root.style.setProperty('--solis-accent-soft', tokens.accentSoft);
  root.style.setProperty('--solis-accent-ink', tokens.accentInk);
  root.style.setProperty('--solis-sidebar-bg', tokens.sidebarBg);
  root.style.setProperty('--solis-nav-active', tokens.navActiveBg);
  root.style.setProperty('--solis-icon', tokens.iconColor);
  root.style.setProperty('--solis-btn-bg', tokens.buttonBg);
  root.style.setProperty('--solis-btn-ink', tokens.buttonText);
  root.style.setProperty('--solis-cal-highlight', tokens.calendarHighlight);
  root.style.setProperty('--solis-bg-gradient', tokens.bgGradient);
  root.style.setProperty('--solis-glow', tokens.glow);

  try {
    localStorage.setItem('solis_theme', theme);
    localStorage.setItem(
      'solis_theme_prefs',
      JSON.stringify({
        seasonMode: settings.seasonMode || 'auto',
        manualSeason: settings.manualSeason || 'spring',
        hemisphere: settings.hemisphere || 'north',
        accentColor: settings.accentColor || '',
        bgTint: settings.bgTint || 'default',
        fontStyle: settings.fontStyle || 'serif',
        customPaletteJson: settings.customPaletteJson || '',
      })
    );
  } catch {
    // ignore storage errors
  }
}
