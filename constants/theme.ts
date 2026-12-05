export type ColorScheme = 'light' | 'dark';

export type Palette = {
  scheme: ColorScheme;
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  textFaint: string;
  accent: string;
  accentPressed: string;
  accentSoft: string;
  onAccent: string;
  border: string;
  danger: string;
  dangerSoft: string;
  overlay: string;
  shadow: string;
};

export const palettes: Record<ColorScheme, Palette> = {
  light: {
    scheme: 'light',
    bg: '#FAFAF7',
    surface: '#FFFFFF',
    surfaceAlt: '#F1F1EC',
    text: '#111312',
    textMuted: '#6B706D',
    textFaint: '#9AA09D',
    accent: '#0F7B6C',
    accentPressed: '#0B6457',
    accentSoft: '#E3F2EF',
    onAccent: '#FFFFFF',
    border: 'rgba(17, 19, 18, 0.08)',
    danger: '#D64545',
    dangerSoft: '#FBE9E9',
    overlay: 'rgba(10, 12, 11, 0.45)',
    shadow: '#0B1A17',
  },
  dark: {
    scheme: 'dark',
    bg: '#0E1110',
    surface: '#171B1A',
    surfaceAlt: '#1F2423',
    text: '#F2F4F3',
    textMuted: '#9AA3A0',
    textFaint: '#6A726F',
    accent: '#2BB39E',
    accentPressed: '#239684',
    accentSoft: 'rgba(43, 179, 158, 0.16)',
    onAccent: '#08110F',
    border: 'rgba(242, 244, 243, 0.08)',
    danger: '#F06A6A',
    dangerSoft: 'rgba(240, 106, 106, 0.14)',
    overlay: 'rgba(0, 0, 0, 0.6)',
    shadow: '#000000',
  },
};

export const spacing = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const radii = {
  sm: 12,
  md: 16,
  lg: 22,
  xl: 28,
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
  hero: { fontFamily: fonts.heavy, fontSize: 34, letterSpacing: -1, lineHeight: 38 },
  title: { fontFamily: fonts.heavy, fontSize: 28, letterSpacing: -0.8, lineHeight: 32 },
  heading: { fontFamily: fonts.bold, fontSize: 18, letterSpacing: -0.3 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  label: { fontFamily: fonts.semibold, fontSize: 13 },
  caption: { fontFamily: fonts.medium, fontSize: 12 },
} as const;
