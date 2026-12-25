import type { BgTintType, FontStyleType, SeasonMode, SeasonType, UserSettings } from '../types';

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

  const customAccent = settings.accentColor && hexToRgb(settings.accentColor) ? settings.accentColor : '';
  const accent = customAccent || base.accent;
  const accentHover = customAccent
    ? mixHex(customAccent, isDark ? { r: 255, g: 255, b: 255 } : { r: 0, g: 0, b: 0 }, 0.16)
    : base.accentHover;
  const accentSoft = customAccent
    ? mixHex(customAccent, isDark ? { r: 20, g: 22, b: 26 } : { r: 255, g: 255, b: 255 }, isDark ? 0.8 : 0.88)
    : base.accentSoft;
  const accentInk = customAccent ? computeContrastInk(customAccent) : base.accentInk;

  return {
    activeSeason,
    ...base,
    bg,
    inset,
    accent,
    accentHover,
    accentSoft,
    accentInk,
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
      })
    );
  } catch {
    // ignore storage errors
  }
}
