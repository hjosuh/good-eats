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

/**
 * Warm, candlelit palettes: espresso and saffron after dark, paper and terracotta by day.
 * Surfaces stay close to the canvas so type, whitespace and photos carry the hierarchy.
 */
export const palettes: Record<ColorScheme, Palette> = {
  light: {
    scheme: 'light',
    bg: '#FAF6F0',
    surface: '#FFFCF7',
    card: '#F2ECE3',
    fill: '#ECE5DA',
    text: '#1E1A16',
    textMuted: '#6E655C',
    textFaint: '#A0968B',
    accent: '#B0502A',
    accentPressed: '#963F1F',
    accentSoft: 'rgba(176, 80, 42, 0.10)',
    onAccent: '#FFFCF7',
    hairline: 'rgba(30, 26, 22, 0.09)',
    danger: '#C23B32',
    dangerSoft: 'rgba(194, 59, 50, 0.09)',
    scrim: 'rgba(20, 14, 8, 0.45)',
    skeleton: 'rgba(30, 26, 22, 0.07)',
  },
  dark: {
    scheme: 'dark',
    bg: '#12100E',
    surface: '#1B1815',
    card: '#1B1815',
    fill: '#24201C',
    text: '#F5F0EB',
    textMuted: '#9C9288',
    textFaint: '#635B53',
    accent: '#E09F3E',
    accentPressed: '#C88A2E',
    accentSoft: 'rgba(224, 159, 62, 0.14)',
    onAccent: '#12100E',
    hairline: 'rgba(245, 240, 235, 0.08)',
    danger: '#E8735E',
    dangerSoft: 'rgba(232, 115, 94, 0.13)',
    scrim: 'rgba(8, 6, 4, 0.66)',
    skeleton: 'rgba(245, 240, 235, 0.07)',
  },
};

/** The floating tab bar's fill: nearly opaque so scrolling content doesn't muddy the labels. */
export function barFill(c: Palette) {
  return c.scheme === 'dark' ? 'rgba(24, 21, 18, 0.94)' : 'rgba(255, 252, 247, 0.94)';
}

/** Tint behind a score numeral: saffron (or terracotta) at a whisper, with a slightly stronger edge. */
export function scoreTint(c: Palette) {
  return c.scheme === 'dark'
    ? { fill: 'rgba(224, 159, 62, 0.14)', edge: 'rgba(224, 159, 62, 0.28)' }
    : { fill: 'rgba(176, 80, 42, 0.08)', edge: 'rgba(176, 80, 42, 0.22)' };
}

/** The app icon's colors. The launch screen uses them in light and dark mode alike (see app.json). */
export const brand = {
  teal: '#0B5F54',
  onTeal: '#FFFFFF',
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
  /** Food photos in grids: just enough to soften the mosaic. */
  photo: 5,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 18,
  pill: 999,
};

export const fonts = {
  regular: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semibold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
  heavy: 'DMSans_800ExtraBold',
  /** Newsreader, the editorial serif for titles, spot names and scores. */
  serif: 'Newsreader_400Regular',
  serifItalic: 'Newsreader_400Regular_Italic',
  serifMedium: 'Newsreader_500Medium',
  serifSemibold: 'Newsreader_600SemiBold',
};

/** Serif for what you'd read in a magazine (titles, spots, scores); DM Sans for everything you operate. */
export const type = {
  display: { fontFamily: fonts.serifMedium, fontSize: 36, letterSpacing: -0.8, lineHeight: 42 },
  title: { fontFamily: fonts.serifMedium, fontSize: 25, letterSpacing: -0.4, lineHeight: 30 },
  /** A spot's name in a list. */
  place: { fontFamily: fonts.serifMedium, fontSize: 21, letterSpacing: -0.25, lineHeight: 26 },
  /** Big numbers: scores and profile stats. */
  figure: { fontFamily: fonts.serifMedium, letterSpacing: -0.3 },
  name: { fontFamily: fonts.semibold, fontSize: 15, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  meta: { fontFamily: fonts.medium, fontSize: 13 },
  label: { fontFamily: fonts.semibold, fontSize: 13, letterSpacing: 0 },
  /** Tiny tracked capitals over a section or under a figure. Source strings stay lowercase. */
  eyebrow: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1.3, textTransform: 'uppercase' },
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
