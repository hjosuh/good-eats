import type { ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Fit, lifted, Photo, Shade, TornEdge } from '@/components/wrapped/art';
import { fonts, storyInks, storyProps, type } from '@/constants/theme';
import { traitLean } from '@/lib/recap';
import type { YearStory } from '@/lib/wrapped';

/** The looks the closing card comes in. Each person picks the one they want to share. */
export const CARD_DESIGNS = [
  { value: 'receipt', label: 'receipt' },
  { value: 'menu', label: 'menu' },
  { value: 'photo', label: 'photo' },
  { value: 'bento', label: 'bento' },
] as const;
export type CardDesign = (typeof CARD_DESIGNS)[number]['value'];

type CardProps = { story: YearStory; year: string; name: string };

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

/** Said on every card, because a friend seeing it in a story hasn't seen the rest of the wrapped. */
const WHAT_IT_IS = 'my food personality';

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
        {recap.personality ? (
          <>
            <T style={[styles.mono, styles.middle]}>{WHAT_IT_IS}</T>
            <T style={styles.receiptTotal}>{recap.personality.title}</T>
          </>
        ) : null}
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

function Menu({ story, year, name }: CardProps) {
  const { recap, cover } = story;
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
              {recap.topCuisines
                .slice(0, 4)
                .map((cuisine) => cuisine.name)
                .join(' · ')}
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
          {cover ? <Photo photo={cover} ink={storyInks.teal} style={styles.menuPhoto} /> : null}
          <View style={styles.flex}>
            {recap.personality ? <T style={styles.menuWhat}>{WHAT_IT_IS}</T> : null}
            <T style={styles.menuPersonality}>{recap.personality?.title ?? 'bon appétit'}</T>
            {recap.personality ? (
              <T style={styles.menuSmall} lines={2}>
                {recap.personality.line}
              </T>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

/** Your best plate, edge to edge, with the year written over it. */
function PhotoCard({ story, year, name }: CardProps) {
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
    <View style={[styles.poster, lifted]}>
      <Photo photo={cover} ink={storyInks.photo} style={[styles.posterPhoto, !cover && styles.posterPlain]}>
        {cover ? <Shade from="top" height="22%" /> : null}
        {cover ? <Shade height="80%" /> : null}
      </Photo>
      <View style={styles.posterTop}>
        <T style={styles.posterBrand}>good eats.</T>
        <T style={styles.posterName}>{name ? `${name}’s ${year}` : year}</T>
      </View>
      {recap.personality ? <T style={styles.posterWhat}>{WHAT_IT_IS}</T> : null}
      <T style={styles.posterPersonality} lines={2}>
        {recap.personality?.title ?? `${times(recap.plates)} ${recap.plates === 1 ? 'plate' : 'plates'}`}
      </T>
      <T style={styles.posterNumbers}>
        {times(recap.plates)} plates · {times(recap.spots)} spots · {times(recap.newSpots)} new
      </T>
      <View style={styles.posterFacts}>
        {facts
          .filter((fact): fact is [string, string] => !!fact[1])
          .map(([label, value]) => (
            <View key={label} style={styles.posterFact} accessible accessibilityLabel={`${label}, ${value}`}>
              <T style={styles.posterLabel}>{label}</T>
              <T style={styles.posterValue}>{value}</T>
            </View>
          ))}
      </View>
    </View>
  );
}

function Bento({ story, year, name }: CardProps) {
  const { recap, cover, stack } = story;
  const best = highlights(story);
  const [second, third] = stack.filter((photo) => photo.url !== cover?.url).reverse();
  const leans = recap.traits
    .map(traitLean)
    .sort((a, b) => b.percent - a.percent)
    .slice(0, 2);
  return (
    <View style={[styles.box, lifted]}>
      <View style={[styles.boxRow, { height: 196 }]}>
        <Photo photo={cover} ink={storyInks.photo} word={best.cuisine ?? best.meal ?? year} style={[styles.cell, { flex: 1.55 }]} />
        <View style={[styles.cell, styles.pad, { flex: 1, backgroundColor: storyInks.tomato.bg }]}>
          <T style={styles.boxBig}>{times(recap.plates)}</T>
          <T style={styles.boxLabelLight}>{recap.plates === 1 ? 'plate' : 'plates'}</T>
          <View style={styles.flex} />
          <T style={styles.boxFigure}>{times(recap.spots)}</T>
          <T style={styles.boxLabelLight}>{recap.newSpots ? `spots, ${times(recap.newSpots)} new` : 'spots'}</T>
        </View>
      </View>
      <View style={[styles.boxRow, { height: 92 }]}>
        {third ? <Photo photo={third} small ink={storyInks.photo} style={[styles.cell, { width: 92 }]} /> : null}
        <View style={[styles.cell, styles.pad, { flex: 1, backgroundColor: storyInks.butter.bg, justifyContent: 'center' }]}>
          <T style={styles.boxLabel}>{recap.personality ? WHAT_IT_IS : `${name ? `${name}’s` : 'your'} ${year}`}</T>
          <T style={[styles.boxTitle, !!third && styles.boxTitleTight]}>{recap.personality?.title ?? 'just getting started'}</T>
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
          <Photo
            photo={second}
            ink={storyInks.photo}
            word={times(recap.days) + (recap.days === 1 ? ' day' : ' days')}
            style={[styles.cell, styles.flex]}
          />
          <View style={[styles.cell, styles.pad, { backgroundColor: storyInks.teal.bg }]}>
            <T style={styles.boxLabelLight}>{best.foodies.length ? 'ate with' : best.cuisine ? 'craving' : 'days'}</T>
            <T style={styles.boxItemLight}>{best.foodies[0] ?? best.cuisine ?? times(recap.days)}</T>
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

const CARDS: Record<CardDesign, (props: CardProps) => ReactNode> = {
  receipt: Receipt,
  menu: Menu,
  photo: PhotoCard,
  bento: Bento,
};

const { teal, photo } = storyInks;

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  whole: { flexShrink: 0 },
  center: { alignItems: 'center' },
  middle: { textAlign: 'center' },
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
  dashes: { marginVertical: 5, height: 1, borderTopWidth: 1, borderStyle: 'dashed', borderColor: storyProps.paperSoft },
  receiptTotal: {
    fontFamily: fonts.serifSemibold,
    fontSize: 27,
    lineHeight: 33,
    letterSpacing: -0.6,
    textAlign: 'center',
    color: storyInks.tomato.bg,
  },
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
  menuPhoto: { width: 92, height: 92, borderRadius: 6 },
  menuWhat: { fontFamily: fonts.serifItalic, fontSize: 17, lineHeight: 21, color: teal.bg },
  menuPersonality: { fontFamily: fonts.serifMedium, fontSize: 27, lineHeight: 32, letterSpacing: -0.7, color: storyInks.tomato.bg },

  poster: { width: WIDTH, height: HEIGHT, padding: 20, borderRadius: 24, justifyContent: 'flex-end', backgroundColor: photo.bg },
  posterPhoto: { ...StyleSheet.absoluteFill, borderRadius: 24 },
  posterPlain: { backgroundColor: teal.bg },
  posterTop: {
    position: 'absolute',
    top: 18,
    left: 20,
    right: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 12,
  },
  posterBrand: { fontFamily: fonts.heavy, fontSize: 18, letterSpacing: -0.7, color: photo.text },
  posterName: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 14, color: photo.text },
  posterWhat: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: photo.text },
  posterPersonality: { fontFamily: fonts.serifMedium, fontSize: 44, lineHeight: 47, letterSpacing: -1.6, color: photo.text },
  posterNumbers: { marginTop: 6, fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19, color: photo.pop },
  posterFacts: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12, paddingTop: 12, rowGap: 9, borderTopWidth: 1, borderTopColor: photo.shape },
  posterFact: { width: '50%', paddingRight: 8 },
  posterLabel: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: photo.soft },
  posterValue: { fontFamily: fonts.serifMedium, fontSize: 18, lineHeight: 22, letterSpacing: -0.2, color: photo.text },

  box: { width: WIDTH, height: HEIGHT, padding: 10, gap: 7, borderRadius: 24, backgroundColor: storyInks.night.bg },
  boxRow: { flexDirection: 'row', gap: 7 },
  cell: { borderRadius: 14, overflow: 'hidden' },
  pad: { paddingHorizontal: 13, paddingVertical: 11 },
  boxBig: { fontFamily: fonts.serifMedium, fontSize: 48, lineHeight: 50, letterSpacing: -2, color: storyInks.tomato.text },
  boxFigure: { fontFamily: fonts.serifMedium, fontSize: 32, lineHeight: 35, letterSpacing: -1, color: storyInks.tomato.text },
  boxLabel: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 17, color: storyInks.butter.soft },
  boxLabelLight: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 17, color: storyInks.tomato.soft },
  boxTitle: { fontFamily: fonts.serifMedium, fontSize: 32, lineHeight: 37, letterSpacing: -1, color: storyInks.butter.text },
  boxTitleTight: { fontSize: 26, lineHeight: 31, letterSpacing: -0.8 },
  boxItem: { fontFamily: fonts.serifMedium, fontSize: 17, lineHeight: 23, letterSpacing: -0.2, color: storyProps.paperInk },
  boxItemLight: { fontFamily: fonts.serifMedium, fontSize: 20, lineHeight: 25, letterSpacing: -0.3, color: teal.text },
  boxFoot: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 8, paddingVertical: 2 },
  boxBrand: { fontFamily: fonts.heavy, fontSize: 15, letterSpacing: -0.6, color: storyInks.night.text },
  boxYear: { fontFamily: fonts.medium, fontSize: 12, color: storyInks.night.soft },
});
