import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { decorative } from '@/components/tutorial/motion';
import { fonts, imageFade, storyInks, storyProps, type StoryInk } from '@/constants/theme';
import { signedSource } from '@/lib/imageSource';
import type { StoryPhoto } from '@/lib/wrapped';

/**
 * Someone's own photo, filling whatever shape `style` gives it. Without one it's a plain block of color, with `word`
 * set large on it if there's something to say.
 */
export function Photo({
  photo,
  small,
  ink,
  word,
  style,
  children,
}: {
  photo: StoryPhoto | null | undefined;
  /** Use the small copy, for anything about a third of the screen wide or less. */
  small?: boolean;
  ink: StoryInk;
  word?: string;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  return (
    <View style={[styles.clip, { backgroundColor: photo ? storyInks.photo.bg : ink.shape }, style]}>
      {photo ? (
        <Image
          {...decorative}
          source={signedSource(small ? photo.small : photo.url)}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={imageFade(160)}
        />
      ) : word ? (
        <View {...decorative} style={styles.wordRoom}>
          <Text allowFontScaling={false} numberOfLines={2} adjustsFontSizeToFit style={[styles.word, { color: ink.text }]}>
            {word}
          </Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Fills the slide with a photo: sharp and darkened at the edges for words, or blurred into a color of its own. */
export function Backdrop({ photo, blurred }: { photo: StoryPhoto | null | undefined; blurred?: boolean }) {
  if (!photo) return null;
  return (
    <View {...decorative} pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]}>
      {blurred ? (
        <>
          {/* Grown a little, so the blur's soft edge stays out of sight. */}
          <Image source={signedSource(photo.small)} style={styles.blurred} contentFit="cover" blurRadius={24} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: storyProps.veil }]} />
        </>
      ) : (
        <>
          <Image source={signedSource(photo.url)} style={StyleSheet.absoluteFill} contentFit="cover" />
          <Shade from="top" height="24%" />
          <Shade height="58%" />
        </>
      )}
    </View>
  );
}

/** Darkens one end of a photo so words can sit on it. */
export function Shade({ from = 'bottom', height }: { from?: 'top' | 'bottom'; height: `${number}%` }) {
  // Dark enough by halfway for small words on a white plate.
  const colors = [storyProps.clear, storyProps.shadeMiddle, storyProps.shade] as const;
  return (
    <LinearGradient
      pointerEvents="none"
      colors={from === 'bottom' ? colors : [colors[2], colors[1], colors[0]]}
      locations={from === 'bottom' ? [0, 0.42, 1] : [0, 0.58, 1]}
      style={[styles.shade, { height }, from === 'bottom' ? styles.atBottom : styles.atTop]}
    />
  );
}

/** Where each bite lands, clockwise from the top right, until nothing is left. */
const BITES: [x: number, y: number, r: number][] = [
  [0.94, 0.08, 0.28],
  [1, 0.5, 0.27],
  [0.9, 0.92, 0.3],
  [0.4, 1, 0.3],
  [0.05, 0.74, 0.32],
  [0.12, 0.2, 0.36],
];
export const BITES_TO_FINISH = BITES.length + 1;

/** Bites out of the photo this is laid over, `size` wide, painted in the color behind it. They run past its edges, so none of the edge is left. */
export function Bites({ size, bites, color }: { size: number; bites: number; color: string }) {
  const round = (key: string | number, x: number, y: number, r: number) => (
    <View
      key={key}
      style={{ position: 'absolute', left: size * (x - r), top: size * (y - r), width: size * r * 2, height: size * r * 2, borderRadius: size * r, backgroundColor: color }}
    />
  );
  return (
    <View {...decorative} pointerEvents="none" style={StyleSheet.absoluteFill}>
      {BITES.slice(0, bites).flatMap(([x, y, r], i) => [
        round(i, x, y, r),
        // Teeth marks run along the side of the bite that faces the middle.
        ...[-2, -1, 0, 1, 2].map((tooth) => {
          const toMiddle = Math.atan2(0.5 - y, 0.5 - x) + tooth * 0.5;
          return round(`${i}-${tooth}`, x + Math.cos(toMiddle) * r * 0.86, y + Math.sin(toMiddle) * r * 0.86, r * 0.27);
        }),
      ])}
      {bites >= BITES_TO_FINISH ? <View style={[styles.eaten, { backgroundColor: color }]} /> : null}
    </View>
  );
}

/** The torn zigzag edge of a receipt, along the bottom (or top) of a strip of paper `width` wide. */
export function TornEdge({ width, top }: { width: number; top?: boolean }) {
  const tooth = width / Math.round(width / 12);
  const side = tooth / Math.SQRT2;
  return (
    <View {...decorative} style={{ width, height: tooth / 2, overflow: 'hidden' }}>
      {Array.from({ length: Math.round(width / tooth) }, (_, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            left: i * tooth + (tooth - side) / 2,
            top: top ? tooth / 2 - side / 2 : -side / 2,
            width: side,
            height: side,
            backgroundColor: storyProps.paper,
            transform: [{ rotate: '45deg' }],
          }}
        />
      ))}
    </View>
  );
}

/** Scales a card drawn at one size to the room there is, so its layout is the same on every phone. */
export function Fit({ width, height, room, children }: { width: number; height: number; room: { width: number; height: number }; children: ReactNode }) {
  const scale = Math.min(room.width / width, room.height / height, 1.3);
  return (
    <View style={{ width: width * scale, height: height * scale }}>
      <View
        style={{
          width,
          height,
          position: 'absolute',
          left: (width * scale - width) / 2,
          top: (height * scale - height) / 2,
          transform: [{ scale }],
        }}
      >
        {children}
      </View>
    </View>
  );
}

export const lifted = {
  shadowColor: storyProps.shadow,
  shadowOpacity: 0.28,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 8 },
  elevation: 8,
} as const;

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  wordRoom: { ...StyleSheet.absoluteFill, padding: 12, alignItems: 'center', justifyContent: 'center' },
  word: { fontFamily: fonts.serifMedium, fontSize: 34, lineHeight: 38, letterSpacing: -0.9, textAlign: 'center' },
  blurred: { position: 'absolute', top: -40, bottom: -40, left: -40, right: -40 },
  eaten: { position: 'absolute', top: -2, bottom: -2, left: -2, right: -2 },
  shade: { position: 'absolute', left: 0, right: 0 },
  atTop: { top: 0 },
  atBottom: { bottom: 0 },
});
