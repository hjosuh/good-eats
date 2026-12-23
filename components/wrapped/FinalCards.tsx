import type { ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Cloth, Dish, Fit, Food, lifted, PhotoPlate, Tableware, TornEdge } from '@/components/wrapped/art';
import { fonts, storyInks, storyProps, type } from '@/constants/theme';
import type { FoodArt } from '@/lib/foodArt';
import { signedSource } from '@/lib/imageSource';
import { shortDate } from '@/lib/meals';
import { traitLean } from '@/lib/recap';
import type { YearStory } from '@/lib/wrapped';

/** The looks the closing card comes in. Each person picks the one they want to share. */
export const CARD_DESIGNS = [
  { value: 'receipt', label: 'receipt' },
  { value: 'menu', label: 'menu' },
  { value: 'placemat', label: 'place mat' },
  { value: 'bento', label: 'bento' },
] as const;
export type CardDesign = (typeof CARD_DESIGNS)[number]['value'];

type CardProps = { story: YearStory; year: string; name: string; art: FoodArt };

/** Every design is drawn at this size, then scaled to the phone. */
const WIDTH = 340;
const HEIGHT = 580;

export function FinalCard({ design, room, ...rest }: CardProps & { design: CardDesign; room: { width: number; height: number } }) {
  const Card = CARDS[design];
  return (
    <Fit width={WIDTH} height={HEIGHT} room={room}>
      <Card {...rest} />
    </Fit>
  );
}

const times = (n: number) => n.toLocaleString();
const mealName = (meal: string) => (meal === 'late night grubby' ? 'late night' : meal);

/** Card text never scales with the phone's text size: the card is a picture with a fixed layout. */
function T({ children, style, lines = 1 }: { children: ReactNode; style?: StyleProp<TextStyle>; lines?: number }) {
  return (
    <Text allowFontScaling={false} numberOfLines={lines} style={style}>
      {children}
    </Text>
  );
}

/** The name on the left, its number on the right. Whichever side can run long is the one that gets cut short. */
function Row({
  left,
  right,
  long = 'left',
  style,
  leader,
}: {
  left: string;
  right: string;
  long?: 'left' | 'right';
  style: StyleProp<TextStyle>;
  leader?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${left}, ${right}`}>
      <T style={[style, long === 'left' ? styles.shrink : styles.whole]}>{left}</T>
      <View style={[styles.leader, leader]} />
      <T style={[style, long === 'right' ? styles.shrink : styles.whole]}>{right}</T>
    </View>
  );
}

function highlights({ recap }: YearStory) {
  const busiest = recap.months.reduce((best, month) => (month.count > best.count ? month : best), recap.months[0]);
  return {
    busiest: recap.months.length > 1 ? busiest : null,
    meal: recap.topMeal ? mealName(recap.topMeal.meal) : null,
    cuisine: recap.topCuisines[0]?.name ?? null,
    order: recap.topDish?.name.toLowerCase() ?? null,
    foodies: recap.topCompanions.map((foodie) => foodie.name),
  };
}

function Receipt({ story, year, name }: CardProps) {
  const { recap } = story;
  const best = highlights(story);
  return (
    <View style={styles.receiptStrip}>
      <TornEdge width={300} top />
      <View style={[styles.receipt, lifted]}>
        <T style={styles.receiptBrand}>good eats.</T>
        <T style={[styles.mono, styles.middle]}>year in food · {year}</T>
        {name ? <T style={[styles.mono, styles.middle]}>guest: {name}</T> : null}
        <Dashes />
        <Row left="plates" right={times(recap.plates)} style={styles.mono} />
        <Row left="days" right={times(recap.days)} style={styles.mono} />
        <Row left="spots" right={times(recap.spots)} style={styles.mono} />
        <Row left="new spots" right={times(recap.newSpots)} style={styles.mono} />
        <Row left="late nights" right={times(recap.lateNights)} style={styles.mono} />
        {recap.topSpots.length ? (
          <>
            <Dashes />
            {recap.topSpots.slice(0, 5).map((spot) => (
              <Row key={spot.key} left={spot.name.toLowerCase()} right={`x${spot.count}`} style={styles.mono} />
            ))}
          </>
        ) : null}
        <Dashes />
        {best.busiest ? <Row left="hungriest month" right={best.busiest.name} style={styles.mono} /> : null}
        {best.meal ? <Row left="meal" right={best.meal} style={styles.mono} /> : null}
        {best.cuisine ? <Row left="craving" right={best.cuisine} long="right" style={styles.mono} /> : null}
        {best.order ? <Row left="usual" right={best.order} long="right" style={styles.mono} /> : null}
        {best.foodies.length ? <Row left="split with" right={best.foodies.slice(0, 2).join(', ')} long="right" style={styles.mono} /> : null}
        <Dashes />
        {recap.personality ? <T style={styles.receiptTotal}>{recap.personality.title}</T> : null}
        <Barcode seed={`${year}${recap.plates}${recap.days}${recap.spots}`} />
        <T style={[styles.mono, styles.middle]}>thank you, come hungry</T>
      </View>
      <TornEdge width={300} />
    </View>
  );
}

function Dashes() {
  return <View style={styles.dashes} />;
}

/** Bars drawn from the year's own numbers, so everyone's is their own. */
function Barcode({ seed }: { seed: string }) {
  return (
    <View style={styles.barcode} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: 38 }, (_, i) => (
        <View key={i} style={{ width: ((Number(seed[i % seed.length]) * (i + 3)) % 3) + 1, backgroundColor: storyProps.paperInk }} />
      ))}
    </View>
  );
}

function Menu({ story, year, name, art }: CardProps) {
  const { recap } = story;
  const best = highlights(story);
  const facts: [string, string][] = [
    ['plates', times(recap.plates)],
    ['spots', times(recap.spots)],
    ['new', times(recap.newSpots)],
    ['late nights', times(recap.lateNights)],
  ];
  return (
    <View style={[styles.menu, lifted]}>
      <View style={styles.menuFrame}>
        <T style={styles.menuEyebrow}>good eats · {year}</T>
        <T style={styles.menuTitle}>{name ? `chez ${name}` : 'the menu'}</T>
        <View style={styles.menuFacts}>
          {facts.map(([label, value]) => (
            <View key={label} style={styles.center} accessible accessibilityLabel={`${value} ${label}`}>
              <T style={styles.menuFigure}>{value}</T>
              <T style={styles.menuSmall}>{label}</T>
            </View>
          ))}
        </View>
        {recap.topSpots.length ? (
          <View style={styles.menuSection}>
            <T style={styles.menuHeading}>the favorites</T>
            {recap.topSpots.slice(0, 5).map((spot) => (
              <Row key={spot.key} left={spot.name.toLowerCase()} right={times(spot.count)} style={styles.menuItem} leader={styles.menuDots} />
            ))}
          </View>
        ) : null}
        {recap.topCuisines.length ? (
          <View style={styles.menuSection}>
            <T style={styles.menuHeading}>the cravings</T>
            <T style={styles.menuLine} lines={2}>
              {recap.topCuisines.slice(0, 4).map((cuisine) => cuisine.name).join(' · ')}
            </T>
          </View>
        ) : null}
        {best.foodies.length ? (
          <View style={styles.menuSection}>
            <T style={styles.menuHeading}>served with</T>
            <T style={styles.menuLine}>{best.foodies.slice(0, 4).join(' · ')}</T>
          </View>
        ) : null}
        <View style={styles.menuFoot}>
          <Food art={art} size={78} />
          <View style={styles.flex}>
            <T style={styles.menuSmall}>{best.order ? `the usual: ${best.order}` : best.meal ? `best at ${best.meal}` : `${recap.days} days`}</T>
            <T style={styles.menuPersonality}>{recap.personality?.title ?? 'bon appétit'}</T>
          </View>
        </View>
      </View>
    </View>
  );
}

function PlaceMat({ story, year, name, art }: CardProps) {
  const { recap, cover } = story;
  const best = highlights(story);
  const facts: [string, string | null][] = [
    ['spot of the year', recap.topSpots[0]?.name.toLowerCase() ?? null],
    ['craving', best.cuisine],
    ['the usual', best.order],
    ['hungriest in', best.busiest?.name ?? null],
    ['ate best with', best.foodies.slice(0, 2).join(' & ') || null],
    ['meal', best.meal],
  ];
  return (
    <View style={[styles.mat, lifted]}>
      <Cloth ink={storyInks.teal} width={WIDTH} height={HEIGHT} />
      <View style={styles.matStitch} />
      <T style={styles.matTitle}>{name ? `${name}’s ${year}` : year}</T>
      <View style={styles.matSetting}>
        <Tableware kind="fork" size={200} style={{ position: 'absolute', left: -62 }} />
        <Tableware kind="knife" size={200} style={{ position: 'absolute', right: -62 }} />
        {cover ? <PhotoPlate url={cover} size={234} /> : <Dish art={art} size={234} />}
      </View>
      <View style={styles.matNapkin}>
        <T style={styles.matPersonality}>{recap.personality?.title ?? `${times(recap.plates)} plates`}</T>
        <T style={styles.matNumbers}>
          {times(recap.plates)} plates · {times(recap.spots)} spots · {times(recap.newSpots)} new
        </T>
        <View style={styles.matFacts}>
          {facts
            .filter((fact): fact is [string, string] => !!fact[1])
            .slice(0, 6)
            .map(([label, value]) => (
              <View key={label} style={styles.matFact} accessible accessibilityLabel={`${label}, ${value}`}>
                <T style={styles.matLabel}>{label}</T>
                <T style={styles.matValue}>{value}</T>
              </View>
            ))}
        </View>
      </View>
      <T style={styles.matBrand}>good eats.</T>
    </View>
  );
}

function Bento({ story, year, name, art }: CardProps) {
  const { recap, cover, stack } = story;
  const best = highlights(story);
  const second = stack.find((photo) => photo.url !== cover);
  const leans = recap.traits.map(traitLean).sort((a, b) => b.percent - a.percent).slice(0, 2);
  return (
    <View style={[styles.box, lifted]}>
      <View style={[styles.boxRow, { height: 196 }]}>
        <View style={[styles.cell, { flex: 1.55 }]}>
          {cover ? (
            <Image source={signedSource(cover)} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <View style={[styles.fillCenter, { backgroundColor: storyInks.butter.bg }]}>
              <Food art={art} size={150} />
            </View>
          )}
        </View>
        <View style={[styles.cell, styles.pad, { flex: 1, backgroundColor: storyInks.tomato.bg }]}>
          <T style={styles.boxBig}>{times(recap.plates)}</T>
          <T style={styles.boxLabelLight}>{recap.plates === 1 ? 'plate' : 'plates'}</T>
          <View style={styles.flex} />
          <T style={styles.boxFigure}>{times(recap.spots)}</T>
          <T style={styles.boxLabelLight}>{recap.newSpots ? `spots, ${times(recap.newSpots)} new` : 'spots'}</T>
        </View>
      </View>
      <View style={[styles.boxRow, { height: 92 }]}>
        <View style={[styles.cell, styles.pad, { flex: 1, backgroundColor: storyInks.butter.bg, justifyContent: 'center' }]}>
          <T style={styles.boxLabel}>{name ? `${name} is` : `your ${year}`}</T>
          <T style={styles.boxTitle}>{recap.personality?.title ?? 'good eats'}</T>
          {leans.length ? <T style={styles.boxLabel}>{leans.map((lean) => `${lean.percent}% ${lean.side}`).join(' · ')}</T> : null}
        </View>
      </View>
      <View style={[styles.boxRow, styles.flex]}>
        <View style={[styles.cell, styles.pad, { flex: 1.55, backgroundColor: storyProps.paper }]}>
          <T style={styles.boxLabel}>{recap.topSpots.length ? 'top spots' : 'favorites'}</T>
          {recap.topSpots.length ? (
            recap.topSpots.slice(0, 5).map((spot, i) => (
              <T key={spot.key} style={styles.boxItem}>
                {i + 1} {spot.name.toLowerCase()}
              </T>
            ))
          ) : (
            <T style={styles.boxItem}>{best.meal ?? 'every meal'}</T>
          )}
          <View style={styles.flex} />
          {best.order || best.cuisine ? (
            <>
              <T style={styles.boxLabel}>{best.order ? 'the usual' : 'craving'}</T>
              <T style={styles.boxItem}>{best.order ?? best.cuisine}</T>
            </>
          ) : null}
        </View>
        <View style={{ flex: 1, gap: 7 }}>
          <View style={[styles.cell, styles.flex, { backgroundColor: storyInks.cream.bg }]}>
            {second ? (
              <Image source={signedSource(second.url)} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <View style={styles.fillCenter}>
                <Food art={art} size={76} />
              </View>
            )}
          </View>
          <View style={[styles.cell, styles.pad, { backgroundColor: storyInks.teal.bg }]}>
            <T style={styles.boxLabelLight}>{best.foodies.length ? 'ate with' : best.cuisine ? 'craving' : 'days'}</T>
            <T style={styles.boxItemLight}>{best.foodies[0] ?? best.cuisine ?? shortDays(story)}</T>
          </View>
        </View>
      </View>
      <View style={styles.boxFoot}>
        <T style={styles.boxBrand}>good eats.</T>
        <T style={styles.boxYear}>{best.busiest ? `hungriest in ${best.busiest.name} ${year}` : year}</T>
      </View>
    </View>
  );
}

const shortDays = ({ recap, stack }: YearStory) => (stack[0] ? `since ${shortDate(stack[0].day)}` : times(recap.days));

const CARDS: Record<CardDesign, (props: CardProps) => ReactNode> = {
  receipt: Receipt,
  menu: Menu,
  placemat: PlaceMat,
  bento: Bento,
};

const teal = storyInks.teal;

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  whole: { flexShrink: 0 },
  center: { alignItems: 'center' },
  middle: { textAlign: 'center' },
  fillCenter: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  leader: { flex: 1, minWidth: 8 },

  receiptStrip: { height: HEIGHT, alignItems: 'center', justifyContent: 'center' },
  receipt: { width: 300, paddingHorizontal: 22, paddingVertical: 12, backgroundColor: storyProps.paper, gap: 2 },
  receiptBrand: { fontFamily: fonts.heavy, fontSize: 27, lineHeight: 34, letterSpacing: -1.1, textAlign: 'center', color: storyProps.paperInk },
  mono: {
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    fontSize: 12.5,
    lineHeight: 18,
    color: storyProps.paperInk,
  },
  dashes: { marginVertical: 7, height: 1, borderTopWidth: 1, borderStyle: 'dashed', borderColor: storyProps.paperSoft },
  receiptTotal: { fontFamily: fonts.serifSemibold, fontSize: 27, lineHeight: 33, letterSpacing: -0.6, textAlign: 'center', color: storyInks.tomato.bg },
  barcode: { flexDirection: 'row', justifyContent: 'center', gap: 2.5, height: 30, marginVertical: 5 },

  menu: { width: WIDTH, height: HEIGHT, padding: 10, borderRadius: 6, backgroundColor: storyProps.paper },
  menuFrame: { flex: 1, padding: 16, paddingBottom: 10, borderWidth: 3, borderStyle: 'solid', borderColor: teal.bg, justifyContent: 'space-between' },
  menuEyebrow: { ...type.eyebrow, textAlign: 'center', color: teal.bg },
  menuTitle: { fontFamily: fonts.serifItalic, fontSize: 38, lineHeight: 45, letterSpacing: -0.8, textAlign: 'center', color: storyProps.paperInk },
  menuFacts: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: storyProps.paperRule,
  },
  menuFigure: { fontFamily: fonts.serifMedium, fontSize: 25, lineHeight: 29, color: storyProps.paperInk },
  menuSmall: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: storyProps.paperSoft },
  menuSection: { gap: 1 },
  menuHeading: { fontFamily: fonts.serifItalic, fontSize: 19, lineHeight: 25, textAlign: 'center', color: teal.bg },
  menuItem: { fontFamily: fonts.serifMedium, fontSize: 16.5, lineHeight: 22, color: storyProps.paperInk },
  menuDots: { borderBottomWidth: 1.5, borderStyle: 'dotted', borderColor: storyProps.paperSoft },
  menuLine: { fontFamily: fonts.serifMedium, fontSize: 16.5, lineHeight: 22, textAlign: 'center', color: storyProps.paperInk },
  menuFoot: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  menuPersonality: { fontFamily: fonts.serifMedium, fontSize: 27, lineHeight: 32, letterSpacing: -0.7, color: storyInks.tomato.bg },

  mat: { width: WIDTH, height: HEIGHT, borderRadius: 14, overflow: 'hidden', backgroundColor: teal.bg, alignItems: 'center', paddingTop: 20 },
  matStitch: { position: 'absolute', top: 8, left: 8, right: 8, bottom: 8, borderRadius: 9, borderWidth: 1.5, borderStyle: 'dashed', borderColor: teal.soft },
  matTitle: { fontFamily: fonts.serifMedium, fontSize: 36, lineHeight: 42, letterSpacing: -1, paddingHorizontal: 20, color: teal.text },
  matSetting: { width: WIDTH, height: 246, alignItems: 'center', justifyContent: 'center' },
  matNapkin: { width: WIDTH - 40, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 4, backgroundColor: storyProps.paper },
  matPersonality: { fontFamily: fonts.serifMedium, fontSize: 31, lineHeight: 36, letterSpacing: -0.9, textAlign: 'center', color: storyInks.tomato.bg },
  matNumbers: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, textAlign: 'center', color: storyProps.paperInk },
  matFacts: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 9, paddingTop: 9, rowGap: 8, borderTopWidth: 1, borderTopColor: storyProps.paperRule },
  matFact: { width: '50%', paddingRight: 8 },
  matLabel: { fontFamily: fonts.medium, fontSize: 11.5, lineHeight: 15, color: storyProps.paperSoft },
  matValue: { fontFamily: fonts.serifMedium, fontSize: 17, lineHeight: 21, color: storyProps.paperInk },
  matBrand: { position: 'absolute', bottom: 17, fontFamily: fonts.heavy, fontSize: 16, letterSpacing: -0.6, color: teal.text },

  box: { width: WIDTH, height: HEIGHT, padding: 10, gap: 7, borderRadius: 24, backgroundColor: storyInks.night.bg },
  boxRow: { flexDirection: 'row', gap: 7 },
  cell: { borderRadius: 14, overflow: 'hidden' },
  pad: { paddingHorizontal: 13, paddingVertical: 11 },
  boxBig: { fontFamily: fonts.serifMedium, fontSize: 48, lineHeight: 50, letterSpacing: -2, color: storyInks.tomato.text },
  boxFigure: { fontFamily: fonts.serifMedium, fontSize: 32, lineHeight: 35, letterSpacing: -1, color: storyInks.tomato.text },
  boxLabel: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 17, color: storyInks.butter.soft },
  boxLabelLight: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 17, color: storyInks.tomato.soft },
  boxTitle: { fontFamily: fonts.serifMedium, fontSize: 32, lineHeight: 37, letterSpacing: -1, color: storyInks.butter.text },
  boxItem: { fontFamily: fonts.serifMedium, fontSize: 17, lineHeight: 23, letterSpacing: -0.2, color: storyProps.paperInk },
  boxItemLight: { fontFamily: fonts.serifMedium, fontSize: 20, lineHeight: 25, letterSpacing: -0.3, color: teal.text },
  boxFoot: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 8, paddingVertical: 2 },
  boxBrand: { fontFamily: fonts.heavy, fontSize: 15, letterSpacing: -0.6, color: storyInks.night.text },
  boxYear: { fontFamily: fonts.medium, fontSize: 12, color: storyInks.night.soft },
});
