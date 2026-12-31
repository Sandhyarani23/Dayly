import type { AvatarAppearanceConfig, VideoBackgroundPreset } from '../types';

export const VIDEO_BACKGROUNDS: VideoBackgroundPreset[] = [
  {
    id: 'warm-studio',
    label: 'Warm Studio',
    description: 'Soft sunlit cream plaster with oak warmth',
    skyTop: '#EDE4D7',
    skyBottom: '#D6C7B2',
    fogColor: '#DFD2C0',
    wallColor: '#E8DDD0',
    accentColor: '#2F5D50',
    keyColor: '#FFF0D8',
    keyIntensity: 2.35,
    hemiSky: '#F8F2EA',
    hemiGround: '#8E7963',
    hemiIntensity: 1.05,
    rimColor: '#B8D4C9',
    swatchCss: 'linear-gradient(135deg, #F3EBE0 0%, #D9C8B2 100%)',
    dark: false,
  },
  {
    id: 'lavender-twilight',
    label: 'Lavender Dusk',
    description: 'Calm pastel twilight with gentle indigo rim light',
    skyTop: '#2F2845',
    skyBottom: '#5D4F7A',
    fogColor: '#3E3459',
    wallColor: '#352D4D',
    accentColor: '#B9A6E8',
    keyColor: '#FFE8DC',
    keyIntensity: 2.25,
    hemiSky: '#CFC2F2',
    hemiGround: '#3E3254',
    hemiIntensity: 0.9,
    rimColor: '#A894E6',
    swatchCss: 'linear-gradient(135deg, #322A4A 0%, #74629B 100%)',
    dark: true,
  },
  {
    id: 'botanical-conservatory',
    label: 'Botanical',
    description: 'Airy sage greenhouse bathed in diffused daylight',
    skyTop: '#DCE7DE',
    skyBottom: '#B8CCB9',
    fogColor: '#C9D9CA',
    wallColor: '#D4E2D5',
    accentColor: '#2F5D50',
    keyColor: '#FFF8E8',
    keyIntensity: 2.25,
    hemiSky: '#EDF7EE',
    hemiGround: '#6B7E68',
    hemiIntensity: 1.15,
    rimColor: '#A5D6BA',
    swatchCss: 'linear-gradient(135deg, #E4EFE5 0%, #9FBDA3 100%)',
    dark: false,
  },
  {
    id: 'golden-hour',
    label: 'Golden Hour',
    description: 'Amber late-afternoon sunlight through an arched window',
    skyTop: '#F3D7B6',
    skyBottom: '#D69E74',
    fogColor: '#E5B994',
    wallColor: '#E9C5A2',
    accentColor: '#9C5630',
    keyColor: '#FFE2B3',
    keyIntensity: 2.55,
    hemiSky: '#FFF1DB',
    hemiGround: '#8B5F45',
    hemiIntensity: 1.0,
    rimColor: '#FFC48A',
    swatchCss: 'linear-gradient(135deg, #F5DFC2 0%, #D49469 100%)',
    dark: false,
  },
  {
    id: 'soft-minimal',
    label: 'Cream Minimal',
    description: 'Clean editorial alabaster backdrop with neutral balance',
    skyTop: '#F5F3EE',
    skyBottom: '#E3DFD7',
    fogColor: '#ECE9E2',
    wallColor: '#F0EDE7',
    accentColor: '#2F5D50',
    keyColor: '#FFFBF4',
    keyIntensity: 2.15,
    hemiSky: '#FFFFFF',
    hemiGround: '#999287',
    hemiIntensity: 1.2,
    rimColor: '#C7D6D0',
    swatchCss: 'linear-gradient(135deg, #FAF8F4 0%, #DDD8CE 100%)',
    dark: false,
  },
  {
    id: 'night-observatory',
    label: 'Night Study',
    description: 'Quiet slate-blue sanctuary with warm desk key light',
    skyTop: '#16202C',
    skyBottom: '#2B3E52',
    fogColor: '#1E2C3B',
    wallColor: '#1B2735',
    accentColor: '#6BA894',
    keyColor: '#FFE9CE',
    keyIntensity: 2.3,
    hemiSky: '#90B1CF',
    hemiGround: '#242D38',
    hemiIntensity: 0.85,
    rimColor: '#6BA894',
    swatchCss: 'linear-gradient(135deg, #16202C 0%, #344D66 100%)',
    dark: true,
  },
];

export const SKIN_TONES = [
  { label: 'Porcelain', hex: '#F3D8C7' },
  { label: 'Warm Ivory', hex: '#E8C2A6' },
  { label: 'Honey', hex: '#D4A17A' },
  { label: 'Caramel', hex: '#B98159' },
  { label: 'Chestnut', hex: '#8F5B3C' },
  { label: 'Espresso', hex: '#5D3925' },
];

export const HAIR_COLORS = [
  { label: 'Soft Black', hex: '#231F20' },
  { label: 'Dark Espresso', hex: '#3B2820' },
  { label: 'Warm Auburn', hex: '#6F3728' },
  { label: 'Honey Brown', hex: '#8E6142' },
  { label: 'Sand Blonde', hex: '#C6A373' },
  { label: 'Silver Sage', hex: '#9A9EA6' },
  { label: 'Lavender Mist', hex: '#7A6B9C' },
];

export const EYE_COLORS = [
  { label: 'Deep Hazel', hex: '#5B432F' },
  { label: 'Warm Amber', hex: '#8E6234' },
  { label: 'Forest Sage', hex: '#4C6F61' },
  { label: 'Slate Blue', hex: '#4E6E8B' },
  { label: 'Obsidian', hex: '#262326' },
];

export const OUTFIT_COLORS = [
  { label: 'Solis Sage', hex: '#2F5D50' },
  { label: 'Oatmeal', hex: '#CFC6B8' },
  { label: 'Lavender', hex: '#7B6D9D' },
  { label: 'Terracotta', hex: '#9E5540' },
  { label: 'Midnight', hex: '#263342' },
  { label: 'Charcoal', hex: '#363938' },
  { label: 'Dusty Rose', hex: '#9D6D76' },
];

export const DEFAULT_AVATAR_CONFIG: AvatarAppearanceConfig = {
  presetId: 'solis-warm',
  engine: 'procedural',
  displayName: 'Solis',
  skinTone: '#E8C2A6',
  hairStyle: 'soft-bob',
  hairColor: '#3B2820',
  eyeColor: '#4C6F61',
  outfitStyle: 'sweater',
  outfitColor: '#2F5D50',
  accessory: 'none',
  backgroundId: 'warm-studio',
  showSubtitles: true,
  autoGestures: true,
  cameraMirror: true,
  customGlbUrl: '',
  customAnimationUrl: '',
};

export const AVATAR_PRESETS: Array<{
  id: string;
  label: string;
  subtitle: string;
  config: Partial<AvatarAppearanceConfig>;
}> = [
  {
    id: 'solis-warm',
    label: 'Solis Warm',
    subtitle: 'Gentle sage knit & soft bob',
    config: {
      skinTone: '#E8C2A6',
      hairStyle: 'soft-bob',
      hairColor: '#3B2820',
      eyeColor: '#4C6F61',
      outfitStyle: 'sweater',
      outfitColor: '#2F5D50',
      accessory: 'none',
      backgroundId: 'warm-studio',
    },
  },
  {
    id: 'lavender-sage',
    label: 'Lavender Dusk',
    subtitle: 'Evening calm & round frames',
    config: {
      skinTone: '#F3D8C7',
      hairStyle: 'wavy-long',
      hairColor: '#7A6B9C',
      eyeColor: '#4E6E8B',
      outfitStyle: 'scarf',
      outfitColor: '#7B6D9D',
      accessory: 'round-glasses',
      backgroundId: 'lavender-twilight',
    },
  },
  {
    id: 'midnight-scholar',
    label: 'Night Scholar',
    subtitle: 'Tailored blazer & thoughtful gaze',
    config: {
      skinTone: '#8F5B3C',
      hairStyle: 'short-textured',
      hairColor: '#231F20',
      eyeColor: '#5B432F',
      outfitStyle: 'blazer',
      outfitColor: '#263342',
      accessory: 'glasses',
      backgroundId: 'night-observatory',
    },
  },
  {
    id: 'sunlit-artist',
    label: 'Sunlit Artist',
    subtitle: 'Curly crown & warm terracotta',
    config: {
      skinTone: '#B98159',
      hairStyle: 'curly-crown',
      hairColor: '#231F20',
      eyeColor: '#8E6234',
      outfitStyle: 'hoodie',
      outfitColor: '#9E5540',
      accessory: 'earrings',
      backgroundId: 'golden-hour',
    },
  },
  {
    id: 'botanical-friend',
    label: 'Botanical',
    subtitle: 'High bun & studio headphones',
    config: {
      skinTone: '#D4A17A',
      hairStyle: 'high-bun',
      hairColor: '#6F3728',
      eyeColor: '#4C6F61',
      outfitStyle: 'sweater',
      outfitColor: '#CFC6B8',
      accessory: 'headphones',
      backgroundId: 'botanical-conservatory',
    },
  },
];

export function getVideoBackground(id: string): VideoBackgroundPreset {
  return VIDEO_BACKGROUNDS.find((b) => b.id === id) || VIDEO_BACKGROUNDS[0];
}

function storageKey(uid?: string | null): string {
  return `solis_avatar_config_v1_${uid || 'anon'}`;
}

export function loadAvatarConfig(uid?: string | null): AvatarAppearanceConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_AVATAR_CONFIG };
  try {
    const raw = window.localStorage.getItem(storageKey(uid));
    if (!raw) return { ...DEFAULT_AVATAR_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AvatarAppearanceConfig>;
    return {
      ...DEFAULT_AVATAR_CONFIG,
      ...parsed,
      // Never persist ephemeral blob: URLs across reloads
      customGlbUrl:
        typeof parsed.customGlbUrl === 'string' && parsed.customGlbUrl.startsWith('https://')
          ? parsed.customGlbUrl
          : '',
      customAnimationUrl:
        typeof parsed.customAnimationUrl === 'string' &&
        parsed.customAnimationUrl.startsWith('https://')
          ? parsed.customAnimationUrl
          : '',
    };
  } catch {
    return { ...DEFAULT_AVATAR_CONFIG };
  }
}

export function saveAvatarConfig(uid: string | null | undefined, config: AvatarAppearanceConfig): void {
  if (typeof window === 'undefined') return;
  try {
    const safe: AvatarAppearanceConfig = {
      ...config,
      customGlbUrl: config.customGlbUrl?.startsWith('https://') ? config.customGlbUrl : '',
      customAnimationUrl: config.customAnimationUrl?.startsWith('https://')
        ? config.customAnimationUrl
        : '',
    };
    window.localStorage.setItem(storageKey(uid), JSON.stringify(safe));
  } catch {
    // Ignore storage quota errors
  }
}
