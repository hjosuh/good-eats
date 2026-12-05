import { Platform } from 'react-native';

export type ColorScheme = 'light' | 'dark';

export type Palette = {
  scheme: ColorScheme;
  bg: string;
  surface: string;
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
  scrim: string;
};

export const palettes: Record<ColorScheme, Palette> = {
  light: {
    scheme: 'light',
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    fill: '#F3F3F0',
    text: '#0D1412',
    textMuted: '#6A716E',
    textFaint: '#A3A9A6',
    accent: '#0B5F54',
    accentPressed: '#084A41',
    accentSoft: '#E6F0EE',
    onAccent: '#FFFFFF',
    hairline: 'rgba(13, 20, 18, 0.1)',
    danger: '#C93C3C',
    scrim: 'rgba(6, 10, 9, 0.4)',
  },
  dark: {
    scheme: 'dark',
    bg: '#07090A',
    surface: '#111415',
    fill: '#191D1E',
    text: '#F2F4F3',
    textMuted: '#8D9592',
    textFaint: '#596260',
    accent: '#3AA894',
    accentPressed: '#2F8E7D',
    accentSoft: 'rgba(58, 168, 148, 0.14)',
    onAccent: '#04110E',
    hairline: 'rgba(242, 244, 243, 0.09)',
    danger: '#EB6B6B',
    scrim: 'rgba(0, 0, 0, 0.6)',
  },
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
export const gutter = 16;

export const radii = {
  sm: 10,
  md: 14,
  lg: 18,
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
  title: { fontFamily: fonts.bold, fontSize: 24, letterSpacing: -0.7, lineHeight: 29 },
  name: { fontFamily: fonts.semibold, fontSize: 15, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  meta: { fontFamily: fonts.medium, fontSize: 13 },
  label: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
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
