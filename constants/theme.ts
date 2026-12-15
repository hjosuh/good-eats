import { Platform } from 'react-native';

export type ColorScheme = 'light' | 'dark';

export type Palette = {
  scheme: ColorScheme;
  bg: string;
  surface: string;
  card: string;
  fill: string;
  text: string;
  textMuted: string;
  textFaint: string;
  accent: string;
  accentPressed: string;
  accentSoft: string;
  onAccent: string;
  hairline: string;
  danger: string;
  dangerSoft: string;
  scrim: string;
  /** Translucent gray for loading placeholders, so they read on both the page and cards. */
  skeleton: string;
};

export const palettes: Record<ColorScheme, Palette> = {
  light: {
    scheme: 'light',
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    card: '#F7F7F5',
    fill: '#F2F2EE',
    text: '#0D1412',
    textMuted: '#666E6B',
    textFaint: '#9FA6A3',
    accent: '#0B5F54',
    accentPressed: '#084A41',
    accentSoft: '#E6F1EF',
    onAccent: '#FFFFFF',
    hairline: 'rgba(13, 20, 18, 0.08)',
    danger: '#C93C3C',
    dangerSoft: 'rgba(201, 60, 60, 0.09)',
    scrim: 'rgba(6, 10, 9, 0.45)',
    skeleton: 'rgba(13, 20, 18, 0.07)',
  },
  dark: {
    scheme: 'dark',
    bg: '#080A0B',
    surface: '#121617',
    card: '#131719',
    fill: '#1C2123',
    text: '#F3F5F4',
    textMuted: '#8E9794',
    textFaint: '#596360',
    accent: '#3AA894',
    accentPressed: '#2F8E7D',
    accentSoft: 'rgba(58, 168, 148, 0.15)',
    onAccent: '#04110E',
    hairline: 'rgba(243, 245, 244, 0.09)',
    danger: '#EF6F6F',
    dangerSoft: 'rgba(239, 111, 111, 0.13)',
    scrim: 'rgba(0, 0, 0, 0.65)',
    skeleton: 'rgba(243, 245, 244, 0.075)',
  },
};

/** The app icon's colors. The launch screen uses them in light and dark mode alike (see app.json). */
export const brand = {
  teal: '#0B5F54',
  onTeal: '#FFFFFF',
  /** Quieter words, panels and rules on teal (the shareable recap card). */
  onTealSoft: 'rgba(255, 255, 255, 0.72)',
  onTealPanel: 'rgba(255, 255, 255, 0.14)',
  onTealRule: 'rgba(255, 255, 255, 0.2)',
  /** The wordmark's dot on teal: the dark palette's lighter teal. */
  tealDot: palettes.dark.accent,
};

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 40,
};

/** Horizontal page gutter. */
export const gutter = 20;

/** Content column cap so tablets and large phones in landscape keep phone proportions. */
export const maxContentWidth = 560;

export const radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  pill: 999,
};

export const fonts = {
  regular: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semibold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
  heavy: 'DMSans_800ExtraBold',
};

export const type = {
  display: { fontFamily: fonts.heavy, fontSize: 32, letterSpacing: -1.1, lineHeight: 36 },
  title: { fontFamily: fonts.bold, fontSize: 22, letterSpacing: -0.6, lineHeight: 27 },
  name: { fontFamily: fonts.semibold, fontSize: 15, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  meta: { fontFamily: fonts.medium, fontSize: 13 },
  label: { fontFamily: fonts.semibold, fontSize: 13, letterSpacing: 0 },
} as const;

export const motion = {
  press: { duration: 90 },
  release: { duration: 160 },
  enter: 260,
  exit: 180,
};

/** expo-image's web cross-fade can stall at opacity 0 when a cached image loads instantly, so fades are native-only. */
export function imageFade(duration: number) {
  return Platform.OS === 'web' ? undefined : ({ duration, effect: 'cross-dissolve' } as const);
}
