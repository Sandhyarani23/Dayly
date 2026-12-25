import type { ChatThemeConfig } from '../types';
import { computeContrastInk } from './theme';

export interface ChatThemePreset {
  id: string;
  label: string;
  description: string;
  config: ChatThemeConfig;
}

export const CHAT_THEME_PRESETS: ChatThemePreset[] = [
  {
    id: 'minimal',
    label: 'Minimal',
    description: 'Clean airy journal paper',
    config: {
      presetId: 'minimal',
      bgType: 'solid',
      bgColor: '#FAF9F6',
      userBubbleColor: '#2F5D50',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFFFF',
      aiTextColor: '#1C1917',
    },
  },
  {
    id: 'winter',
    label: 'Winter',
    description: 'Crisp snow & frost blue',
    config: {
      presetId: 'winter',
      bgType: 'gradient',
      bgColor: '#EDF4FA',
      bgColor2: '#D5E5F3',
      bgGradientAngle: 160,
      userBubbleColor: '#2B5B84',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFFFF',
      aiTextColor: '#17212B',
    },
  },
  {
    id: 'spring',
    label: 'Spring',
    description: 'Soft sage & blush petals',
    config: {
      presetId: 'spring',
      bgType: 'gradient',
      bgColor: '#F3FAF4',
      bgColor2: '#F9E8EF',
      bgGradientAngle: 145,
      userBubbleColor: '#4F7A5A',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFFFF',
      aiTextColor: '#1F2920',
    },
  },
  {
    id: 'summer',
    label: 'Summer',
    description: 'Warm cream & sunlit gold',
    config: {
      presetId: 'summer',
      bgType: 'gradient',
      bgColor: '#FEF9EC',
      bgColor2: '#FDE8BE',
      bgGradientAngle: 140,
      userBubbleColor: '#B4690E',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFFFF',
      aiTextColor: '#292014',
    },
  },
  {
    id: 'autumn',
    label: 'Autumn',
    description: 'Cozy terracotta & amber',
    config: {
      presetId: 'autumn',
      bgType: 'gradient',
      bgColor: '#FBF3EC',
      bgColor2: '#EED6C2',
      bgGradientAngle: 155,
      userBubbleColor: '#9A4A2E',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFFFF',
      aiTextColor: '#291E18',
    },
  },
  {
    id: 'lavender',
    label: 'Lavender',
    description: 'Calm lilac dusk',
    config: {
      presetId: 'lavender',
      bgType: 'gradient',
      bgColor: '#F4F0FA',
      bgColor2: '#E3DAF4',
      bgGradientAngle: 150,
      userBubbleColor: '#6B5B95',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFFFF',
      aiTextColor: '#241E33',
    },
  },
  {
    id: 'ocean',
    label: 'Ocean',
    description: 'Deep sea breeze',
    config: {
      presetId: 'ocean',
      bgType: 'gradient',
      bgColor: '#E8F6F8',
      bgColor2: '#C2E3EC',
      bgGradientAngle: 165,
      userBubbleColor: '#155E75',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFFFF',
      aiTextColor: '#0F2A33',
    },
  },
  {
    id: 'sunset',
    label: 'Sunset',
    description: 'Peach & soft coral glow',
    config: {
      presetId: 'sunset',
      bgType: 'gradient',
      bgColor: '#FFF1EB',
      bgColor2: '#F9D2CC',
      bgGradientAngle: 135,
      userBubbleColor: '#C24D3A',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFFFF',
      aiTextColor: '#2E1A16',
    },
  },
  {
    id: 'forest',
    label: 'Forest',
    description: 'Quiet pine & moss',
    config: {
      presetId: 'forest',
      bgType: 'gradient',
      bgColor: '#EAF2EC',
      bgColor2: '#D0E0D4',
      bgGradientAngle: 160,
      userBubbleColor: '#264B38',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFFFF',
      aiTextColor: '#15241C',
    },
  },
  {
    id: 'midnight',
    label: 'Midnight',
    description: 'Starry deep slate',
    config: {
      presetId: 'midnight',
      bgType: 'gradient',
      bgColor: '#0F172A',
      bgColor2: '#1E293B',
      bgGradientAngle: 160,
      userBubbleColor: '#4F7CAC',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#1E293B',
      aiTextColor: '#F1F5F9',
    },
  },
  {
    id: 'pastel',
    label: 'Pastel',
    description: 'Airy mint & sky wash',
    config: {
      presetId: 'pastel',
      bgType: 'gradient',
      bgColor: '#F0F9FF',
      bgColor2: '#FCE7F3',
      bgGradientAngle: 130,
      userBubbleColor: '#5B7FA6',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFFFF',
      aiTextColor: '#1E293B',
    },
  },
  {
    id: 'romantic',
    label: 'Romantic',
    description: 'Velvet rose & cream',
    config: {
      presetId: 'romantic',
      bgType: 'gradient',
      bgColor: '#FCF2F4',
      bgColor2: '#F5DCE2',
      bgGradientAngle: 150,
      userBubbleColor: '#9F3E5D',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFFFF',
      aiTextColor: '#301921',
    },
  },
  {
    id: 'warm-cozy',
    label: 'Warm & Cozy',
    description: 'Latte, linen & candlelight',
    config: {
      presetId: 'warm-cozy',
      bgType: 'gradient',
      bgColor: '#F7F1E8',
      bgColor2: '#E7DAC6',
      bgGradientAngle: 155,
      userBubbleColor: '#6D4C3D',
      userTextColor: '#FFFFFF',
      aiBubbleColor: '#FFFCF7',
      aiTextColor: '#2A1F19',
    },
  },
];

export const DEFAULT_CHAT_THEME = CHAT_THEME_PRESETS[0].config;

export function parseChatThemeJson(raw?: string): ChatThemeConfig | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ChatThemeConfig>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!parsed.bgType || !parsed.bgColor || !parsed.userBubbleColor || !parsed.aiBubbleColor) {
      return null;
    }
    return {
      presetId: String(parsed.presetId || 'custom').slice(0, 40),
      bgType: parsed.bgType === 'gradient' || parsed.bgType === 'image' ? parsed.bgType : 'solid',
      bgColor: String(parsed.bgColor).slice(0, 24),
      bgColor2: parsed.bgColor2 ? String(parsed.bgColor2).slice(0, 24) : undefined,
      bgGradientAngle:
        typeof parsed.bgGradientAngle === 'number'
          ? Math.max(0, Math.min(360, Math.round(parsed.bgGradientAngle)))
          : 150,
      bgImageUrl:
        parsed.bgImageUrl && /^https:\/\//i.test(parsed.bgImageUrl)
          ? String(parsed.bgImageUrl).slice(0, 1800)
          : undefined,
      bgOpacity:
        typeof parsed.bgOpacity === 'number' ? Math.max(0.1, Math.min(1, parsed.bgOpacity)) : 0.72,
      bgBlur: typeof parsed.bgBlur === 'number' ? Math.max(0, Math.min(16, Math.round(parsed.bgBlur))) : 4,
      userBubbleColor: String(parsed.userBubbleColor).slice(0, 24),
      userTextColor: String(parsed.userTextColor || '#FFFFFF').slice(0, 24),
      aiBubbleColor: String(parsed.aiBubbleColor).slice(0, 24),
      aiTextColor: String(parsed.aiTextColor || '#1C1917').slice(0, 24),
      accentColor: parsed.accentColor ? String(parsed.accentColor).slice(0, 24) : undefined,
      customPalette: Array.isArray(parsed.customPalette)
        ? parsed.customPalette.filter((c) => typeof c === 'string').slice(0, 6)
        : undefined,
    };
  } catch {
    return null;
  }
}

export function serializeChatTheme(config: ChatThemeConfig): string {
  const clean: ChatThemeConfig = {
    presetId: config.presetId || 'custom',
    bgType: config.bgType,
    bgColor: config.bgColor,
    ...(config.bgColor2 ? { bgColor2: config.bgColor2 } : {}),
    ...(config.bgType === 'gradient' ? { bgGradientAngle: config.bgGradientAngle ?? 150 } : {}),
    ...(config.bgType === 'image' && config.bgImageUrl ? { bgImageUrl: config.bgImageUrl } : {}),
    ...(config.bgType === 'image' ? { bgOpacity: Number((config.bgOpacity ?? 0.72).toFixed(2)), bgBlur: config.bgBlur ?? 4 } : {}),
    userBubbleColor: config.userBubbleColor,
    userTextColor: config.userTextColor || computeContrastInk(config.userBubbleColor),
    aiBubbleColor: config.aiBubbleColor,
    aiTextColor: config.aiTextColor || computeContrastInk(config.aiBubbleColor),
    ...(config.customPalette?.length ? { customPalette: config.customPalette.slice(0, 5) } : {}),
  };
  return JSON.stringify(clean).slice(0, 3450);
}

/**
 * Extracts a harmonious 5-color palette from a CORS-enabled image (like Cloudinary)
 * using HTML5 canvas quantization so the user can auto-style their chat bubbles.
 */
export async function extractPaletteFromImageUrl(url: string): Promise<{
  palette: string[];
  suggestedUserBubble: string;
  suggestedUserText: string;
  suggestedAiBubble: string;
  suggestedAiText: string;
  suggestedBgTint: string;
}> {
  const loadUrl =
    url.includes('res.cloudinary.com') && url.includes('/upload/') && !url.includes('/upload/w_')
      ? url.replace('/upload/', '/upload/w_128,c_limit,q_70,f_jpg/')
      : url;

  const img = new Image();
  img.crossOrigin = 'anonymous';

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not read image pixels for palette extraction.'));
    img.src = loadUrl;
  });

  const canvas = document.createElement('canvas');
  const w = 48;
  const h = 48;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser.');
  ctx.drawImage(img, 0, 0, w, h);

  const { data } = ctx.getImageData(0, 0, w, h);
  const buckets = new Map<string, { r: number; g: number; b: number; count: number; sat: number; lum: number }>();

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 180) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // Quantize into 24-step RGB buckets
    const qr = Math.round(r / 24) * 24;
    const qg = Math.round(g / 24) * 24;
    const qb = Math.round(b / 24) * 24;
    const key = `${qr},${qg},${qb}`;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

    const existing = buckets.get(key);
    if (existing) {
      existing.r += r;
      existing.g += g;
      existing.b += b;
      existing.count += 1;
      existing.sat += sat;
      existing.lum += lum;
    } else {
      buckets.set(key, { r, g, b, count: 1, sat, lum });
    }
  }

  const toHex = (r: number, g: number, b: number) =>
    `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

  const sorted = Array.from(buckets.values())
    .map((b) => ({
      r: b.r / b.count,
      g: b.g / b.count,
      b: b.b / b.count,
      count: b.count,
      sat: b.sat / b.count,
      lum: b.lum / b.count,
      score: b.count * (0.45 + b.sat / b.count),
    }))
    .sort((a, b) => b.score - a.score);

  const picked: typeof sorted = [];
  for (const cand of sorted) {
    if (picked.length >= 5) break;
    const tooClose = picked.some(
      (p) => Math.hypot(p.r - cand.r, p.g - cand.g, p.b - cand.b) < 42
    );
    if (!tooClose) picked.push(cand);
  }
  while (picked.length < 5 && sorted[picked.length]) {
    picked.push(sorted[picked.length]);
  }

  const palette = picked.map((p) => toHex(p.r, p.g, p.b));
  // Pick a rich darker color for user bubble to maintain crisp readability
  const userPick =
    picked.find((p) => p.lum >= 0.16 && p.lum <= 0.56) ||
    picked[0] || { r: 47, g: 93, b: 80, lum: 0.3 };
  const suggestedUserBubble = toHex(userPick.r * 0.9, userPick.g * 0.9, userPick.b * 0.9);
  const suggestedUserText = computeContrastInk(suggestedUserBubble);

  // Soft translucent white/dark card for AI bubble
  const avgLum = sorted.slice(0, 6).reduce((s, p) => s + p.lum, 0) / Math.max(1, Math.min(6, sorted.length));
  const darkScene = avgLum < 0.42;

  return {
    palette: palette.length > 0 ? palette : ['#2F5D50', '#6E8F82', '#D8E3DD', '#F5F3EE', '#1C1917'],
    suggestedUserBubble,
    suggestedUserText,
    suggestedAiBubble: darkScene ? '#1E242B' : '#FFFFFF',
    suggestedAiText: darkScene ? '#F3F4F6' : '#1C1917',
    suggestedBgTint: darkScene ? '#11161C' : '#F6F5F2',
  };
}
