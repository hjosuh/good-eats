import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { Bump, Burst } from '@/components/tutorial/motion';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useContentWidth } from '@/components/ui/Screen';
import { Backdrop, Bites, BITES_TO_FINISH, lifted, Photo, Shade, type PhotoWatch } from '@/components/wrapped/art';
import { FinalCard, type CardDesign } from '@/components/wrapped/FinalCards';
import { Arrive, beat, Fade, GLIDE, REST, softly, SWEEP, Unroll } from '@/components/wrapped/motion';
import { StoryGlobe } from '@/components/wrapped/StoryGlobe';
import type { StoryGlobeHandle } from '@/components/wrapped/StoryGlobe.types';
import type { GlobeCommand, GlobeConfig, GlobeEvent } from '@/components/wrapped/globePage';
import { fonts, gutter, maxContentWidth, radii, space, storyInks, storyProps, type, type StoryInk } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { tourOf } from '@/lib/journey';
import { shortDate } from '@/lib/meals';
import { traitLean, type StorySlide } from '@/lib/recap';
import type { StoryPhoto, YearStory } from '@/lib/wrapped';

/** Room the story's own controls need above and below a slide. */
const CHROME_TOP = 28;
export const CHROME_BOTTOM = 96;
/** The closing slide also has the row of card designs. */
export const CARD_CHROME_BOTTOM = 128;
/** By now every slide's entrance or reveal has finished, so a picture of it is complete. */
export const SLIDE_SETTLED_MS = 1800;

export const SLIDE_INK: Record<StorySlide, StoryInk> = {
  cover: storyInks.photo,
  plates: storyInks.tomato,
  months: storyInks.cream,
  meal: storyInks.teal,
  spots: storyInks.photo,
  world: storyInks.photo,
  taste: storyInks.butter,
  people: storyInks.cream,
  plans: storyInks.teal,
  loved: storyInks.photo,
  photos: storyInks.night,
  personality: storyInks.tomato,
  traits: storyInks.teal,
  profile: storyInks.butter,
  card: storyInks.photo,
};

/** What each slide asks you to try, until you have. Slides without one have nothing hidden. */
export const SLIDE_HINT: Partial<Record<StorySlide, string>> = {
  cover: 'tap to lift the lid',
  plates: 'drag your plates around',
  months: 'tap a month',
  meal: 'take a guess',
  spots: 'tap a spot',
  world: 'drag to spin, pinch to zoom',
  taste: 'tap to take a bite',
  people: 'tap a foodie',
  loved: 'tap the heart',
  photos: 'swipe through your plates',
  personality: 'swipe or tap to slice it open',
};

/** Slides that hold something back until it's touched. They wait for that instead of moving on by themselves. */
export const SLIDE_WAITS: StorySlide[] = ['cover', 'meal', 'personality'];

export type SlideProps = {
  story: YearStory;
  year: string;
  soFar: boolean;
  name: string;
  /** Their username, shown on a shared slide so whoever sees it knows who to add. */
  handle?: string | null;
  /** The slide's own surprise is out: the lid is off, the guess is made, the photo is cut open. */
  revealed: boolean;
  /** Tells the story this slide was touched, which reveals it and gives it more time on screen. */
  onTouch: () => void;
  /** Something is being dragged, or was just let go. */
  onDrag: (dragging: boolean) => void;
  card: CardDesign;
  /** Being shared, so there are no controls to leave room for. */
  framed: boolean;
  /** Holds a share until what's given to it is on screen. */
  watch: PhotoWatch;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const mealName = (meal: string) => (meal === 'late night grubby' ? 'late night' : meal);

/** One full-screen page of the yearly wrapped. Everything in it is part of the picture when the slide is shared. */
export function StorySlideView({ slide, ...props }: SlideProps & { slide: StorySlide }) {
  const Body = BODIES[slide];
  return <Body {...props} />;
}

/** A slide's color, whatever fills the screen behind it, and the brand line over its content. */
function Page({
  name,
  year,
  framed,
  handle,
  back,
  children,
}: Pick<SlideProps, 'year' | 'framed' | 'handle'> & { name: StorySlide; back?: ReactNode; children?: ReactNode }) {
  const styles = useInkStyles(SLIDE_INK[name]);
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      {back}
      <View style={[styles.page, { paddingTop: insets.top + CHROME_TOP, paddingBottom: slideBottom(name, insets.bottom, framed) }]}>
        <View style={styles.brandRow}>
          <Text style={styles.brand}>
            good eats<Text style={styles.pop}>.</Text> <Text style={styles.brandYear}>{year} wrapped</Text>
          </Text>
          {/* Only on the shared picture: in the app, the close button sits here. */}
          {framed && handle ? (
            <Text style={styles.brandHandle} numberOfLines={1}>
              @{handle}
            </Text>
          ) : null}
        </View>
        <View style={styles.fill}>{children}</View>
      </View>
    </View>
  );
}

function slideBottom(slide: StorySlide, inset: number, framed: boolean) {
  if (framed) return Math.max(inset, 12) + space.lg;
  return Math.max(inset, 12) + (slide === 'card' ? CARD_CHROME_BOTTOM : CHROME_BOTTOM);
}

/** The room between the brand line and the controls. */
function useSlideRoom(slide: StorySlide, framed: boolean) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const width = useContentWidth() - gutter * 2;
  return { width, height: height - insets.top - CHROME_TOP - 36 - slideBottom(slide, insets.bottom, framed) };
}

/** The year's best plate, under a lid that slides up off the screen. */
function Cover(slide: SlideProps) {
  const { story, year, soFar, name, revealed, onTouch } = slide;
  const styles = useInkStyles(SLIDE_INK.cover);
  const { height } = useWindowDimensions();
  const lid = useSharedValue(revealed ? 1 : 0);
  const near = useSharedValue(revealed ? 1 : 0);
  useEffect(() => {
    lid.value = revealed ? withTiming(1, { duration: 900, easing: SWEEP }) : 0;
    near.value = revealed ? withTiming(1, { duration: 1500, easing: GLIDE }) : 0;
  }, [revealed, lid, near]);
  const lifting = useAnimatedStyle(() => ({ transform: [{ translateY: -lid.value * height }] }));
  const settling = useAnimatedStyle(() => ({ transform: [{ scale: 1.14 - near.value * 0.14 }] }));
  const words = (
    <>
      <Text style={styles.lead}>
        {name ? `${name}, ` : ''}
        {soFar ? 'your year so far is served' : 'your year is served'}
      </Text>
      <Text style={styles.giant} numberOfLines={1} adjustsFontSizeToFit>
        {year}
      </Text>
    </>
  );
  return (
    <Page
      {...slide}
      name="cover"
      back={
        <>
          <Animated.View style={[StyleSheet.absoluteFill, settling]}>
            {story.cover ? <Backdrop photo={story.cover} /> : <View style={[styles.flex, { backgroundColor: storyInks.tomato.bg }]} />}
          </Animated.View>
          <Animated.View pointerEvents="none" style={[props.lid, lifted, lifting]}>
            <View style={props.handle} />
          </Animated.View>
        </>
      }
    >
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={revealed ? 'your top plate' : 'lift the lid'}
        disabled={revealed}
        pressedScale={0.99}
        onPress={() => {
          buzz.celebrate();
          onTouch();
        }}
        style={styles.flex}
      >
        <Animated.View style={[styles.lidWords, lifting]}>{words}</Animated.View>
        {revealed ? (
          <Arrive delay={520} dy={28} duration={900} style={styles.atBottom}>
            {words}
          </Arrive>
        ) : null}
      </PressableScale>
    </Page>
  );
}

/** Where the prints start, as shares of the slide's room, with their size as a share of its width and their tilt. */
const SEATS: [x: number, y: number, size: number, tilt: number][] = [
  [0.14, 0.12, 0.42, -7],
  [0.72, 0.1, 0.37, 5],
  [0.96, 0.34, 0.36, 9],
  [0.03, 0.74, 0.38, 6],
  [0.47, 0.88, 0.4, -4],
  [0.94, 0.77, 0.42, -8],
];

/** This year's plates, scattered around how many there were. Each one can be dragged. */
function Plates(slide: SlideProps) {
  const { recap, stack } = slide.story;
  const styles = useInkStyles(SLIDE_INK.plates);
  const room = useSlideRoom('plates', false);
  const seats = stack.length > 3 ? SEATS.slice(0, stack.length) : [SEATS[0], SEATS[5], SEATS[1]].slice(0, stack.length);
  return (
    <Page {...slide} name="plates">
      <View pointerEvents="none" style={styles.center}>
        <CountUp to={recap.plates} style={styles.giant} />
        <Arrive step={1}>
          <Text style={styles.headline}>{recap.plates === 1 ? 'plate' : 'plates'}</Text>
        </Arrive>
        <Arrive step={3}>
          <Text style={[styles.note, styles.centered]}>
            over {plural(recap.days, 'day')}
            {recap.spots ? ` at ${plural(recap.spots, 'spot')}` : ''}
          </Text>
        </Arrive>
      </View>
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        {seats.map(([x, y, share, tilt], i) => {
          const size = Math.min(room.width * share, room.height * (room.height < 440 ? 0.2 : 0.27));
          return (
            <View
              key={i}
              pointerEvents="box-none"
              style={{
                position: 'absolute',
                left: x * room.width - size / 2,
                top: Math.min(y * room.height - size / 2 + 24, room.height - size - 14),
                transform: [{ rotate: `${tilt}deg` }],
              }}
            >
              <Arrive delay={beat(1) + i * 80} dy={-36} from={1.12} duration={760}>
                <Draggable onTouch={slide.onTouch} onDrag={slide.onDrag}>
                  <View style={[props.tile, lifted]}>
                    <Photo photo={stack[i]} ink={SLIDE_INK.plates} style={{ width: size, height: size, borderRadius: radii.xl }} />
                  </View>
                </Draggable>
              </Arrive>
            </View>
          );
        })}
      </View>
    </Page>
  );
}

/** Something on the slide you can pick up and put down anywhere. */
function Draggable({ children, onTouch, onDrag }: { children: ReactNode } & Pick<SlideProps, 'onTouch' | 'onDrag'>) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const fromX = useSharedValue(0);
  const fromY = useSharedValue(0);
  const up = useSharedValue(0);
  const pick = () => {
    buzz.tap();
    onTouch();
    onDrag(true);
  };
  const pan = usePanGesture({
    onActivate: () => {
      fromX.value = x.value;
      fromY.value = y.value;
      up.value = withSpring(1, REST);
      scheduleOnRN(pick);
    },
    onUpdate: (e) => {
      x.value = fromX.value + e.translationX;
      y.value = fromY.value + e.translationY;
    },
    onDeactivate: (e) => {
      // It slides on a little, the way a print does on a table.
      x.value = withSpring(x.value + e.velocityX * 0.08, { ...REST, velocity: e.velocityX });
      y.value = withSpring(y.value + e.velocityY * 0.08, { ...REST, velocity: e.velocityY });
      up.value = withSpring(0, REST);
      scheduleOnRN(buzz.soft);
    },
    onFinalize: () => {
      scheduleOnRN(onDrag, false);
    },
  });
  const moving = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: 1 + up.value * 0.08 }, { rotate: `${x.value * 0.04}deg` }],
  }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={moving}>
        {/* A browser would start dragging the picture itself. */}
        <View pointerEvents="none">{children}</View>
      </Animated.View>
    </GestureDetector>
  );
}

/** Months as strips cut from a photo of each: the more plates, the longer the strip. */
function Months(slide: SlideProps) {
  const { recap, months } = slide.story;
  const styles = useInkStyles(SLIDE_INK.months);
  const room = useSlideRoom('months', false);
  const most = Math.max(...recap.months.map((month) => month.count));
  const top = recap.months.findIndex((month) => month.count === most);
  const [picked, setPicked] = useState(top);
  const month = recap.months[picked];
  const photo = months[picked];
  const ink = photo ? storyInks.photo : storyInks.teal;
  return (
    <Page {...slide} name="months">
      <Arrive step={0}>
        <Photo
          photo={photo}
          ink={ink}
          style={[styles.hero, { height: room.height * (recap.months.length > 8 ? 0.36 : 0.44) }, !photo && { backgroundColor: ink.bg }]}
        >
          {photo ? <Shade height="70%" /> : null}
          <Arrive key={picked} dy={8} duration={420} style={styles.onHero}>
            <Text style={[styles.headline, { color: ink.text }]}>
              <Text style={{ color: ink.pop }}>{month.name}</Text>
              {picked === top ? '\nwas your hungriest month' : `\n${plural(month.count, 'plate')}`}
            </Text>
          </Arrive>
        </Photo>
      </Arrive>
      <View style={styles.bars}>
        {recap.months.map((entry, i) => (
          <Arrive key={entry.name} delay={beat(2) + i * 45} dy={8} style={styles.barSlot}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`${entry.name}, ${plural(entry.count, 'plate')}`}
              accessibilityState={{ selected: i === picked }}
              pressedScale={0.98}
              onPress={() => {
                buzz.tick();
                setPicked(i);
                slide.onTouch();
              }}
              style={styles.barRow}
            >
              <Text style={[styles.barLabel, i === picked && styles.barPicked]}>{entry.name.slice(0, 3)}</Text>
              <View style={styles.barTrack}>
                <Unroll delay={beat(3) + i * 45} width={room.width} style={[styles.bar, { width: `${Math.max(12, (entry.count / most) * 100)}%` }]}>
                  <Animated.View style={[styles.flex, softly('opacity'), { opacity: i === picked ? 1 : 0.55 }]}>
                    <Photo
                      photo={months[i]}
                      small
                      ink={SLIDE_INK.months}
                      style={[styles.flex, !months[i] && { backgroundColor: storyInks.teal.bg }]}
                    />
                  </Animated.View>
                </Unroll>
              </View>
              <Text style={styles.barCount}>{entry.count}</Text>
            </PressableScale>
          </Arrive>
        ))}
      </View>
    </Page>
  );
}

/** Guess which meal you ate most before it tells you. Your own plates are the clues. */
function Meal(slide: SlideProps) {
  const { story, revealed, onTouch } = slide;
  const { recap, meals } = story;
  const styles = useInkStyles(SLIDE_INK.meal);
  const room = useSlideRoom('meal', false);
  const [guess, setGuess] = useState<string | null>(null);
  const top = recap.topMeal;
  if (!top) return null;
  const width = (room.width - space.md) / 2;
  const height = Math.min(width * 1.25, (room.height - 110) / 2);
  const right = guess === top.meal;
  return (
    <Page
      {...slide}
      name="meal"
      back={
        revealed && meals[top.meal] ? (
          <Arrive dy={0} from={1.08} duration={1100} style={StyleSheet.absoluteFill}>
            <Backdrop photo={meals[top.meal]} />
          </Arrive>
        ) : null
      }
    >
      <Fade shown={!revealed} style={styles.question}>
        <Arrive step={0}>
          <Text style={styles.headline}>which meal did you post the most?</Text>
        </Arrive>
        <View style={styles.choices}>
          {recap.mealChoices.map((meal, i) => (
            <Arrive key={meal} step={1 + i} from={0.96}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={mealName(meal)}
                disabled={revealed}
                pressedScale={0.95}
                onPress={() => {
                  setGuess(meal);
                  if (meal === top.meal) buzz.celebrate();
                  else buzz.tap();
                  onTouch();
                }}
              >
                <Photo photo={meals[meal]} ink={storyInks.photo} style={{ width, height, borderRadius: radii.xl }}>
                  {meals[meal] ? <Shade height="50%" /> : null}
                  <Text style={styles.choiceLabel}>{mealName(meal)}</Text>
                </Photo>
              </PressableScale>
            </Arrive>
          ))}
        </View>
      </Fade>
      {revealed ? (
        <>
          <View style={styles.middle}>
            <Burst run={right ? 1 : 0} emoji={['🎉', '✨', '🎉', '✨', '🎉', '✨']} reach={room.width * 0.5} />
          </View>
          <View style={styles.words}>
            <Arrive delay={260}>
              <Text style={styles.lead}>{guess ? (right ? 'you know yourself. it’s' : 'close, but it’s') : 'your meal of the year'}</Text>
            </Arrive>
            <BigWords ink={SLIDE_INK.meal} step={3} pop text={mealName(top.meal)} />
            <Arrive step={5}>
              <Text style={styles.note}>
                {Math.round((top.count / recap.plates) * 100)}% of your plates
                {recap.topWeekday ? `, and you eat biggest on ${recap.topWeekday.day}` : ''}.
              </Text>
            </Arrive>
          </View>
        </>
      ) : null}
    </Page>
  );
}

/** Where you ate most, with a plate from each. */
function Spots(slide: SlideProps) {
  const { recap, spots } = slide.story;
  const styles = useInkStyles(SLIDE_INK.spots);
  const room = useSlideRoom('spots', false);
  const shown = room.height < 440 ? recap.topSpots.slice(0, 3) : recap.topSpots;
  const [picked, setPicked] = useState(0);
  const photo = spots[picked];
  return (
    <Page {...slide} name="spots" back={photo ? <Backdrop photo={photo} blurred /> : null}>
      <Arrive step={0}>
        <Text style={styles.headline}>{shown.length === 1 ? 'your spot' : 'your top spots'}</Text>
      </Arrive>
      {photo ? (
        <Arrive step={1}>
          <Photo photo={photo} ink={SLIDE_INK.spots} style={[styles.hero, { height: room.height * 0.4 }]} />
        </Arrive>
      ) : null}
      <View style={styles.rows}>
        {shown.map((spot, i) => (
          <Arrive key={spot.key} step={2 + i}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`${i + 1}, ${spot.name.toLowerCase()}, ${plural(spot.count, 'plate')}`}
              accessibilityState={{ selected: i === picked }}
              pressedScale={0.98}
              onPress={() => {
                buzz.tick();
                setPicked(i);
                slide.onTouch();
              }}
              style={styles.row}
            >
              <Text style={[styles.rowName, i === picked && styles.pop]} numberOfLines={1}>
                {spot.name.toLowerCase()}
              </Text>
              <Text style={[styles.rowCount, i === picked && styles.pop]}>{spot.count}</Text>
            </PressableScale>
          </Arrive>
        ))}
      </View>
      {recap.newSpots ? (
        <Arrive step={3 + shown.length}>
          <Text style={styles.note}>
            {recap.newSpots === recap.spots && recap.spots > 1
              ? 'every one of them new this year'
              : `${plural(recap.newSpots, 'new spot')} this year`}
          </Text>
        </Arrive>
      ) : null}
    </Page>
  );
}

/** Room above the globe for its headline, and below it for the city it's at. */
const WORLD_TOP = 84;
const WORLD_BOTTOM = 124;
const globeColors: GlobeConfig['colors'] = {
  sky: storyInks.photo.bg,
  rim: storyInks.night.pop,
  pin: storyInks.tomato.bg,
  pinDot: storyProps.paper,
  route: storyInks.teal.pop,
};

/** The earth at night, stopping at each city you ate in to drop a pin on every spot. */
function World(slide: SlideProps) {
  const { journey, views } = slide.story;
  const { stops } = journey;
  const { framed, watch } = slide;
  const styles = useInkStyles(SLIDE_INK.world);
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const { width } = useWindowDimensions();
  const room = useSlideRoom('world', false);
  const globe = useRef<StoryGlobeHandle>(null);
  const holder = useRef({}).current;
  const [at, setAt] = useState<number | null>(null);
  const [landed, setLanded] = useState(0);
  const [done, setDone] = useState(false);
  const [broken, setBroken] = useState(false);
  const [picture, setPicture] = useState<string | null>(null);
  const lastBuzz = useRef(0);
  const [config] = useState<GlobeConfig & { top: number }>(() => {
    const free = room.height - WORLD_TOP - WORLD_BOTTOM;
    const top = insets.top + CHROME_TOP + 36 + WORLD_TOP;
    return {
      top,
      stops,
      tour: tourOf(stops),
      middle: { x: width / 2, y: top + free / 2 },
      radius: Math.max(90, Math.min(room.width / 2, free / 2)),
      still,
      colors: globeColors,
    };
  });
  const pins = useMemo(() => stops.reduce((sum, stop) => sum + stop.pins.length, 0), [stops]);

  const onEvent = (event: GlobeEvent) => {
    if (event.type === 'stop') setAt(event.stop);
    else if (event.type === 'leave') setAt(null);
    else if (event.type === 'land') {
      setLanded((n) => n + 1);
      // Pins land faster than a phone can tap.
      const now = Date.now();
      if (!still && !done && now - lastBuzz.current > 90) {
        lastBuzz.current = now;
        buzz.soft();
      }
    } else if (event.type === 'done') setDone(true);
    else if (event.type === 'picture') setPicture(event.uri);
    else if (event.type === 'error') {
      setBroken(true);
      setAt(null);
      setDone(true);
      watch.done(holder);
    }
  };

  // Android can't take a picture of a web view's drawing, so a shared slide shows a still the globe took of itself.
  useEffect(() => {
    if (!framed || broken) return;
    watch.start(holder);
    globe.current?.tell({ type: 'picture' });
    return () => {
      watch.done(holder);
      setPicture(null);
      setAt(null);
    };
  }, [framed, broken, watch, holder]);

  const tell = (command: GlobeCommand) => globe.current?.tell(command);
  const held = useRef(new Set<'pan' | 'pinch'>()).current;
  const grab = (by: 'pan' | 'pinch') => {
    held.add(by);
    setAt(null);
    slide.onTouch();
    slide.onDrag(true);
  };
  const letGo = (by: 'pan' | 'pinch') => {
    held.delete(by);
    // One can end after the other has begun.
    slide.onDrag(held.size > 0);
  };
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 8,
    // Two fingers are a pinch, which moves the globe along with them itself.
    maxPointers: 1,
    onActivate: () => grab('pan'),
    onUpdate: (e) => tell({ type: 'spin', dx: e.changeX, dy: e.changeY }),
    onDeactivate: (e) => tell({ type: 'fling', vx: e.velocityX, vy: e.velocityY }),
    onFinalize: () => letGo('pan'),
  });
  const between = useRef<{ x: number; y: number; scale: number } | null>(null);
  const pinch = usePinchGesture({
    runOnJS: true,
    onActivate: () => {
      between.current = null;
      grab('pinch');
    },
    onUpdate: (e) => {
      // The globe's page fills the screen, and the fingers are measured from the open middle of the slide.
      const x = (width - room.width) / 2 + e.focalX;
      const y = config.top + e.focalY;
      const was = between.current;
      between.current = { x, y, scale: e.scale };
      // A finger landing or lifting moves the middle of the pinch in one jump.
      if (was && Math.hypot(x - was.x, y - was.y) < 40) tell({ type: 'spin', dx: x - was.x, dy: y - was.y });
      // Measured against the last one that got here, so none is lost when the phone is busy.
      const by = e.scale / (was?.scale ?? 1);
      if (by > 0) tell({ type: 'zoom', by, x, y });
    },
    onFinalize: () => letGo('pinch'),
  });
  const touch = useSimultaneousGestures(pan, pinch);

  const stop = framed || at === null ? null : stops[at];
  const view = stop && views[stop.key];
  const finished = done || framed;
  const spots = finished ? journey.spots : Math.round((Math.min(landed, pins) / pins) * journey.spots);
  const only = stops.length === 1 ? stops[0] : null;
  const print = Math.min(118, config.radius * 0.72);
  const top = [...stops].sort((a, b) => b.plates - a.plates).slice(0, 3);
  const place = (entry: (typeof stops)[number]) => entry.city ?? 'off the map';
  return (
    <Page
      {...slide}
      name="world"
      back={
        <>
          {broken ? null : <StoryGlobe ref={globe} config={config} onEvent={onEvent} />}
          {picture ? (
            <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} contentFit="cover" onDisplay={() => watch.done(holder)} onError={() => watch.done(holder)} />
          ) : null}
          <Shade from="top" height="26%" />
          <Shade height="34%" />
          {stop && view ? (
            <View pointerEvents="none" style={[props.pinned, { left: config.middle.x - print / 2, top: config.middle.y - print - 62 }]}>
              <Arrive key={stop.key} delay={260} dy={34} from={0.7} duration={620}>
                <View style={[props.print, lifted]}>
                  <Photo photo={view} small ink={SLIDE_INK.world} style={{ width: print - 10, height: print - 10, borderRadius: radii.md }} />
                </View>
              </Arrive>
            </View>
          ) : null}
        </>
      }
    >
      <View pointerEvents="none" style={styles.worldTop}>
        <Arrive step={0}>
          <Text style={styles.lead}>{journey.countries > 1 ? `${journey.countries} countries, one appetite` : 'everywhere you ate'}</Text>
          <Text style={styles.headline} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={worldLine(journey)}>
            <Text style={styles.pop}>{spots.toLocaleString()}</Text> {journey.spots === 1 ? 'spot' : 'spots'}
            {finished && stops.length > 1 && journey.cities > 1 ? ` in ${plural(journey.cities, 'city', 'cities')}` : ''}
          </Text>
        </Arrive>
      </View>
      <GestureDetector gesture={touch}>
        <View style={styles.flex} />
      </GestureDetector>
      <View pointerEvents="box-none" style={styles.worldBottom}>
        {stop || only ? (
          <Arrive key={(stop ?? only)?.key} dy={10} duration={460} pointerEvents="none">
            <Text style={[styles.headline, styles.centered]} numberOfLines={1} adjustsFontSizeToFit>
              {place((stop ?? only)!)}
            </Text>
            <Text style={[styles.note, styles.centered]} numberOfLines={1}>
              {stopNote((stop ?? only)!)}
            </Text>
          </Arrive>
        ) : null}
        {finished && !only ? (
          <Arrive style={styles.cities}>
            {top.map((entry) => {
              const i = stops.indexOf(entry);
              const picked = !framed && i === at;
              return (
                <PressableScale
                  key={entry.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${place(entry)}, ${plural(entry.plates, 'plate')}`}
                  accessibilityState={{ selected: picked }}
                  pressedScale={0.94}
                  disabled={broken}
                  onPress={() => {
                    buzz.tick();
                    setAt(i);
                    globe.current?.tell({ type: 'go', stop: i });
                    slide.onTouch();
                  }}
                  style={[styles.city, picked && styles.cityPicked]}
                >
                  <Text style={[styles.cityName, picked && styles.cityNamePicked]} numberOfLines={1}>
                    {place(entry)}
                  </Text>
                </PressableScale>
              );
            })}
          </Arrive>
        ) : null}
      </View>
    </Page>
  );
}

const worldLine = ({ spots, cities, countries }: YearStory['journey']) =>
  [plural(spots, 'spot'), plural(cities, 'city', 'cities'), plural(countries, 'country', 'countries')].join(', ');

/** What there is to say about a stop, under its name. */
const stopNote = ({ city, country, plates }: YearStory['journey']['stops'][number]) =>
  `${country && country !== city ? `${country} · ` : ''}${plural(plates, 'plate')}`;

/** Your favorite food, there to be eaten. */
function Taste(slide: SlideProps) {
  const { recap, taste } = slide.story;
  const ink = SLIDE_INK.taste;
  const styles = useInkStyles(ink);
  const room = useSlideRoom('taste', false);
  const [bites, setBites] = useState(0);
  const [helping, setHelping] = useState(0);
  const [first, ...rest] = recap.topCuisines;
  const dish = recap.topDish;
  const size = Math.min(room.width, room.height - 200);
  const done = bites >= BITES_TO_FINISH;
  return (
    <Page {...slide} name="taste">
      <View style={styles.middle}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={done ? 'have seconds' : 'take a bite'}
          pressedScale={0.97}
          onPress={() => {
            if (done) {
              buzz.success();
              setBites(0);
              setHelping(helping + 1);
            } else {
              buzz.pop();
              setBites(bites + 1);
            }
            slide.onTouch();
          }}
        >
          <Arrive key={helping} delay={helping ? 0 : beat(0)} dy={0} from={0.94}>
            <Photo
              photo={taste}
              ink={storyInks.tomato}
              word={(first ?? dish)?.name.toLowerCase()}
              style={[{ width: size, height: size, borderRadius: 28 }, !taste && { backgroundColor: storyInks.tomato.bg }]}
            />
          </Arrive>
          <Bites size={size} bites={bites} color={ink.bg} />
          {done ? (
            <Arrive delay={160} dy={8} style={styles.overPhoto}>
              <Text style={styles.headline}>seconds?</Text>
            </Arrive>
          ) : null}
        </PressableScale>
      </View>
      <View style={styles.words}>
        <Arrive step={0}>
          <Text style={styles.lead}>{first ? 'you kept craving' : 'your go-to order'}</Text>
        </Arrive>
        <BigWords ink={ink} step={1} pop text={(first ?? dish)?.name.toLowerCase() ?? ''} />
        {rest.length || dish ? (
          <Arrive step={3}>
            <Text style={styles.note}>
              {rest.length
                ? `then ${rest
                    .slice(0, 3)
                    .map((cuisine) => cuisine.name)
                    .join(', ')}.`
                : ''}
              {rest.length && first && dish ? ' ' : ''}
              {dish ? (first ? `go-to order: ${dish.name.toLowerCase()}, ${dish.count}×.` : `you had it ${dish.count} times.`) : ''}
            </Text>
          </Arrive>
        ) : null}
      </View>
    </Page>
  );
}

/** Everyone you ate with, and a plate you had together. */
function People(slide: SlideProps) {
  const { recap, faces, people } = slide.story;
  const styles = useInkStyles(SLIDE_INK.people);
  const room = useSlideRoom('people', false);
  const guests = recap.topCompanions;
  const [picked, setPicked] = useState(0);
  const guest = guests[picked];
  const photo = people[picked];
  const ink = photo ? storyInks.photo : storyInks.teal;
  const face = Math.min(64, (room.width - space.md * (guests.length - 1)) / guests.length);
  return (
    <Page {...slide} name="people">
      <Arrive step={0}>
        <Text style={styles.headline}>{guests.length === 1 ? 'your foodie of the year' : 'you saved them a seat'}</Text>
      </Arrive>
      <Arrive step={1} style={styles.flex}>
        <Photo photo={photo} ink={ink} style={[styles.hero, styles.flex, !photo && { backgroundColor: ink.bg }]}>
          {photo ? <Shade height="50%" /> : null}
          <Arrive key={picked} dy={8} duration={420} style={styles.onHero}>
            <Text style={[styles.headline, { color: ink.text }]} numberOfLines={1}>
              {guest.name}
            </Text>
            <Text style={[styles.note, { color: ink.soft }]}>{plural(guest.count, 'meal')} together</Text>
          </Arrive>
        </Photo>
      </Arrive>
      <View style={styles.faces}>
        {guests.map((person, i) => (
          <Arrive key={person.name} step={3 + i} dy={10} from={0.9}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`${person.name}, ${plural(person.count, 'meal')} together`}
              accessibilityState={{ selected: i === picked }}
              pressedScale={0.9}
              onPress={() => {
                buzz.pop();
                setPicked(i);
                slide.onTouch();
              }}
            >
              <Animated.View style={[styles.face, softly('borderColor'), i === picked && styles.facePicked]}>
                <Avatar name={person.name} path={faces[person.name]} size={face - 8} />
              </Animated.View>
            </PressableScale>
          </Arrive>
        ))}
      </View>
    </Page>
  );
}

/** The plans you showed up to, and who came to the most of them. */
function Plans(slide: SlideProps) {
  const { plans } = slide.story;
  const styles = useInkStyles(SLIDE_INK.plans);
  const room = useSlideRoom('plans', false);
  const { crew } = plans;
  const [picked, setPicked] = useState(0);
  const guest = crew[picked];
  const face = Math.min(64, (room.width - space.md * (crew.length - 1)) / Math.max(1, crew.length));
  const facts = [
    plans.mine ? (plans.mine === plans.count ? 'all planned by you' : `${plans.mine} planned by you`) : null,
    plans.plusOnes ? `${plural(plans.plusOnes, 'plus one')} tagged along` : null,
  ].filter(Boolean);
  return (
    <Page {...slide} name="plans">
      <Arrive step={0}>
        <Text style={styles.lead}>out of the group chat, into real life</Text>
      </Arrive>
      <View style={styles.center}>
        <CountUp to={plans.count} style={styles.giant} />
        <Arrive step={1}>
          <Text style={[styles.headline, styles.centered]}>
            {plans.count === 1 ? 'plan' : 'plans'} that <Text style={styles.pop}>actually happened</Text>
          </Text>
        </Arrive>
        {facts.length ? (
          <Arrive step={2}>
            <Text style={[styles.note, styles.centered]}>{facts.join(' · ')}</Text>
          </Arrive>
        ) : null}
      </View>
      {guest ? (
        <>
          <Arrive step={3}>
            <Text style={[styles.note, styles.centered]} numberOfLines={1}>
              {guest.name} showed up to {guest.count === plans.count ? (plans.count === 1 ? 'it' : 'every one') : guest.count}
            </Text>
          </Arrive>
          <View style={styles.faces}>
            {crew.map((person, i) => (
              <Arrive key={person.id} step={4 + i} dy={10} from={0.9}>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={`${person.name}, ${plural(person.count, 'plan')}`}
                  accessibilityState={{ selected: i === picked }}
                  pressedScale={0.9}
                  onPress={() => {
                    buzz.pop();
                    setPicked(i);
                    slide.onTouch();
                  }}
                >
                  <Animated.View style={[styles.face, softly('borderColor'), i === picked && styles.facePicked]}>
                    <Avatar name={person.name} path={person.avatar} size={face - 8} />
                  </Animated.View>
                </PressableScale>
              </Arrive>
            ))}
          </View>
        </>
      ) : null}
    </Page>
  );
}

/** The plate your foodies liked most, with room to like it yourself. */
function Loved(slide: SlideProps) {
  const { loved } = slide.story;
  const styles = useInkStyles(SLIDE_INK.loved);
  const room = useSlideRoom('loved', false);
  const [run, setRun] = useState(0);
  if (!loved) return null;
  return (
    <Page {...slide} name="loved" back={<Backdrop photo={loved} />}>
      <Arrive step={0}>
        <Text style={styles.headline}>your most loved plate</Text>
      </Arrive>
      <View style={styles.middle}>
        <Burst run={run} emoji={['❤️', '😍', '🔥', '😋', '❤️', '🤤', '🔥', '😍']} reach={room.width * 0.5} />
      </View>
      <Arrive step={1} style={styles.lovedRow}>
        <View style={styles.flex}>
          <Text style={styles.headline} numberOfLines={2}>
            {loved.caption?.toLowerCase() ?? shortDate(loved.day)}
          </Text>
          <Text style={styles.note}>
            {loved.caption ? `${shortDate(loved.day)} · ` : ''}
            {plural(loved.responses, 'reaction or comment', 'reactions & comments')}
          </Text>
        </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="show this plate some love"
          pressedScale={0.86}
          onPress={() => {
            buzz.pop();
            setRun(run + 1);
            slide.onTouch();
          }}
          style={styles.heart}
        >
          <Bump run={run}>
            <Icon ios="heart.fill" md="favorite" size={26} color={storyInks.tomato.bg} />
          </Bump>
        </PressableScale>
      </Arrive>
    </Page>
  );
}

/** A photo with its caption in the corner. */
function Print({ photo, width, height }: { photo: StoryPhoto; width: number; height: number }) {
  return (
    <View style={[props.tile, lifted]}>
      <Photo photo={photo} ink={SLIDE_INK.photos} style={{ width, height, borderRadius: radii.xl }}>
        <Shade height="40%" />
        <View style={props.caption}>
          <Text style={props.captionTitle} numberOfLines={1}>
            {photo.caption?.toLowerCase() ?? shortDate(photo.day)}
          </Text>
          {photo.caption ? <Text style={props.captionNote}>{shortDate(photo.day)}</Text> : null}
        </View>
      </Photo>
    </View>
  );
}

/** A stack of photos. Swipe the top one off and it goes to the bottom. */
function Photos(slide: SlideProps) {
  const { stack } = slide.story;
  const styles = useInkStyles(SLIDE_INK.photos);
  const room = useSlideRoom('photos', false);
  const [gone, setGone] = useState(0);
  const width = Math.min(room.width - 24, (room.height - 90) * 0.76);
  const height = width * 1.27;
  const toss = () => {
    setGone(gone + 1);
    slide.onTouch();
  };
  return (
    <Page {...slide} name="photos">
      <Arrive step={0}>
        <Text style={styles.headline}>your year, plate by plate</Text>
      </Arrive>
      <Arrive step={1} style={styles.middle}>
        <View style={{ width, height }}>
          {[2, 1, 0].map((depth) => {
            const at = gone + depth;
            const photo = stack[at % stack.length];
            return (
              <Tossable
                key={at}
                photo={photo}
                width={width}
                height={height}
                depth={depth}
                onToss={toss}
                onTouch={slide.onTouch}
                onDrag={slide.onDrag}
              />
            );
          })}
        </View>
      </Arrive>
    </Page>
  );
}

const TILTS = [-2.5, 3.5, -5];

function Tossable({
  photo,
  width,
  height,
  depth,
  onToss,
  onTouch,
  onDrag,
}: { photo: StoryPhoto; width: number; height: number; depth: number; onToss: () => void } & Pick<SlideProps, 'onTouch' | 'onDrag'>) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  // A photo joins the bottom of the stack from just under it, out of sight.
  const place = useSharedValue(depth === 2 ? 3 : depth);
  useEffect(() => {
    place.value = withSpring(depth, REST);
  }, [depth, place]);
  const pick = () => {
    buzz.soft();
    onTouch();
    onDrag(true);
  };
  const pan = usePanGesture({
    enabled: depth === 0,
    onActivate: () => {
      scheduleOnRN(pick);
    },
    onUpdate: (e) => {
      x.value = e.translationX;
      y.value = e.translationY;
    },
    onDeactivate: (e) => {
      const far = Math.hypot(e.translationX, e.translationY) > width * 0.28 || Math.hypot(e.velocityX, e.velocityY) > 700;
      if (!far) {
        x.value = withSpring(0, { ...REST, velocity: e.velocityX });
        y.value = withSpring(0, { ...REST, velocity: e.velocityY });
        return;
      }
      scheduleOnRN(buzz.tap);
      const angle = Math.atan2(e.translationY, e.translationX);
      // It leaves at about the speed it was thrown, so letting go doesn't show.
      const speed = Math.max(900, Math.hypot(e.velocityX, e.velocityY));
      const left = width * 1.8 - Math.hypot(e.translationX, e.translationY);
      const leaving = { duration: Math.max(160, Math.min(340, (left / speed) * 1400)), easing: Easing.out(Easing.quad) };
      y.value = withTiming(Math.sin(angle) * width * 1.8, leaving);
      x.value = withTiming(Math.cos(angle) * width * 1.8, leaving, () => scheduleOnRN(onToss));
    },
    onFinalize: () => {
      scheduleOnRN(onDrag, false);
    },
  });
  const moving = useAnimatedStyle(() => ({
    opacity: interpolate(place.value, [2, 3], [1, 0], 'clamp'),
    transform: [
      { translateX: x.value },
      { translateY: y.value + place.value * 6 },
      { rotate: `${interpolate(place.value, [0, 1, 2], TILTS, 'clamp') + x.value * 0.05}deg` },
      { scale: 1 - place.value * 0.02 },
    ],
  }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[props.stacked, moving]}
        accessibilityElementsHidden={depth > 0}
        importantForAccessibility={depth ? 'no-hide-descendants' : 'auto'}
        accessible={depth === 0}
        accessibilityLabel={`${photo.caption?.toLowerCase() ?? 'plate'}, ${shortDate(photo.day)}`}
        accessibilityActions={[{ name: 'activate', label: 'next plate' }]}
        onAccessibilityAction={onToss}
      >
        <View pointerEvents="none">
          <Print photo={photo} width={width} height={height} />
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

/** How far a cut can lean from level, in degrees. Any steeper and the name wouldn't fit in the gap. */
const CUT_LEAN = 18;
/** Where the blade goes when it's a tap, rising to the right. */
const CUT_DEFAULT = -12;
/** When the halves part, after the blade is through and a breath. Matches the slice's haptics. */
const PART_MS = 430;

/** One of your plates across the whole screen. A swipe or a tap cuts it in two, and your food personality is underneath. */
function Personality(slide: SlideProps) {
  const { story, year, revealed, onTouch } = slide;
  const { recap, cover, stack } = story;
  const ink = SLIDE_INK.personality;
  const styles = useInkStyles(ink);
  const { width, height } = useWindowDimensions();
  const room = useContentWidth() - gutter * 2;
  const still = useReducedMotion();
  // The cut follows the swipe that made it.
  const [cut, setCut] = useState<{ lean: number; direction: 1 | -1 }>({ lean: CUT_DEFAULT, direction: 1 });
  const blade = useSharedValue(0);
  const nick = useSharedValue(revealed ? 1 : 0);
  const part = useSharedValue(revealed ? 1 : 0);
  const flash = useSharedValue(0);
  const glint = useSharedValue(0);
  useEffect(() => {
    if (!revealed) {
      nick.value = 0;
      part.value = 0;
      return;
    }
    // Already open when it's turned back to.
    if (part.value === 1) return;
    glint.value = 0;
    blade.value = 0;
    blade.value = withTiming(1, { duration: 300, easing: Easing.inOut(Easing.quad) });
    nick.value = withDelay(130, withTiming(1, { duration: 140, easing: GLIDE }));
    flash.value = withDelay(110, withSequence(withTiming(0.3, { duration: 50 }), withTiming(0, { duration: 320 })));
    part.value = withDelay(PART_MS, withTiming(1, { duration: 900, easing: GLIDE }));
  }, [revealed, blade, nick, part, flash, glint]);
  useEffect(() => {
    if (revealed || still) return;
    // Light runs along where the knife would go, to say it can be cut.
    const shine = () => {
      glint.value = 0;
      glint.value = withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) });
    };
    const first = setTimeout(shine, 900);
    const timer = setInterval(shine, 2800);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [revealed, still, glint]);

  const slice = (dx: number, dy: number) => {
    if (dx || dy) {
      const lean = (Math.atan2(dy, Math.abs(dx)) * 180 * (dx < 0 ? -1 : 1)) / Math.PI;
      setCut({ lean: Math.max(-CUT_LEAN, Math.min(CUT_LEAN, lean)), direction: dx < 0 ? -1 : 1 });
    }
    buzz.slice();
    onTouch();
  };
  const swiped = useSharedValue(false);
  const pan = usePanGesture({
    enabled: !revealed,
    minDistance: 14,
    onActivate: () => {
      swiped.value = false;
    },
    onUpdate: (e) => {
      if (swiped.value || Math.hypot(e.translationX, e.translationY) < 44) return;
      swiped.value = true;
      scheduleOnRN(slice, e.translationX, e.translationY);
    },
  });

  const title = recap.personality?.title ?? '';
  const size = Math.min(66, room / (title.length * 0.47));
  // Enough of a gap for the words, wherever the cut's ends are.
  const slope = Math.tan((Math.abs(cut.lean) * Math.PI) / 180);
  const gap = Math.max(size / 2 + 74 + (slope * Math.min(width, maxContentWidth)) / 2, height * 0.19);
  const { lean, direction } = cut;
  const above = useAnimatedStyle(() => ({
    transform: [
      { translateY: -nick.value * 4 - part.value * gap },
      { translateX: -direction * (nick.value * 3 + part.value * 12) },
      { rotate: `${lean}deg` },
    ],
  }));
  const below = useAnimatedStyle(() => ({
    transform: [
      { translateY: nick.value * 4 + part.value * gap },
      { translateX: direction * (nick.value * 3 + part.value * 12) },
      { rotate: `${lean}deg` },
    ],
  }));
  const cutting = useAnimatedStyle(() => ({
    opacity: interpolate(blade.value, [0, 0.08, 0.8, 1], [0, 1, 1, 0]),
    transform: [{ rotate: `${lean}deg` }, { translateX: direction * (blade.value * 2 - 1) * width }, { scaleX: direction }],
  }));
  const shining = useAnimatedStyle(() => ({
    opacity: interpolate(glint.value, [0, 0.3, 0.7, 1], [0, 0.55, 0.55, 0]),
    transform: [{ rotate: `${lean}deg` }, { translateX: (glint.value * 2 - 1) * width }],
  }));
  const flashing = useAnimatedStyle(() => ({ opacity: flash.value }));
  const edging = useAnimatedStyle(() => ({ opacity: nick.value }));
  const asking = useAnimatedStyle(() => ({ opacity: interpolate(part.value, [0, 0.35], [1, 0], 'clamp') }));
  if (!recap.personality) return null;
  const { line, words } = recap.personality;
  // Not the plate that opened the story, when there's another.
  const photo = stack.findLast((item) => item.url !== cover?.url) ?? cover;
  // Each half is the whole picture seen through a box that ends at the cut. The box leans; the picture in it doesn't.
  const reach = Math.hypot(width, height) + 40;
  const half = (side: 'above' | 'below') => (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden={side === 'below'}
      importantForAccessibility={side === 'below' ? 'no-hide-descendants' : 'auto'}
      style={[
        props.half,
        { left: (width - reach) / 2, width: reach, height: reach / 2 },
        side === 'above' ? { top: (height - reach) / 2, transformOrigin: 'bottom' } : { top: height / 2, transformOrigin: 'top' },
        side === 'above' ? above : below,
      ]}
    >
      <View
        style={{
          position: 'absolute',
          left: (reach - width) / 2 - 20,
          top: (side === 'above' ? reach / 2 : 0) - height / 2,
          width: width + 40,
          height,
          transform: [{ rotate: `${-lean}deg` }],
        }}
      >
        {photo ? <Backdrop photo={photo} /> : <View style={[styles.flex, { backgroundColor: storyInks.teal.bg }]} />}
        <Animated.View style={[styles.overPhoto, props.ask, !!photo && props.askVeil, asking]}>
          <Text style={[styles.ask, styles.centered]}>
            your {year}
            {'\n'}food personality
          </Text>
        </Animated.View>
      </View>
      <Animated.View style={[props.cutEdge, side === 'above' ? { bottom: 0 } : { top: 0 }, edging]} />
    </Animated.View>
  );
  return (
    <Page
      {...slide}
      name="personality"
      back={
        <>
          {revealed ? (
            <View pointerEvents="none" style={[styles.overPhoto, props.found]}>
              <Arrive delay={PART_MS + 40} dy={0} duration={560}>
                <Text style={[styles.lead, styles.centered]}>your {year} food personality</Text>
              </Arrive>
              <Arrive delay={PART_MS + 90} dy={0} from={0.8} duration={860}>
                <Text
                  style={[styles.big, styles.centered, { fontSize: size, lineHeight: size * 1.12, letterSpacing: -size * 0.03 }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {title}
                </Text>
              </Arrive>
              <Arrive delay={PART_MS + 260} dy={10}>
                <Text style={[styles.foundLine, styles.centered]}>{line}</Text>
              </Arrive>
              <Arrive delay={PART_MS + 360} dy={10}>
                <Text style={[styles.foundWords, styles.centered]}>{words.join(' · ')}</Text>
              </Arrive>
            </View>
          ) : null}
          {half('above')}
          {half('below')}
          {/* Stays put while the halves move, for the line at the top. */}
          {photo ? <Shade from="top" height="20%" /> : null}
          <Animated.View pointerEvents="none" style={[props.blade, { top: height / 2 - 2, width }, shining]}>
            <LinearGradient colors={SHINE} start={ACROSS.start} end={ACROSS.end} style={styles.flex} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[props.blade, { top: height / 2 - 2, width }, cutting]}>
            <LinearGradient colors={EDGE} start={ACROSS.start} end={ACROSS.end} style={styles.flex} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, props.flash, flashing]} />
        </>
      }
    >
      {/* Stays after the cut, so the swipe that made it can end. */}
      <GestureDetector gesture={pan}>
        <Animated.View
          pointerEvents={revealed ? 'none' : 'auto'}
          accessibilityElementsHidden={revealed}
          importantForAccessibility={revealed ? 'no-hide-descendants' : 'auto'}
          style={styles.flex}
        >
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="slice open your food personality"
            disabled={revealed}
            pressedScale={1}
            onPress={() => slice(0, 0)}
            style={styles.flex}
          />
        </Animated.View>
      </GestureDetector>
    </Page>
  );
}

const ACROSS = { start: { x: 0, y: 0 }, end: { x: 1, y: 0 } } as const;
/** Light passing over: faint at both ends. */
const SHINE = [storyProps.clear, storyInks.photo.text, storyProps.clear] as const;
/** The blade's trail, brightest where it's cutting. */
const EDGE = [storyProps.clear, storyInks.photo.text, storyInks.photo.text] as const;

/** What the personality is made of: where they fall on each scale, and what it means at a table. */
function Traits(slide: SlideProps) {
  const { recap } = slide.story;
  const styles = useInkStyles(SLIDE_INK.traits);
  const short = useWindowDimensions().height < 620;
  if (!recap.personality) return null;
  const { title, strength, weakness, match } = recap.personality;
  const facts: [string, string][] = [
    ['superpower', strength],
    ['weak spot', weakness],
    ['eats best with', match],
  ];
  return (
    <Page {...slide} name="traits">
      <Arrive step={0}>
        <Text style={[styles.headline, short && styles.headlineShort]}>
          what makes you <Text style={styles.pop}>{title}</Text>
        </Text>
      </Arrive>
      <View style={[styles.traits, short && styles.traitsShort]}>
        {recap.traits.map((trait, i) => (
          <Arrive key={trait.right} step={1 + i}>
            <TraitScale trait={trait} ink={SLIDE_INK.traits} delay={beat(3 + i * 1.4)} />
          </Arrive>
        ))}
      </View>
      <Arrive step={6}>
        <Facts facts={facts} ink={SLIDE_INK.traits} short={short} />
      </Arrive>
    </Page>
  );
}

const PROFILE_MAX_SCALE = 1.15;
const PROFILE_TYPE = {
  large: { about: { fontSize: 17, lineHeight: 24 }, name: { fontSize: 25, lineHeight: 30 }, note: { fontSize: 15, lineHeight: 20 } },
  medium: { about: { fontSize: 15, lineHeight: 20 }, name: { fontSize: 20, lineHeight: 24 }, note: { fontSize: 14, lineHeight: 18 } },
  small: { about: { fontSize: 13.5, lineHeight: 18 }, name: { fontSize: 18, lineHeight: 21 }, note: { fontSize: 13, lineHeight: 16 } },
};

/** How someone like this is wired, trait by trait, each told through how they ate this year. */
function Profile(slide: SlideProps) {
  const { recap } = slide.story;
  const styles = useInkStyles(SLIDE_INK.profile);
  const { fontScale } = useWindowDimensions();
  const room = useSlideRoom('profile', false);
  // There's a lot to read here, so the type follows the room there is, and the phone's text size only up to a point.
  const scale = Math.min(fontScale, PROFILE_MAX_SCALE);
  const fit = room.height / scale ** 2;
  const size = fit >= 585 ? 'large' : fit >= 480 ? 'medium' : 'small';
  const at = PROFILE_TYPE[size];
  if (!recap.personality) return null;
  const { title, profile } = recap.personality;
  const facts: [string, string][] = [
    ['green flag', profile.greenFlag],
    ['red flag', profile.redFlag],
  ];
  return (
    <Page {...slide} name="profile">
      <Arrive step={0}>
        <Text maxFontSizeMultiplier={PROFILE_MAX_SCALE} style={[styles.headline, size !== 'large' && styles.headlineShort]}>
          how <Text style={styles.pop}>{title}</Text>
          {size === 'large' ? '\n' : ' '}is wired
        </Text>
      </Arrive>
      <Arrive step={1}>
        <Text maxFontSizeMultiplier={PROFILE_MAX_SCALE} style={[styles.about, at.about]}>
          {profile.about}
        </Text>
      </Arrive>
      <View style={styles.rows}>
        {profile.traits.map(([name, note], i) => (
          <Arrive key={name} step={2 + i * 1.4}>
            <Text maxFontSizeMultiplier={PROFILE_MAX_SCALE} style={[styles.natureName, at.name]}>
              {name}
            </Text>
            <Text maxFontSizeMultiplier={PROFILE_MAX_SCALE} style={[styles.natureNote, at.note]}>
              {note}
            </Text>
          </Arrive>
        ))}
      </View>
      {fit >= 420 ? (
        <Arrive step={8}>
          <Facts facts={facts} ink={SLIDE_INK.profile} short={size !== 'large'} tight />
        </Arrive>
      ) : null}
    </Page>
  );
}

/** Short answers under a rule, each beside what it's about. */
function Facts({ facts, ink, short, tight }: { facts: [string, string][]; ink: StoryInk; short: boolean; tight?: boolean }) {
  const styles = useInkStyles(ink);
  return (
    <View style={styles.facts}>
      {facts.map(([label, value]) => (
        <View key={label} style={styles.fact}>
          <Text style={[styles.factLabel, tight && styles.factLabelTight]}>{label}</Text>
          <Text style={[styles.factValue, tight && styles.factValueTight, short && styles.factShort]} numberOfLines={2}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Across a trait's knob, with the ring of background that sets it apart from its line. */
const KNOB = 28;

/** The knob glides out from the middle to where they fall, drawing a line behind it. */
function TraitScale({ trait, ink, delay }: { trait: YearStory['recap']['traits'][number]; ink: StoryInk; delay: number }) {
  const styles = useInkStyles(ink);
  const lean = traitLean(trait);
  const leansRight = lean.side === trait.right;
  const reach = (useContentWidth() - gutter * 2 - KNOB) * (Math.max(0, Math.min(1, trait.value)) - 0.5);
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration: 1100, easing: GLIDE }));
  }, [delay, p]);
  const gliding = useAnimatedStyle(() => ({ transform: [{ translateX: reach * p.value }] }));
  const drawing = useAnimatedStyle(() => ({ transform: [{ scaleX: p.value }] }));
  const counted = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0.55, 1], [0, 1], 'clamp') }));
  // It sits on the inside of its word, so the word is at the edge from the start.
  const percent = <Animated.Text style={[styles.traitEnd, styles.traitLean, counted]}>{lean.percent}%</Animated.Text>;
  return (
    <View style={styles.trait} accessible accessibilityLabel={`${lean.percent}% ${lean.side}`}>
      <View style={styles.traitEnds}>
        <View style={styles.traitSide}>
          <Text style={[styles.traitEnd, !leansRight && styles.traitLean]}>{trait.left}</Text>
          {leansRight ? null : percent}
        </View>
        <View style={styles.traitSide}>
          {leansRight ? percent : null}
          <Text style={[styles.traitEnd, leansRight && styles.traitLean]}>{trait.right}</Text>
        </View>
      </View>
      <View style={styles.traitRow}>
        <View style={styles.traitTrack} />
        <Animated.View
          style={[
            styles.traitLine,
            reach < 0 ? { right: '50%', transformOrigin: 'right' } : { left: '50%', transformOrigin: 'left' },
            { width: Math.abs(reach) },
            drawing,
          ]}
        />
        <Animated.View style={[styles.traitKnob, gliding]} />
      </View>
    </View>
  );
}

/** The closing card, in the design picked from the row under it. */
function ClosingCard(slide: SlideProps) {
  const { story, year, name, card, framed } = slide;
  const styles = useInkStyles(SLIDE_INK.card);
  const room = useSlideRoom('card', framed);
  const [first] = useState(card);
  return (
    <Page {...slide} name="card" back={<Backdrop photo={story.cover} blurred />}>
      <View style={styles.middle}>
        <Arrive key={card} delay={card === first ? beat(0) : 0} from={0.97}>
          <FinalCard design={card} story={story} year={year} name={name} room={{ width: room.width, height: room.height - 20 }} />
        </Arrive>
      </View>
    </Page>
  );
}

const BODIES: Record<StorySlide, (props: SlideProps) => ReactNode> = {
  cover: Cover,
  plates: Plates,
  months: Months,
  meal: Meal,
  spots: Spots,
  world: World,
  taste: Taste,
  people: People,
  plans: Plans,
  loved: Loved,
  photos: Photos,
  personality: Personality,
  traits: Traits,
  profile: Profile,
  card: ClosingCard,
};

/** A slide's big line, sized so its longest word fits the column instead of breaking in the middle. */
function BigWords({ ink, text, step, pop }: { ink: StoryInk; text: string; step: number; pop?: boolean }) {
  const styles = useInkStyles(ink);
  const width = useContentWidth();
  const longest = Math.max(1, ...text.split(/\s+/).map((word) => word.length));
  // Newsreader's lowercase averages a little under 0.52 of the font size per letter.
  const size = Math.max(28, Math.min(68, width * 0.16, (width - gutter * 2) / (longest * 0.52)));
  return (
    <Arrive step={step}>
      <Text numberOfLines={2} style={[styles.big, { fontSize: size, lineHeight: size * 1.06, letterSpacing: -size * 0.035 }, pop && styles.pop]}>
        {text}
      </Text>
    </Arrive>
  );
}

/** Counts up from zero, easing out; lands at once when motion is reduced. On its own, so only the number is redrawn. */
function CountUp({ to, style }: { to: number; style: StyleProp<TextStyle> }) {
  const still = useReducedMotion();
  const [value, setValue] = useState(still ? to : 0);
  useEffect(() => {
    if (still) {
      setValue(to);
      return;
    }
    const start = Date.now();
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / 1200);
      setValue(Math.round(to * (1 - (1 - t) ** 4)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, still]);
  return (
    <Text style={style} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`${to}`}>
      {value.toLocaleString()}
    </Text>
  );
}

function useInkStyles(ink: StoryInk) {
  const width = useContentWidth();
  return useMemo(() => createStyles(ink, width), [ink, width]);
}

function createStyles(ink: StoryInk, width: number) {
  const giant = Math.min(190, width * 0.38);
  const ask = Math.min(46, width * 0.117);
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: ink.bg, overflow: 'hidden' },
    page: { flex: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', paddingHorizontal: gutter },
    brand: { fontFamily: fonts.heavy, fontSize: 17, lineHeight: 36, letterSpacing: -0.6, color: ink.text },
    brandRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.md },
    brandHandle: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 13, lineHeight: 36, color: ink.text },
    brandYear: { fontFamily: fonts.medium, fontSize: 13, letterSpacing: 0, color: ink.soft },
    pop: { color: ink.pop },
    flex: { flex: 1 },
    fill: { flex: 1, gap: space.md, paddingTop: space.sm },
    middle: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    centered: { textAlign: 'center' },
    words: { gap: space.xs },
    lead: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.3, color: ink.soft },
    note: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22, color: ink.soft },
    headline: { fontFamily: fonts.serifMedium, fontSize: 33, lineHeight: 37, letterSpacing: -0.8, color: ink.text },
    headlineShort: { fontSize: 23, lineHeight: 28, letterSpacing: -0.5 },
    factShort: { fontSize: 16, lineHeight: 20 },
    ask: { fontFamily: fonts.serifMedium, fontSize: ask, lineHeight: ask * 1.1, letterSpacing: -ask * 0.03, color: storyInks.photo.text },
    foundLine: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: ink.text },
    foundWords: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: ink.soft },
    about: { fontFamily: fonts.medium, letterSpacing: -0.2, color: ink.text },
    natureName: { fontFamily: fonts.serifMedium, letterSpacing: -0.5, color: ink.text },
    natureNote: { fontFamily: fonts.medium, color: ink.soft },
    big: { fontFamily: fonts.serifMedium, color: ink.text },
    giant: { fontFamily: fonts.serifMedium, fontSize: giant, lineHeight: giant * 0.98, letterSpacing: -giant * 0.045, color: ink.text },
    atBottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    // Just under the middle of the lid, which stops short of the bottom.
    lidWords: { flex: 1, justifyContent: 'center' },
    /** A big photo across the slide. */
    hero: { width: '100%', borderRadius: radii.xl },
    onHero: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg },
    // Rows share the height that's left, so all twelve months fit the shortest phones.
    bars: { flex: 1, minHeight: 0, justifyContent: 'center' },
    barSlot: { flex: 1, maxHeight: 38 },
    barRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
    barLabel: { ...type.label, width: 30, color: ink.soft },
    barPicked: { color: ink.text },
    barTrack: { flex: 1, height: '72%' },
    bar: { height: '100%', borderRadius: radii.sm },
    barCount: { ...type.label, minWidth: 26, textAlign: 'right', color: ink.text },
    question: { position: 'absolute', top: space.sm, bottom: 0, left: 0, right: 0, gap: space.md },
    choices: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignContent: 'center', justifyContent: 'center' },
    choiceLabel: {
      position: 'absolute',
      left: space.lg,
      right: space.sm,
      bottom: space.md,
      fontFamily: fonts.serifMedium,
      fontSize: 24,
      lineHeight: 28,
      letterSpacing: -0.5,
      color: ink.text,
    },
    rows: { flex: 1, minHeight: 0, justifyContent: 'space-evenly' },
    row: { flexDirection: 'row', alignItems: 'baseline', gap: space.lg },
    rowName: { flex: 1, fontFamily: fonts.serifMedium, fontSize: 23, lineHeight: 28, letterSpacing: -0.3, color: ink.text },
    rowCount: { fontFamily: fonts.serifMedium, fontSize: 23, lineHeight: 28, color: ink.text },
    worldTop: { height: WORLD_TOP - space.md - space.sm },
    worldBottom: { height: WORLD_BOTTOM - space.md, justifyContent: 'flex-end', gap: space.md },
    cities: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
    city: { flexShrink: 1, height: 36, paddingHorizontal: 13, borderRadius: radii.pill, justifyContent: 'center', backgroundColor: ink.shape },
    cityPicked: { backgroundColor: ink.text },
    cityName: { fontFamily: fonts.semibold, fontSize: 13.5, color: ink.text },
    cityNamePicked: { color: ink.bg },
    faces: { flexDirection: 'row', justifyContent: 'center', gap: space.md },
    face: { padding: 2, borderRadius: radii.pill, borderWidth: 2, borderColor: 'transparent' },
    facePicked: { borderColor: ink.pop },
    lovedRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
    heart: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: ink.text },
    overPhoto: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
    traits: { flex: 1, justifyContent: 'space-evenly' },
    traitsShort: { justifyContent: 'space-between' },
    trait: { gap: 6 },
    traitEnds: { flexDirection: 'row', justifyContent: 'space-between' },
    traitEnd: { fontFamily: fonts.medium, fontSize: 15, color: ink.soft },
    traitLean: { fontFamily: fonts.bold, color: ink.text },
    traitSide: { flexDirection: 'row', gap: 5 },
    traitRow: { height: KNOB, alignItems: 'center', justifyContent: 'center' },
    traitTrack: { position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 3, backgroundColor: ink.text, opacity: 0.2 },
    traitLine: { position: 'absolute', height: 6, backgroundColor: ink.pop },
    traitKnob: { width: KNOB, height: KNOB, borderRadius: KNOB / 2, borderWidth: 4, borderColor: ink.bg, backgroundColor: ink.pop },
    facts: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ink.soft, paddingTop: space.md, gap: space.sm },
    fact: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
    factLabel: { ...type.meta, width: 104, color: ink.soft },
    // Short labels leave more of the line for longer answers.
    factLabelTight: { width: 'auto', minWidth: 66 },
    factValueTight: { fontSize: 17, lineHeight: 22 },
    factValue: { flex: 1, fontFamily: fonts.serifMedium, fontSize: 19, lineHeight: 23, letterSpacing: -0.3, color: ink.text },
  });
}

/** The things on the slides that look the same whatever the slide's ink. */
const props = StyleSheet.create({
  lid: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '76%',
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
    backgroundColor: storyInks.teal.bg,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: space.md,
  },
  handle: { width: 44, height: 5, borderRadius: 3, backgroundColor: storyInks.teal.soft },
  // The photo clips itself, so what casts the shadow has to be around it.
  tile: { borderRadius: radii.xl, backgroundColor: storyInks.photo.bg },
  pinned: { position: 'absolute' },
  /** A photo print, white edge and all, standing over the city it's from. */
  print: { padding: 5, borderRadius: radii.lg, backgroundColor: storyProps.paper },
  caption: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.md },
  captionTitle: { fontFamily: fonts.serifMedium, fontSize: 25, lineHeight: 30, letterSpacing: -0.5, color: storyInks.photo.text },
  captionNote: { ...type.meta, color: storyInks.photo.soft },
  stacked: { position: 'absolute', top: 0, left: 0 },
  half: { position: 'absolute', overflow: 'hidden' },
  /** Catches the light along the cut, the way a fresh edge does. */
  cutEdge: { position: 'absolute', left: 0, right: 0, height: 2.5, backgroundColor: storyProps.paper },
  ask: { paddingHorizontal: gutter + 20 },
  // Dark enough for white words on a white plate.
  askVeil: { backgroundColor: storyProps.shadeMiddle },
  found: { paddingHorizontal: gutter, gap: space.xs },
  blade: { position: 'absolute', left: 0, height: 4 },
  flash: { backgroundColor: storyInks.photo.text },
});
