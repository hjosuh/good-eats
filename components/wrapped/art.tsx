import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import { decorative } from '@/components/tutorial/motion';
import { storyProps, type StoryInk } from '@/constants/theme';
import type { FoodArt } from '@/lib/foodArt';
import { signedSource } from '@/lib/imageSource';

const FOOD: Record<FoodArt, ImageSource> = {
  burger: require('@/assets/wrapped/burger.webp'),
  coffee: require('@/assets/wrapped/coffee.webp'),
  croissant: require('@/assets/wrapped/croissant.webp'),
  curry: require('@/assets/wrapped/curry.webp'),
  donut: require('@/assets/wrapped/donut.webp'),
  dumplings: require('@/assets/wrapped/dumplings.webp'),
  eggs: require('@/assets/wrapped/eggs.webp'),
  fish: require('@/assets/wrapped/fish.webp'),
  kebab: require('@/assets/wrapped/kebab.webp'),
  korean: require('@/assets/wrapped/korean.webp'),
  pasta: require('@/assets/wrapped/pasta.webp'),
  pho: require('@/assets/wrapped/pho.webp'),
  pizza: require('@/assets/wrapped/pizza.webp'),
  ramen: require('@/assets/wrapped/ramen.webp'),
  salad: require('@/assets/wrapped/salad.webp'),
  sushi: require('@/assets/wrapped/sushi.webp'),
  taco: require('@/assets/wrapped/taco.webp'),
};

const TABLEWARE = {
  plate: require('@/assets/wrapped/plate.webp'),
  cloche: require('@/assets/wrapped/cloche.webp'),
  fork: require('@/assets/wrapped/fork.webp'),
  knife: require('@/assets/wrapped/knife.webp'),
  cookieLeft: require('@/assets/wrapped/cookie-left.webp'),
  cookieRight: require('@/assets/wrapped/cookie-right.webp'),
} satisfies Record<string, ImageSource>;

/** Drawings that bring their own bowl, with the bowl's color for what's left when it's empty. */
const BOWLS: Partial<Record<FoodArt, string>> = { curry: '#E3B26A', korean: '#3B3431', pho: '#F6F3EA', ramen: '#B7322A' };

/** The drawn plate's well, as a share of the whole drawing, and how far its middle sits above the drawing's. */
const WELL = 0.66;
const LIFT = 1 / 60;

export function Tableware({ kind, size, style }: { kind: keyof typeof TABLEWARE; size: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View {...decorative} pointerEvents="none" style={[{ width: size, height: size }, style]}>
      <Image source={TABLEWARE[kind]} style={StyleSheet.absoluteFill} contentFit="contain" />
    </View>
  );
}

/** Something round on the drawn plate: a photo, a face, a drawing. */
export function Plated({ size, fill = WELL, children }: { size: number; fill?: number; children?: ReactNode }) {
  const inner = size * fill;
  return (
    <View style={{ width: size, height: size }}>
      <Tableware kind="plate" size={size} style={StyleSheet.absoluteFill} />
      <View
        style={{
          position: 'absolute',
          left: (size - inner) / 2,
          top: (size - inner) / 2 - size * LIFT,
          width: inner,
          height: inner,
          borderRadius: inner / 2,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {children}
      </View>
    </View>
  );
}

/** Someone's own photo, served on a plate. */
export function PhotoPlate({ url, size }: { url: string; size: number }) {
  return (
    <Plated size={size} fill={0.72}>
      <Image {...decorative} source={signedSource(url)} style={StyleSheet.absoluteFill} contentFit="cover" />
    </Plated>
  );
}

/** Where each bite lands, clockwise from the top right, until nothing is left. */
const BITES: [x: number, y: number, r: number][] = [
  [0.82, 0.2, 0.22],
  [0.86, 0.55, 0.24],
  [0.6, 0.84, 0.26],
  [0.2, 0.78, 0.26],
  [0.16, 0.38, 0.25],
  [0.46, 0.2, 0.25],
];
export const BITES_TO_FINISH = BITES.length + 1;

/** A drawn dish with `bites` taken out of it. Everything but the noodle, rice and curry bowls sits on a plate. */
export function Dish({ art, size, bites = 0 }: { art: FoodArt; size: number; bites?: number }) {
  const bowl = BOWLS[art];
  const inner = bowl ? size * 0.8 : size * WELL;
  const crumb = bowl ?? storyProps.plateWell;
  const eaten = (
    <>
      {BITES.slice(0, bites).map(([x, y, r], i) => (
        <View key={i}>
          {[0, 1, 2, 3, 4].map((tooth) => {
            // Teeth marks run along the side of the bite that faces the middle.
            const toMiddle = Math.atan2(0.5 - y, 0.5 - x) + (tooth - 2) * 0.62;
            const d = inner * r * 0.62;
            return (
              <View
                key={tooth}
                style={[
                  styles.bite,
                  {
                    backgroundColor: crumb,
                    width: d,
                    height: d,
                    borderRadius: d / 2,
                    left: inner * (x + Math.cos(toMiddle) * r * 0.86) - d / 2,
                    top: inner * (y + Math.sin(toMiddle) * r * 0.86) - d / 2,
                  },
                ]}
              />
            );
          })}
          <View
            style={[
              styles.bite,
              {
                backgroundColor: crumb,
                width: inner * r * 2,
                height: inner * r * 2,
                borderRadius: inner * r,
                left: inner * (x - r),
                top: inner * (y - r),
              },
            ]}
          />
        </View>
      ))}
      {bites >= BITES_TO_FINISH ? <View style={[StyleSheet.absoluteFill, { backgroundColor: crumb }]} /> : null}
    </>
  );
  if (!bowl) {
    return (
      <Plated size={size}>
        <Image {...decorative} source={FOOD[art]} style={styles.full} contentFit="contain" />
        <View style={StyleSheet.absoluteFill}>{eaten}</View>
      </Plated>
    );
  }
  const at = (size - inner) / 2;
  return (
    <View style={{ width: size, height: size }}>
      <Image {...decorative} source={FOOD[art]} style={StyleSheet.absoluteFill} contentFit="contain" />
      <View style={{ position: 'absolute', left: at, top: at, width: inner, height: inner, borderRadius: inner / 2, overflow: 'hidden' }}>
        {eaten}
      </View>
    </View>
  );
}

/** Just the food, with no plate under it. */
export function Food({ art, size }: { art: FoodArt; size: number }) {
  return <Image {...decorative} source={FOOD[art]} style={{ width: size, height: size }} contentFit="contain" />;
}

/** A gingham or striped tablecloth, woven from the ink's faint shape color. Fills its parent. */
export function Cloth({ ink, width, height, stripes }: { ink: StoryInk; width: number; height: number; stripes?: boolean }) {
  const cell = 30;
  const count = (length: number) => Math.ceil(length / (cell * 2));
  return (
    <View {...decorative} pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]}>
      {Array.from({ length: count(width) }, (_, i) => (
        <View key={`v${i}`} style={{ position: 'absolute', top: 0, bottom: 0, left: i * cell * 2, width: cell, backgroundColor: ink.shape }} />
      ))}
      {stripes
        ? null
        : Array.from({ length: count(height) }, (_, i) => (
            <View key={`h${i}`} style={{ position: 'absolute', left: 0, right: 0, top: i * cell * 2, height: cell, backgroundColor: ink.shape }} />
          ))}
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
  full: { width: '100%', height: '100%' },
  clip: { overflow: 'hidden' },
  bite: { position: 'absolute' },
});
