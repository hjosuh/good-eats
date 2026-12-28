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

/** The floating tab bar's fill: nearly opaque so scrolling content doesn't muddy the labels. */
export function barFill(c: Palette) {
  return c.scheme === 'dark' ? 'rgba(18, 22, 23, 0.94)' : 'rgba(255, 255, 255, 0.94)';
}

/** A small see-through button sitting on a photo: strong enough to read on a white plate or a dark one. */
export function photoControl(c: Palette) {
  return c.scheme === 'dark'
    ? { fill: 'rgba(0, 0, 0, 0.55)', edge: 'rgba(243, 245, 244, 0.14)', icon: 'rgba(226, 230, 228, 0.85)' }
    : { fill: 'rgba(255, 255, 255, 0.66)', edge: 'rgba(13, 20, 18, 0.08)', icon: 'rgba(13, 20, 18, 0.66)' };
}

/**
 * A pane of glass over colored light: what fills it, the light along its edges, words that stay readable over any of
 * the colors, and gold for something finished. A button needs its own edge, because it can sit where there's no light.
 */
export function glassPane(c: Palette) {
  return c.scheme === 'dark'
    ? {
        fill: ['rgba(255, 255, 255, 0.17)', 'rgba(255, 255, 255, 0.05)', 'rgba(255, 255, 255, 0.09)'] as const,
        edge: 'rgba(255, 255, 255, 0.22)',
        shine: 'rgba(255, 255, 255, 0.28)',
        well: 'rgba(255, 255, 255, 0.08)',
        rule: 'rgba(255, 255, 255, 0.2)',
        soft: 'rgba(243, 245, 244, 0.72)',
        ink: '#F3F5F4',
        button: 'rgba(255, 255, 255, 0.22)',
        gold: '#E9C987',
        rim: 'inset 0px 1px 0px rgba(255, 255, 255, 0.35)',
        shadow: '0px 18px 40px rgba(0, 0, 0, 0.45)',
      }
    : {
        fill: ['rgba(255, 255, 255, 0.78)', 'rgba(255, 255, 255, 0.42)', 'rgba(255, 255, 255, 0.6)'] as const,
        edge: 'rgba(255, 255, 255, 0.95)',
        shine: 'rgba(255, 255, 255, 0.85)',
        well: 'rgba(255, 255, 255, 0.5)',
        rule: 'rgba(13, 20, 18, 0.16)',
        soft: 'rgba(13, 20, 18, 0.7)',
        ink: '#0B5F54',
        button: 'rgba(13, 20, 18, 0.14)',
        gold: '#7A5410',
        rim: 'inset 0px 1px 0px rgba(255, 255, 255, 1)',
        shadow: '0px 16px 36px rgba(13, 60, 52, 0.18)',
      };
}

/** The invite picture's inks. Fixed, like the story inks, because it goes to someone else's phone. */
export const passInks = {
  bg: '#070B0A',
  text: '#F8F4EA',
  soft: 'rgba(248, 244, 234, 0.74)',
  gold: '#E9C987',
  goldEdge: 'rgba(233, 201, 135, 0.55)',
  glass: ['rgba(255, 255, 255, 0.16)', 'rgba(255, 255, 255, 0.04)', 'rgba(255, 255, 255, 0.08)'] as const,
};

/** Tint behind a score numeral: the accent at a whisper, with a slightly stronger edge. */
export function scoreTint(c: Palette) {
  return c.scheme === 'dark'
    ? { fill: 'rgba(58, 168, 148, 0.15)', edge: 'rgba(58, 168, 148, 0.3)' }
    : { fill: 'rgba(11, 95, 84, 0.07)', edge: 'rgba(11, 95, 84, 0.22)' };
}

/** The app icon's colors. The launch screen uses them in light and dark mode alike (see app.json). */
export const brand = {
  teal: '#0B5F54',
  onTeal: '#FFFFFF',
  /** Quieter words, panels and rules on teal (the shareable wrapped card). */
  onTealSoft: 'rgba(255, 255, 255, 0.72)',
  onTealPanel: 'rgba(255, 255, 255, 0.14)',
  onTealRule: 'rgba(255, 255, 255, 0.2)',
  /** The wordmark's dot on teal: the dark palette's lighter teal. */
  tealDot: palettes.dark.accent,
};

/**
 * The yearly wrapped story's inks. Like the brand colors they're the same in light and dark mode, so a shared slide
 * always looks the same. `pop` is for the one thing a slide wants you to see.
 */
export const storyInks = {
  teal: { bg: brand.teal, text: brand.onTeal, soft: 'rgba(255, 255, 255, 0.76)', shape: 'rgba(255, 255, 255, 0.07)', pop: '#F0C25A', dark: true },
  night: { bg: '#0D1412', text: '#F3F5F4', soft: 'rgba(243, 245, 244, 0.68)', shape: 'rgba(243, 245, 244, 0.06)', pop: brand.tealDot, dark: true },
  tomato: { bg: '#C8432B', text: '#FFFFFF', soft: 'rgba(255, 255, 255, 0.88)', shape: 'rgba(255, 255, 255, 0.09)', pop: '#FFE3A3', dark: true },
  cream: { bg: '#F3ECDF', text: '#0D1412', soft: 'rgba(13, 20, 18, 0.66)', shape: 'rgba(13, 20, 18, 0.05)', pop: brand.teal, dark: false },
  /** Words on top of a photo. The background only shows when there isn't one. */
  photo: { bg: '#0D1412', text: '#FFFFFF', soft: 'rgba(255, 255, 255, 0.86)', shape: 'rgba(255, 255, 255, 0.16)', pop: '#F0C25A', dark: true },
  butter: { bg: '#F0C25A', text: '#1E1605', soft: 'rgba(30, 22, 5, 0.74)', shape: 'rgba(30, 22, 5, 0.06)', pop: '#8E2A17', dark: false },
} as const;

/** Paper for the wrapped cards, and what darkens a photo so words can sit on it. Fixed in light and dark mode, like the inks. */
export const storyProps = {
  paper: '#FFFBF1',
  paperInk: '#1E1A14',
  paperSoft: 'rgba(30, 26, 20, 0.62)',
  paperRule: 'rgba(30, 26, 20, 0.22)',
  shadow: '#1B0E05',
  /** Over a blurred photo. */
  veil: 'rgba(13, 20, 18, 0.56)',
  /** The fade over a sharp one. */
  clear: 'rgba(13, 20, 18, 0)',
  shadeMiddle: 'rgba(13, 20, 18, 0.52)',
  shade: 'rgba(13, 20, 18, 0.88)',
};

export type StoryInk = (typeof storyInks)[keyof typeof storyInks];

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
  display: { fontFamily: fonts.serifMedium, fontSize: 31, letterSpacing: -0.6, lineHeight: 36 },
  title: { fontFamily: fonts.serifMedium, fontSize: 23, letterSpacing: -0.35, lineHeight: 28 },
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
