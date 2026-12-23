import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { Bump, Burst, Land } from '@/components/tutorial/motion';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useContentWidth } from '@/components/ui/Screen';
import { Backdrop, Bites, BITES_TO_FINISH, lifted, Photo, Shade } from '@/components/wrapped/art';
import { FinalCard, type CardDesign } from '@/components/wrapped/FinalCards';
import { fonts, gutter, maxContentWidth, radii, space, storyInks, storyProps, type, type StoryInk } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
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
  taste: storyInks.butter,
  people: storyInks.cream,
  loved: storyInks.photo,
  photos: storyInks.night,
  personality: storyInks.tomato,
  traits: storyInks.teal,
  card: storyInks.photo,
};

/** What each slide asks you to try, until you have. Slides without one have nothing hidden. */
export const SLIDE_HINT: Partial<Record<StorySlide, string>> = {
  cover: 'tap to lift the lid',
  plates: 'drag your plates around',
  months: 'tap a month',
  meal: 'take a guess',
  spots: 'tap a spot',
  taste: 'tap to take a bite',
  people: 'tap a foodie',
  loved: 'tap the heart',
  photos: 'swipe through your plates',
  personality: 'tap to open it up',
};

/** Slides that hold something back until it's touched. They wait for that instead of moving on by themselves. */
export const SLIDE_WAITS: StorySlide[] = ['cover', 'meal', 'personality'];

export type SlideProps = {
  story: YearStory;
  year: string;
  soFar: boolean;
  name: string;
  /** The slide's own surprise is out: the lid is off, the guess is made, the photo is pulled apart. */
  revealed: boolean;
  /** Tells the story this slide was touched, which reveals it and gives it more time on screen. */
  onTouch: () => void;
  /** Something is being dragged, or was just let go. */
  onDrag: (dragging: boolean) => void;
  card: CardDesign;
  /** Being shared, so there are no controls to leave room for. */
  framed: boolean;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const mealName = (meal: string) => (meal === 'late night grubby' ? 'late night' : meal);
/** Each part of a slide lands a beat after the one before it. Reanimated skips this when motion is reduced. */
const rise = (step: number) => FadeInDown.delay(140 + step * 130).duration(480);

/** One full-screen page of the yearly wrapped. Everything in it is part of the picture when the slide is shared. */
export function StorySlideView({ slide, ...props }: SlideProps & { slide: StorySlide }) {
  const Body = BODIES[slide];
  return <Body {...props} />;
}

/** A slide's color, whatever fills the screen behind it, and the brand line over its content. */
function Page({ name, year, framed, back, children }: Pick<SlideProps, 'year' | 'framed'> & { name: StorySlide; back?: ReactNode; children?: ReactNode }) {
  const styles = useInkStyles(SLIDE_INK[name]);
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      {back}
      <View style={[styles.page, { paddingTop: insets.top + CHROME_TOP, paddingBottom: slideBottom(name, insets.bottom, framed) }]}>
        <Text style={styles.brand}>
          good eats<Text style={styles.pop}>.</Text> <Text style={styles.brandYear}>{year} wrapped</Text>
        </Text>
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
  useEffect(() => {
    lid.value = revealed ? withTiming(1, { duration: 620, easing: Easing.inOut(Easing.cubic) }) : 0;
  }, [revealed, lid]);
  const lifting = useAnimatedStyle(() => ({ transform: [{ translateY: -lid.value * height }] }));
  const settling = useAnimatedStyle(() => ({ transform: [{ scale: 1.14 - lid.value * 0.14 }] }));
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
          <Animated.View entering={rise(3)} style={styles.atBottom}>
            {words}
          </Animated.View>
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
  const shown = useCountUp(recap.plates);
  const room = useSlideRoom('plates', false);
  const seats = stack.length > 3 ? SEATS.slice(0, stack.length) : [SEATS[0], SEATS[5], SEATS[1]].slice(0, stack.length);
  return (
    <Page {...slide} name="plates">
      <View pointerEvents="none" style={styles.center}>
        <Text style={styles.giant} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`${recap.plates}`}>
          {shown.toLocaleString()}
        </Text>
        <Animated.Text entering={rise(1)} style={styles.headline}>
          {recap.plates === 1 ? 'plate' : 'plates'}
        </Animated.Text>
        <Animated.Text entering={rise(3)} style={[styles.note, styles.centered]}>
          over {plural(recap.days, 'day')}
          {recap.spots ? ` at ${plural(recap.spots, 'spot')}` : ''}
        </Animated.Text>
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
              <Land delay={260 + i * 110} dy={-90} from={0.7}>
                <Draggable onTouch={slide.onTouch} onDrag={slide.onDrag}>
                  <View style={[props.tile, lifted]}>
                    <Photo photo={stack[i]} ink={SLIDE_INK.plates} style={{ width: size, height: size, borderRadius: radii.xl }} />
                  </View>
                </Draggable>
              </Land>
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
      up.value = withSpring(1);
      scheduleOnRN(pick);
    },
    onUpdate: (e) => {
      x.value = fromX.value + e.translationX;
      y.value = fromY.value + e.translationY;
    },
    onDeactivate: (e) => {
      // It slides on a little, the way a print does on a table.
      x.value = withSpring(x.value + e.velocityX * 0.06, { damping: 16 });
      y.value = withSpring(y.value + e.velocityY * 0.06, { damping: 16 });
      up.value = withSpring(0);
      scheduleOnRN(buzz.soft);
    },
    onFinalize: () => {
      scheduleOnRN(onDrag, false);
    },
  });
  const moving = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: 1 + up.value * 0.1 }, { rotate: `${x.value * 0.12}deg` }],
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
      <Photo
        key={picked}
        photo={photo}
        ink={ink}
        style={[styles.hero, { height: room.height * (recap.months.length > 8 ? 0.36 : 0.44) }, !photo && { backgroundColor: ink.bg }]}
      >
        {photo ? <Shade height="70%" /> : null}
        <Text style={[styles.headline, styles.onHero, { color: ink.text }]}>
          <Text style={{ color: ink.pop }}>{month.name}</Text>
          {picked === top ? '\nwas your hungriest month' : `\n${plural(month.count, 'plate')}`}
        </Text>
      </Photo>
      <View style={styles.bars}>
        {recap.months.map((entry, i) => (
          <Animated.View key={entry.name} entering={FadeIn.delay(200 + i * 60).duration(300)} style={styles.barSlot}>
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
                <Photo
                  photo={months[i]}
                  small
                  ink={SLIDE_INK.months}
                  style={[
                    styles.bar,
                    { width: `${Math.max(12, (entry.count / most) * 100)}%` },
                    !months[i] && { backgroundColor: storyInks.teal.bg },
                    i !== picked && styles.barResting,
                  ]}
                />
              </View>
              <Text style={styles.barCount}>{entry.count}</Text>
            </PressableScale>
          </Animated.View>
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
  if (!revealed) {
    const width = (room.width - space.md) / 2;
    const height = Math.min(width * 1.25, (room.height - 110) / 2);
    return (
      <Page {...slide} name="meal">
        <Animated.Text entering={rise(0)} style={styles.headline}>
          which meal did you post the most?
        </Animated.Text>
        <View style={styles.choices}>
          {recap.mealChoices.map((meal, i) => (
            <Land key={meal} delay={220 + i * 90}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={mealName(meal)}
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
            </Land>
          ))}
        </View>
      </Page>
    );
  }
  const right = guess === top.meal;
  return (
    <Page {...slide} name="meal" back={<Backdrop photo={meals[top.meal]} />}>
      <View style={styles.middle}>
        <Burst run={right ? 1 : 0} emoji={['🎉', '✨', '🎉', '✨', '🎉', '✨']} reach={room.width * 0.5} />
      </View>
      <View style={styles.words}>
        <Text style={styles.lead}>{guess ? (right ? 'you know yourself. it’s' : 'close, but it’s') : 'your meal of the year'}</Text>
        <BigWords ink={SLIDE_INK.meal} step={0} pop text={mealName(top.meal)} />
        <Animated.Text entering={rise(2)} style={styles.note}>
          {Math.round((top.count / recap.plates) * 100)}% of your plates
          {recap.topWeekday ? `, and you eat biggest on ${recap.topWeekday.day}` : ''}.
        </Animated.Text>
      </View>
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
    <Page {...slide} name="spots" back={photo ? <Backdrop key={picked} photo={photo} blurred /> : null}>
      <Animated.Text entering={rise(0)} style={styles.headline}>
        {shown.length === 1 ? 'your spot' : 'your top spots'}
      </Animated.Text>
      {photo ? (
        <Land key={picked} dy={16} from={0.96}>
          <Photo photo={photo} ink={SLIDE_INK.spots} style={[styles.hero, { height: room.height * 0.4 }]} />
        </Land>
      ) : null}
      <View style={styles.rows}>
        {shown.map((spot, i) => (
          <Animated.View key={spot.key} entering={rise(1 + shown.length - i)}>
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
          </Animated.View>
        ))}
      </View>
      {recap.newSpots ? (
        <Text style={styles.note}>
          {recap.newSpots === recap.spots && recap.spots > 1 ? 'every one of them new this year' : `${plural(recap.newSpots, 'new spot')} this year`}
        </Text>
      ) : null}
    </Page>
  );
}

/** Your favorite food, there to be eaten. */
function Taste(slide: SlideProps) {
  const { recap, taste } = slide.story;
  const ink = SLIDE_INK.taste;
  const styles = useInkStyles(ink);
  const room = useSlideRoom('taste', false);
  const [bites, setBites] = useState(0);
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
            } else {
              buzz.pop();
              setBites(bites + 1);
            }
            slide.onTouch();
          }}
        >
          <Photo
            photo={taste}
            ink={storyInks.tomato}
            word={(first ?? dish)?.name.toLowerCase()}
            style={[{ width: size, height: size, borderRadius: 28 }, !taste && { backgroundColor: storyInks.tomato.bg }]}
          />
          <Bites size={size} bites={bites} color={ink.bg} />
          {done ? (
            <View style={styles.overPhoto}>
              <Text style={styles.headline}>seconds?</Text>
            </View>
          ) : null}
        </PressableScale>
      </View>
      <View style={styles.words}>
        <Animated.Text entering={rise(0)} style={styles.lead}>
          {first ? 'you kept craving' : 'your go-to order'}
        </Animated.Text>
        <BigWords ink={ink} step={1} pop text={(first ?? dish)?.name.toLowerCase() ?? ''} />
        {rest.length || dish ? (
          <Animated.Text entering={rise(3)} style={styles.note}>
            {rest.length ? `then ${rest.slice(0, 3).map((cuisine) => cuisine.name).join(', ')}.` : ''}
            {rest.length && first && dish ? ' ' : ''}
            {dish ? (first ? `go-to order: ${dish.name.toLowerCase()}, ${dish.count}×.` : `you had it ${dish.count} times.`) : ''}
          </Animated.Text>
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
      <Animated.Text entering={rise(0)} style={styles.headline}>
        {guests.length === 1 ? 'your foodie of the year' : 'you saved them a seat'}
      </Animated.Text>
      <Animated.View entering={rise(1)} style={styles.flex}>
        <Photo key={picked} photo={photo} ink={ink} style={[styles.hero, styles.flex, !photo && { backgroundColor: ink.bg }]}>
          {photo ? <Shade height="50%" /> : null}
          <View style={styles.onHero}>
            <Text style={[styles.headline, { color: ink.text }]} numberOfLines={1}>
              {guest.name}
            </Text>
            <Text style={[styles.note, { color: ink.soft }]}>{plural(guest.count, 'meal')} together</Text>
          </View>
        </Photo>
      </Animated.View>
      <View style={styles.faces}>
        {guests.map((person, i) => (
          <Land key={person.name} delay={320 + i * 100} from={0.6}>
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
              style={[styles.face, i === picked && styles.facePicked]}
            >
              <Avatar name={person.name} path={faces[person.name]} size={face - 8} />
            </PressableScale>
          </Land>
        ))}
      </View>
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
      <Animated.Text entering={rise(0)} style={styles.headline}>
        your most loved plate
      </Animated.Text>
      <View style={styles.middle}>
        <Burst run={run} emoji={['❤️', '😍', '🔥', '😋', '❤️', '🤤', '🔥', '😍']} reach={room.width * 0.5} />
      </View>
      <Animated.View entering={rise(1)} style={styles.lovedRow}>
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
      </Animated.View>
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
      <Animated.Text entering={rise(0)} style={styles.headline}>
        your year, plate by plate
      </Animated.Text>
      <Animated.View entering={rise(1)} style={styles.middle}>
        <View style={{ width, height }}>
          {[2, 1, 0].map((depth) => {
            const at = gone + depth;
            const photo = stack[at % stack.length];
            return (
              <Tossable key={at} photo={photo} width={width} height={height} depth={depth} onToss={toss} onTouch={slide.onTouch} onDrag={slide.onDrag} />
            );
          })}
        </View>
      </Animated.View>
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
  const place = useSharedValue(depth);
  useEffect(() => {
    place.value = withSpring(depth, { damping: 18 });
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
        x.value = withSpring(0);
        y.value = withSpring(0);
        return;
      }
      scheduleOnRN(buzz.tap);
      const angle = Math.atan2(e.translationY, e.translationX);
      y.value = withTiming(Math.sin(angle) * width * 1.8, { duration: 220 });
      x.value = withTiming(Math.cos(angle) * width * 1.8, { duration: 220 }, () => scheduleOnRN(onToss));
    },
    onFinalize: () => {
      scheduleOnRN(onDrag, false);
    },
  });
  const moving = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value + place.value * 6 },
      { rotate: `${interpolate(place.value, [0, 1, 2], TILTS) + x.value * 0.05}deg` },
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

/** A plate that pulls apart down the middle, with your food personality inside. */
function Personality(slide: SlideProps) {
  const { story, year, revealed, onTouch } = slide;
  const { recap, cover, stack } = story;
  const styles = useInkStyles(SLIDE_INK.personality);
  const room = useSlideRoom('personality', false);
  const width = Math.min(room.width * 0.86, (room.height - 90) * 0.8);
  const height = width * 1.2;
  const open = useSharedValue(revealed ? 1 : 0);
  const wobble = useSharedValue(0);
  const still = useReducedMotion();
  useEffect(() => {
    open.value = revealed ? withSpring(1, { damping: 13, stiffness: 110 }) : 0;
  }, [revealed, open]);
  useEffect(() => {
    if (revealed || still) return;
    // A little shake now and then says it can be opened.
    const shake = () => {
      wobble.value = withSequence(...[2.5, -2.5, 1.5, -1.5, 0].map((to) => withTiming(to, { duration: 80 })));
    };
    const timer = setInterval(shake, 1900);
    return () => clearInterval(timer);
  }, [revealed, still, wobble]);
  const shaking = useAnimatedStyle(() => ({ transform: [{ rotate: `${wobble.value}deg` }] }));
  const left = useAnimatedStyle(() => ({ transform: [{ translateX: -open.value * width * 0.16 }, { rotate: `${-open.value * 9}deg` }] }));
  const right = useAnimatedStyle(() => ({ transform: [{ translateX: open.value * width * 0.16 }, { rotate: `${open.value * 9}deg` }] }));
  if (!recap.personality) return null;
  const { title, line, words } = recap.personality;
  // Not the plate that opened the story, when there's another.
  const photo = stack.findLast((item) => item.url !== cover?.url) ?? cover;
  const half = (side: 'left' | 'right') => (
    <Animated.View style={[props.half, { [side]: 0, width: width / 2 }, side === 'left' ? left : right]}>
      <Photo
        photo={photo}
        ink={storyInks.teal}
        style={[{ position: 'absolute', [side]: 0, width, height, borderRadius: 28 }, !photo && { backgroundColor: storyInks.teal.bg }]}
      />
    </Animated.View>
  );
  return (
    <Page {...slide} name="personality">
      <Animated.Text entering={rise(0)} style={[styles.headline, styles.centered]}>
        your {year} food personality
      </Animated.Text>
      <View style={styles.middle}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={revealed ? title : 'open your food personality'}
          disabled={revealed}
          pressedScale={0.96}
          onPress={() => {
            buzz.knock();
            onTouch();
          }}
        >
          <Animated.View style={[{ width, height }, shaking]}>
            {half('left')}
            {half('right')}
          </Animated.View>
        </PressableScale>
        {revealed ? (
          <View pointerEvents="none" style={styles.overPhoto}>
            <Land delay={120} dy={0} from={0.4}>
              <View style={[props.slip, lifted, { width: room.width }]}>
                <Text style={props.slipTitle} numberOfLines={1} adjustsFontSizeToFit>
                  {title}
                </Text>
                <Text style={props.slipLine}>{line}</Text>
                <Text style={props.slipWords}>{words.join(' · ')}</Text>
              </View>
            </Land>
          </View>
        ) : null}
      </View>
    </Page>
  );
}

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
      <Animated.Text entering={rise(0)} style={[styles.headline, short && styles.headlineShort]}>
        what makes you <Text style={styles.pop}>{title}</Text>
      </Animated.Text>
      <View style={[styles.traits, short && styles.traitsShort]}>
        {recap.traits.map((trait, i) => (
          <Animated.View key={trait.right} entering={rise(1 + i)}>
            <TraitScale trait={trait} ink={SLIDE_INK.traits} delay={400 + i * 130} />
          </Animated.View>
        ))}
      </View>
      <Animated.View entering={rise(6)} style={styles.facts}>
        {facts.map(([label, value]) => (
          <View key={label} style={styles.fact}>
            <Text style={styles.factLabel}>{label}</Text>
            <Text style={[styles.factValue, short && styles.factShort]} numberOfLines={2}>
              {value}
            </Text>
          </View>
        ))}
      </Animated.View>
    </Page>
  );
}

function TraitScale({ trait, ink, delay }: { trait: YearStory['recap']['traits'][number]; ink: StoryInk; delay: number }) {
  const styles = useInkStyles(ink);
  const lean = traitLean(trait);
  const at = useSharedValue(0.5);
  useEffect(() => {
    const timer = setTimeout(() => {
      at.value = withSpring(trait.value, { damping: 15 });
    }, delay);
    return () => clearTimeout(timer);
  }, [trait.value, delay, at]);
  const sliding = useAnimatedStyle(() => ({ left: `${Math.max(0, Math.min(1, at.value)) * 100}%` }));
  return (
    <View style={styles.trait} accessible accessibilityLabel={`${lean.percent}% ${lean.side}`}>
      <View style={styles.traitEnds}>
        <Text style={[styles.traitEnd, lean.side === trait.left && styles.traitLean]}>
          {lean.side === trait.left ? `${lean.percent}% ` : ''}
          {trait.left}
        </Text>
        <Text style={[styles.traitEnd, lean.side === trait.right && styles.traitLean]}>
          {lean.side === trait.right ? `${lean.percent}% ` : ''}
          {trait.right}
        </Text>
      </View>
      <View style={styles.traitTrack}>
        <View style={styles.traitRail}>
          <Animated.View style={[styles.traitKnob, sliding]} />
        </View>
      </View>
    </View>
  );
}

/** The closing card, in the design picked from the row under it. */
function ClosingCard(slide: SlideProps) {
  const { story, year, name, card, framed } = slide;
  const styles = useInkStyles(SLIDE_INK.card);
  const room = useSlideRoom('card', framed);
  return (
    <Page {...slide} name="card" back={<Backdrop photo={story.cover} blurred />}>
      <View style={styles.middle}>
        <Land key={card} dy={26} from={0.94}>
          <FinalCard design={card} story={story} year={year} name={name} room={{ width: room.width, height: room.height - 20 }} />
        </Land>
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
  taste: Taste,
  people: People,
  loved: Loved,
  photos: Photos,
  personality: Personality,
  traits: Traits,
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
    <Animated.Text
      entering={rise(step)}
      numberOfLines={2}
      style={[styles.big, { fontSize: size, lineHeight: size * 1.06, letterSpacing: -size * 0.035 }, pop && styles.pop]}
    >
      {text}
    </Animated.Text>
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
    barResting: { opacity: 0.55 },
    barCount: { ...type.label, minWidth: 26, textAlign: 'right', color: ink.text },
    choices: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignContent: 'center', justifyContent: 'center' },
    choiceLabel: { position: 'absolute', left: space.lg, right: space.sm, bottom: space.md, fontFamily: fonts.serifMedium, fontSize: 24, lineHeight: 28, letterSpacing: -0.5, color: ink.text },
    rows: { flex: 1, minHeight: 0, justifyContent: 'space-evenly' },
    row: { flexDirection: 'row', alignItems: 'baseline', gap: space.lg },
    rowName: { flex: 1, fontFamily: fonts.serifMedium, fontSize: 23, lineHeight: 28, letterSpacing: -0.3, color: ink.text },
    rowCount: { fontFamily: fonts.serifMedium, fontSize: 23, lineHeight: 28, color: ink.text },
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
    traitTrack: { height: 16, borderRadius: 8, backgroundColor: ink.shape, borderWidth: StyleSheet.hairlineWidth, borderColor: ink.soft, paddingHorizontal: 10 },
    traitRail: { flex: 1 },
    traitKnob: { position: 'absolute', top: -5, marginLeft: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: ink.pop },
    facts: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ink.soft, paddingTop: space.md, gap: space.sm },
    fact: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
    factLabel: { ...type.meta, width: 104, color: ink.soft },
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
  caption: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.md },
  captionTitle: { fontFamily: fonts.serifMedium, fontSize: 25, lineHeight: 30, letterSpacing: -0.5, color: storyInks.photo.text },
  captionNote: { ...type.meta, color: storyInks.photo.soft },
  stacked: { position: 'absolute', top: 0, left: 0 },
  half: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden' },
  slip: { paddingVertical: space.xl, paddingHorizontal: space.lg, borderRadius: radii.xl, backgroundColor: storyProps.paper, alignItems: 'center', gap: space.xs },
  slipTitle: { fontFamily: fonts.serifMedium, fontSize: 42, lineHeight: 48, letterSpacing: -1.2, color: storyInks.tomato.bg },
  slipLine: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22, textAlign: 'center', color: storyProps.paperInk },
  slipWords: { ...type.label, marginTop: space.xs, textAlign: 'center', color: storyProps.paperSoft },
});
