import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plate } from '@/components/wrapped/Plate';
import { useContentWidth } from '@/components/ui/Screen';
import { fonts, gutter, imageFade, maxContentWidth, radii, space, storyInks, type, type StoryInk } from '@/constants/theme';
import { signedSource } from '@/lib/imageSource';
import { shortDate } from '@/lib/meals';
import type { Ranked, StorySlide } from '@/lib/recap';
import type { YearStory } from '@/lib/wrapped';

/** Room the story's own controls need above and below a slide. */
const CHROME_TOP = 28;
export const CHROME_BOTTOM = 76;
/** By now every slide's entrance has finished (the photo wall's is the longest), so a picture of it is complete. */
export const SLIDE_SETTLED_MS = 1800;

export const SLIDE_INK: Record<StorySlide, StoryInk> = {
  cover: storyInks.teal,
  plates: storyInks.tomato,
  months: storyInks.cream,
  meal: storyInks.night,
  spots: storyInks.butter,
  taste: storyInks.teal,
  people: storyInks.cream,
  music: storyInks.tomato,
  loved: storyInks.night,
  photos: storyInks.night,
  personality: storyInks.butter,
  card: storyInks.teal,
};

type SlideProps = { story: YearStory; year: string; soFar: boolean; name: string };

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
/** Each part of a slide lands a beat after the one before it. Reanimated skips this when motion is reduced. */
const rise = (step: number) => FadeInDown.delay(140 + step * 130).duration(480);

/** One full-screen page of the yearly wrapped. Everything in it is part of the picture when the slide is shared. */
export function StorySlideView({ slide, ...props }: SlideProps & { slide: StorySlide }) {
  const ink = SLIDE_INK[slide];
  const styles = useInkStyles(ink);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const Body = BODIES[slide];
  const plate = Math.max(width, 380) * 1.25;
  const at = PLATE_AT[slide];
  return (
    <View style={styles.root}>
      {at ? <Plate size={plate} ink={ink} x={width * at[0] - plate / 2} y={height * at[1] - plate / 2} /> : null}
      <View
        style={[styles.page, { paddingTop: insets.top + CHROME_TOP, paddingBottom: Math.max(insets.bottom, 12) + CHROME_BOTTOM }]}
      >
        <Text style={styles.brand}>
          good eats<Text style={styles.pop}>.</Text> <Text style={styles.brandYear}>{props.year} wrapped</Text>
        </Text>
        <Body {...props} />
      </View>
    </View>
  );
}

/** Where the plate sits behind each slide, as a share of the screen. Photo slides go without. */
const PLATE_AT: Partial<Record<StorySlide, [number, number]>> = {
  cover: [0.78, 0.3],
  plates: [0.5, 0.52],
  months: [1, 0.08],
  meal: [0.9, 0.86],
  spots: [0.05, 0.98],
  taste: [1, 0.2],
  people: [0.1, 0.1],
  music: [0.95, 0.9],
  personality: [0.5, 0.48],
};

function Cover({ year, soFar, name }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.cover);
  return (
    <View style={styles.bottom}>
      <Animated.Text entering={rise(0)} style={styles.lead}>
        {name ? `${name}, ` : ''}
        {soFar ? 'here’s your year so far' : 'that was your year'}
      </Animated.Text>
      <Animated.Text entering={rise(1)} style={styles.giant} numberOfLines={1} adjustsFontSizeToFit>
        {year}
      </Animated.Text>
      <Animated.Text entering={rise(2)} style={styles.headline}>
        in good eats<Text style={styles.pop}>.</Text>
      </Animated.Text>
    </View>
  );
}

function Plates({ story: { recap } }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.plates);
  const shown = useCountUp(recap.plates);
  return (
    <View style={styles.center}>
      <Animated.Text entering={rise(0)} style={styles.lead}>
        you shared
      </Animated.Text>
      <Text style={styles.giant} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`${recap.plates}`}>
        {shown.toLocaleString()}
      </Text>
      <Animated.Text entering={rise(1)} style={styles.headline}>
        {recap.plates === 1 ? 'plate' : 'plates'}
      </Animated.Text>
      <Animated.Text entering={rise(4)} style={[styles.note, styles.centered]}>
        across {plural(recap.days, 'day')}
        {recap.spots ? ` and ${plural(recap.spots, 'spot')}` : ''}
      </Animated.Text>
    </View>
  );
}

function Months({ story: { recap } }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.months);
  const most = Math.max(...recap.months.map((month) => month.count));
  const top = recap.months.find((month) => month.count === most);
  return (
    <View style={styles.fill}>
      <Animated.Text entering={rise(0)} style={styles.headline}>
        <Text style={styles.pop}>{top?.name}</Text> was your hungriest month
      </Animated.Text>
      <View style={styles.bars}>
        {recap.months.map((month, i) => (
          <Animated.View
            key={month.name}
            entering={FadeIn.delay(300 + i * 70).duration(350)}
            style={styles.barRow}
            accessible
            accessibilityLabel={`${month.name}, ${plural(month.count, 'plate')}`}
          >
            <Text style={styles.barLabel}>{month.name.slice(0, 3)}</Text>
            <View style={styles.barTrack}>
              <View style={[styles.bar, month === top && styles.barTop, { width: `${Math.max(3, (month.count / most) * 100)}%` }]} />
            </View>
            <Text style={styles.barCount}>{month.count}</Text>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function Meal({ story: { recap } }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.meal);
  const meal = recap.topMeal;
  if (!meal) return null;
  return (
    <View style={styles.bottom}>
      <Animated.Text entering={rise(0)} style={styles.lead}>
        your meal of the year
      </Animated.Text>
      <BigWords ink={SLIDE_INK.meal} step={1} pop text={meal.meal} />
      <Animated.Text entering={rise(3)} style={styles.note}>
        {Math.round((meal.count / recap.plates) * 100)}% of your plates
        {recap.topWeekday ? `, and you eat biggest on ${recap.topWeekday.day}` : ''}.
      </Animated.Text>
      {recap.lateNights ? (
        <Animated.Text entering={rise(5)} style={styles.note}>
          plus {plural(recap.lateNights, 'late night')}. no judgment.
        </Animated.Text>
      ) : null}
    </View>
  );
}

function Spots({ story: { recap } }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.spots);
  return (
    <View style={styles.fill}>
      <Animated.Text entering={rise(0)} style={styles.headline}>
        {recap.topSpots.length === 1 ? 'your spot' : 'your top spots'}
      </Animated.Text>
      <Ranking ink={SLIDE_INK.spots} items={recap.topSpots} unit="plate" />
      {recap.newSpots ? (
        <Animated.Text entering={rise(7)} style={styles.note}>
          {recap.newSpots === recap.spots && recap.spots > 1
            ? `all ${recap.spots} of your spots were new to you.`
            : `${plural(recap.newSpots, 'spot')} ${recap.newSpots === 1 ? 'was' : 'were'} new to you.`}
        </Animated.Text>
      ) : null}
    </View>
  );
}

function Taste({ story: { recap } }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.taste);
  const [top, ...rest] = recap.topCuisines;
  const dish = recap.topDish;
  return (
    <View style={styles.bottom}>
      <Animated.Text entering={rise(0)} style={styles.lead}>
        {top ? 'you kept craving' : 'your go-to order'}
      </Animated.Text>
      <BigWords ink={SLIDE_INK.taste} step={1} pop text={(top ?? dish)?.name.toLowerCase() ?? ''} />
      {rest.length ? (
        <Animated.Text entering={rise(3)} style={styles.note}>
          then {rest.map((cuisine) => cuisine.name).join(', ')}.
        </Animated.Text>
      ) : null}
      {dish ? (
        <Animated.Text entering={rise(5)} style={styles.note}>
          {top ? `your go-to order: ${dish.name.toLowerCase()}, ${dish.count} times.` : `you had it ${dish.count} times.`}
        </Animated.Text>
      ) : null}
    </View>
  );
}

function People({ story: { recap } }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.people);
  return (
    <View style={styles.fill}>
      <Animated.Text entering={rise(0)} style={styles.headline}>
        {recap.topCompanions.length === 1 ? 'your foodie of the year' : 'you ate best with'}
      </Animated.Text>
      <Ranking ink={SLIDE_INK.people} items={recap.topCompanions} unit="meal" />
    </View>
  );
}

function Music({ story: { recap } }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.music);
  const song = recap.topSong;
  if (!song) return null;
  return (
    <View style={styles.bottom}>
      <Animated.Text entering={rise(0)} style={styles.lead}>
        your year tasted like
      </Animated.Text>
      <BigWords ink={SLIDE_INK.music} step={1} text={song.title.toLowerCase()} />
      {song.artist ? (
        <Animated.Text entering={rise(2)} style={[styles.subhead, styles.pop]} numberOfLines={2}>
          {song.artist.toLowerCase()}
        </Animated.Text>
      ) : null}
      <Animated.Text entering={rise(4)} style={styles.note}>
        {plural(recap.songs, 'plate')} came with a song
        {recap.topArtist && recap.topArtist.count > 1 ? `. ${recap.topArtist.name.toLowerCase()} played most` : ''}.
      </Animated.Text>
    </View>
  );
}

function Loved({ story: { loved } }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.loved);
  if (!loved) return null;
  return (
    <View style={styles.fill}>
      <Animated.Text entering={rise(0)} style={styles.headline}>
        your most loved plate
      </Animated.Text>
      <Animated.View entering={rise(1)} style={styles.photo}>
        <Image source={signedSource(loved.photo)} style={styles.cover} contentFit="cover" transition={imageFade(180)} />
        <LinearGradient colors={['transparent', 'rgba(0, 0, 0, 0.7)']} style={styles.photoShade}>
          <Text style={styles.photoTitle} numberOfLines={2}>
            {loved.spot?.toLowerCase() ?? shortDate(loved.eatenOn)}
          </Text>
          <Text style={styles.photoMeta}>
            {loved.spot ? `${shortDate(loved.eatenOn)} · ` : ''}
            {plural(loved.responses, 'reaction or comment', 'reactions & comments')}
          </Text>
        </LinearGradient>
      </Animated.View>
    </View>
  );
}

function Photos({ story: { wall } }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.photos);
  const width = useContentWidth() - gutter * 2;
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const across = wall.length < 6 ? 2 : 3;
  const gap = 4;
  // Only whole rows, and only as many as fit between the heading and the controls.
  const tile = (width - gap * (across - 1)) / across;
  const room = height - insets.top - CHROME_TOP - Math.max(insets.bottom, 12) - CHROME_BOTTOM - 110;
  const rows = Math.max(1, Math.min(Math.floor(wall.length / across), Math.floor((room + gap) / (tile + gap))));
  // Tiles stretch up to the photos' own 4:5 to use the room that's left.
  const tall = Math.min(tile * 1.25, (room - gap * (rows - 1)) / rows);
  return (
    <View style={styles.fill}>
      <Animated.Text entering={rise(0)} style={styles.headline}>
        your year in plates
      </Animated.Text>
      <View style={[styles.wall, { gap }]}>
        {wall.slice(0, rows * across).map((url, i) => (
          <Animated.View key={url} entering={FadeIn.delay(250 + i * 90).duration(400)} style={{ width: tile, height: tall }}>
            <Image source={signedSource(url)} style={[styles.cover, styles.tile]} contentFit="cover" />
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function Personality({ story: { recap }, year }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.personality);
  if (!recap.personality) return null;
  return (
    <View style={styles.center}>
      <Animated.Text entering={rise(0)} style={[styles.lead, styles.centered]}>
        your {year} food personality
      </Animated.Text>
      <BigWords ink={SLIDE_INK.personality} step={3} pop centered text={recap.personality.title} />
      <Animated.Text entering={rise(6)} style={[styles.note, styles.centered]}>
        {recap.personality.line}
      </Animated.Text>
    </View>
  );
}

/** The closing card: the whole year on one page, the slide most people share. */
function ClosingCard({ story: { recap, cover }, year, name }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.card);
  const { height } = useWindowDimensions();
  const shown = height < 700 ? 3 : 5;
  const second = recap.topCompanions.length
    ? { title: 'top foodies', items: recap.topCompanions }
    : { title: 'top cuisines', items: recap.topCuisines };
  const columns = [{ title: 'top spots', items: recap.topSpots }, second].filter((column) => column.items.length);
  const stats: [string, string][] = [
    [recap.plates.toLocaleString(), recap.plates === 1 ? 'plate' : 'plates'],
    [recap.spots.toLocaleString(), recap.spots === 1 ? 'spot' : 'spots'],
    [recap.newSpots.toLocaleString(), recap.newSpots === 1 ? 'new spot' : 'new spots'],
  ];
  return (
    <View style={styles.fill}>
      {cover ? (
        <Animated.View entering={FadeIn.duration(500)} style={styles.photo}>
          <Image source={signedSource(cover)} style={styles.cover} contentFit="cover" />
        </Animated.View>
      ) : (
        <View style={styles.center}>
          <Text style={styles.giant}>{year}</Text>
        </View>
      )}
      <Animated.View entering={rise(0)}>
        <Text style={styles.subhead} numberOfLines={1} adjustsFontSizeToFit>
          {recap.personality?.title ?? (name ? `${name}’s year` : `${year} in food`)}
        </Text>
      </Animated.View>
      <Animated.View entering={rise(1)} style={styles.columns}>
        {stats.map(([value, label]) => (
          <View key={label} style={styles.column} accessible accessibilityLabel={`${value} ${label}`}>
            <Text style={styles.statValue}>{value}</Text>
            <Text style={styles.eyebrow}>{label}</Text>
          </View>
        ))}
      </Animated.View>
      {columns.length ? (
        <Animated.View entering={rise(2)} style={[styles.columns, styles.ruled]}>
          {columns.map((column) => (
            <View key={column.title} style={styles.column}>
              <Text style={styles.eyebrow}>{column.title}</Text>
              {column.items.slice(0, shown).map((item, i) => (
                <Text key={i} style={styles.listItem} numberOfLines={1}>
                  {i + 1} {item.name.toLowerCase()}
                </Text>
              ))}
            </View>
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
}

const BODIES: Record<StorySlide, (props: SlideProps) => ReactNode> = {
  cover: Cover,
  plates: Plates,
  months: Months,
  meal: Meal,
  spots: Spots,
  taste: Taste,
  people: People,
  music: Music,
  loved: Loved,
  photos: Photos,
  personality: Personality,
  card: ClosingCard,
};

/** A slide's big line, sized so its longest word fits the column instead of breaking in the middle. */
function BigWords({ ink, text, step, pop, centered }: { ink: StoryInk; text: string; step: number; pop?: boolean; centered?: boolean }) {
  const styles = useInkStyles(ink);
  const width = useContentWidth();
  const longest = Math.max(1, ...text.split(/\s+/).map((word) => word.length));
  // Newsreader's lowercase averages a little under 0.52 of the font size per letter.
  const size = Math.max(28, Math.min(72, width * 0.17, (width - gutter * 2) / (longest * 0.52)));
  return (
    <Animated.Text
      entering={rise(step)}
      numberOfLines={4}
      style={[
        styles.big,
        { fontSize: size, lineHeight: size * 1.04, letterSpacing: -size * 0.035 },
        pop && styles.pop,
        centered && styles.centered,
      ]}
    >
      {text}
    </Animated.Text>
  );
}

/** A countdown to number one, first place biggest. */
function Ranking({ ink, items, unit }: { ink: StoryInk; items: Ranked[]; unit: string }) {
  const styles = useInkStyles(ink);
  // The smallest phones only have room for a podium.
  const shown = useWindowDimensions().height < 620 ? items.slice(0, 3) : items;
  return (
    <View style={styles.ranking}>
      {shown.map((item, i) => (
        <Animated.View key={i} entering={rise(1 + shown.length - i)} style={styles.rankRow} accessible>
          <Text style={[styles.rank, i === 0 && styles.pop]}>{i + 1}</Text>
          <View style={styles.rankText}>
            <Text style={[styles.rankName, i === 0 && styles.rankFirst]} numberOfLines={i === 0 ? 2 : 1}>
              {item.name.toLowerCase()}
            </Text>
            <Text style={styles.rankCount}>{plural(item.count, unit)}</Text>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

/** Counts from zero to `target` in under a second, easing out; lands at once when motion is reduced. */
function useCountUp(target: number) {
  const still = useReducedMotion();
  const [value, setValue] = useState(still ? target : 0);
  useEffect(() => {
    if (still) {
      setValue(target);
      return;
    }
    const start = Date.now();
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / 900);
      setValue(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, still]);
  return value;
}

function useInkStyles(ink: StoryInk) {
  const width = useContentWidth();
  return useMemo(() => createStyles(ink, width), [ink, width]);
}

function createStyles(ink: StoryInk, width: number) {
  const giant = Math.min(190, width * 0.38);
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: ink.bg, overflow: 'hidden' },
    page: { flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', paddingHorizontal: gutter },
    brand: { fontFamily: fonts.heavy, fontSize: 17, lineHeight: 36, letterSpacing: -0.6, color: ink.text },
    brandYear: { fontFamily: fonts.medium, fontSize: 13, letterSpacing: 0, color: ink.soft },
    pop: { color: ink.pop },
    fill: { flex: 1, gap: space.lg, paddingTop: space.md },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm },
    centered: { textAlign: 'center' },
    bottom: { flex: 1, justifyContent: 'flex-end', gap: space.md, paddingBottom: space.xl },
    lead: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.3, color: ink.soft },
    note: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 24, color: ink.soft },
    headline: { fontFamily: fonts.serifMedium, fontSize: 36, lineHeight: 40, letterSpacing: -0.9, color: ink.text },
    subhead: { fontFamily: fonts.serifMedium, fontSize: 28, lineHeight: 34, letterSpacing: -0.6, color: ink.text },
    big: { fontFamily: fonts.serifMedium, color: ink.text },
    giant: { fontFamily: fonts.serifMedium, fontSize: giant, lineHeight: giant, letterSpacing: -giant * 0.045, color: ink.text },
    eyebrow: { ...type.eyebrow, color: ink.soft },
    // Rows share the height that's left, so all twelve months fit the shortest phones.
    bars: { flex: 1, minHeight: 0, justifyContent: 'center' },
    barRow: { flex: 1, maxHeight: 32, flexDirection: 'row', alignItems: 'center', gap: space.md },
    barLabel: { ...type.label, width: 30, color: ink.soft },
    barTrack: { flex: 1, height: '69%' },
    bar: { height: '100%', borderRadius: radii.sm, backgroundColor: ink.text, opacity: 0.16 },
    barTop: { backgroundColor: ink.pop, opacity: 1 },
    barCount: { ...type.label, minWidth: 26, textAlign: 'right', color: ink.text },
    ranking: { flex: 1, justifyContent: 'center', gap: space.xl },
    rankRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.lg },
    rank: { fontFamily: fonts.serifMedium, fontSize: 30, width: 24, color: ink.soft },
    rankText: { flex: 1, gap: 2 },
    rankName: { fontFamily: fonts.serifMedium, fontSize: 25, lineHeight: 30, letterSpacing: -0.5, color: ink.text },
    rankFirst: { fontSize: 40, lineHeight: 44, letterSpacing: -1.1 },
    rankCount: { ...type.meta, color: ink.soft },
    photo: { flex: 1, minHeight: 0, borderRadius: radii.md, overflow: 'hidden', backgroundColor: ink.shape },
    cover: { width: '100%', height: '100%' },
    tile: { borderRadius: radii.photo, backgroundColor: ink.shape },
    photoShade: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.lg, paddingTop: 72, gap: 2 },
    photoTitle: { fontFamily: fonts.serifMedium, fontSize: 28, lineHeight: 32, letterSpacing: -0.6, color: storyInks.teal.text },
    photoMeta: { ...type.meta, color: storyInks.teal.soft },
    wall: { flexDirection: 'row', flexWrap: 'wrap' },
    columns: { flexDirection: 'row', gap: space.lg },
    column: { flex: 1, minWidth: 0, gap: space.xs },
    ruled: { paddingTop: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ink.soft },
    statValue: { ...type.figure, fontSize: 32, lineHeight: 36, color: ink.text },
    listItem: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: ink.text },
  });
}
