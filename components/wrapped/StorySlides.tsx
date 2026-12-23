import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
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
import { PressableScale } from '@/components/ui/PressableScale';
import { useContentWidth } from '@/components/ui/Screen';
import { BITES_TO_FINISH, Cloth, Dish, lifted, PhotoPlate, Plated, Tableware } from '@/components/wrapped/art';
import { FinalCard, type CardDesign } from '@/components/wrapped/FinalCards';
import { fonts, gutter, maxContentWidth, radii, space, storyInks, storyProps, type, type StoryInk } from '@/constants/theme';
import { foodArt, mealArt, type FoodArt } from '@/lib/foodArt';
import { buzz } from '@/lib/haptics';
import { signedSource } from '@/lib/imageSource';
import { shortDate } from '@/lib/meals';
import { traitLean, type StorySlide } from '@/lib/recap';
import { spotKind } from '@/lib/spotKind';
import type { StoryPhoto, YearStory } from '@/lib/wrapped';

/** Room the story's own controls need above and below a slide. */
const CHROME_TOP = 28;
export const CHROME_BOTTOM = 96;
/** The closing slide also has the row of card designs. */
export const CARD_CHROME_BOTTOM = 128;
/** By now every slide's entrance or reveal has finished, so a picture of it is complete. */
export const SLIDE_SETTLED_MS = 1800;

export const SLIDE_INK: Record<StorySlide, StoryInk> = {
  cover: storyInks.teal,
  plates: storyInks.tomato,
  months: storyInks.cream,
  meal: storyInks.teal,
  spots: storyInks.night,
  taste: storyInks.butter,
  people: storyInks.cream,
  loved: storyInks.tomato,
  photos: storyInks.night,
  personality: storyInks.butter,
  traits: storyInks.teal,
  card: storyInks.cream,
};

/** What each slide asks you to try, until you have. Slides without one have nothing hidden. */
export const SLIDE_HINT: Partial<Record<StorySlide, string>> = {
  cover: 'tap to lift the lid',
  plates: 'drag the plates around',
  months: 'tap a month',
  meal: 'take a guess',
  spots: 'tap a spot',
  taste: 'tap to take a bite',
  people: 'tap a seat',
  loved: 'tap to show it some love',
  photos: 'swipe through your plates',
  personality: 'crack it open',
};

/** Slides that hold something back until it's touched. They wait for that instead of moving on by themselves. */
export const SLIDE_WAITS: StorySlide[] = ['cover', 'meal', 'personality'];

export type SlideProps = {
  story: YearStory;
  year: string;
  soFar: boolean;
  name: string;
  /** The slide's own surprise is out: the lid is off, the guess is made, the cookie is cracked. */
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
  const ink = SLIDE_INK[slide];
  const styles = useInkStyles(ink);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const Body = BODIES[slide];
  return (
    <View style={styles.root}>
      {CLOTH[slide] ? <Cloth ink={ink} width={width} height={height} stripes={CLOTH[slide] === 'stripes'} /> : null}
      <View
        style={[styles.page, { paddingTop: insets.top + CHROME_TOP, paddingBottom: slideBottom(slide, insets.bottom, props.framed) }]}
      >
        <Text style={styles.brand}>
          good eats<Text style={styles.pop}>.</Text> <Text style={styles.brandYear}>{props.year} wrapped</Text>
        </Text>
        <Body {...props} />
      </View>
    </View>
  );
}

const CLOTH: Partial<Record<StorySlide, 'gingham' | 'stripes'>> = {
  cover: 'gingham',
  plates: 'gingham',
  meal: 'stripes',
  taste: 'gingham',
  loved: 'stripes',
  personality: 'stripes',
  card: 'gingham',
};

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

/** Dinner is served: the year's best plate, under a lid. */
function Cover({ story: { cover, recap }, year, soFar, name, revealed, onTouch }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.cover);
  const { width } = useWindowDimensions();
  const room = useSlideRoom('cover', false);
  const size = Math.min(width * 0.86, room.height - 200, 420);
  const lid = useSharedValue(revealed ? 1 : 0);
  useEffect(() => {
    lid.value = revealed ? withTiming(1, { duration: 620 }) : 0;
  }, [revealed, lid]);
  const lifting = useAnimatedStyle(() => ({
    opacity: interpolate(lid.value, [0, 0.55, 1], [1, 1, 0]),
    transform: [
      { translateX: lid.value * size * 0.75 },
      { translateY: lid.value * -size * 0.7 },
      { rotate: `${lid.value * 24}deg` },
      { scale: 1 + lid.value * 0.22 },
    ],
  }));
  const setting = size * 0.62;
  return (
    <View style={styles.fill}>
      <View style={styles.middle}>
        <Tableware kind="fork" size={setting} style={{ position: 'absolute', left: -setting * 0.4 }} />
        <Tableware kind="knife" size={setting} style={{ position: 'absolute', right: -setting * 0.4 }} />
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={revealed ? 'your plate' : 'lift the lid'}
          pressedScale={0.97}
          onPress={() => {
            if (!revealed) buzz.celebrate();
            else buzz.soft();
            onTouch();
          }}
        >
          <Bump run={revealed ? 1 : 0}>
            {cover ? <PhotoPlate url={cover} size={size} /> : <Dish art={favoriteArt(recap)} size={size} />}
          </Bump>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, lifting]}>
            <Tableware kind="cloche" size={size} />
          </Animated.View>
        </PressableScale>
      </View>
      <View>
        <Animated.Text entering={rise(0)} style={styles.lead}>
          {name ? `${name}, ` : ''}
          {soFar ? 'your year so far is served' : 'your year is served'}
        </Animated.Text>
        <Animated.Text entering={rise(1)} style={styles.giant} numberOfLines={1} adjustsFontSizeToFit>
          {year}
        </Animated.Text>
      </View>
    </View>
  );
}

function favoriteArt(recap: YearStory['recap']): FoodArt {
  const [top] = recap.topCuisines;
  return foodArt(top ? top.name : recap.topDish ? spotKind({ name: recap.topDish.name }).label : null);
}

/** Where the plates start, as shares of the slide's room, with their size as a share of its width. */
const SEATS: [x: number, y: number, size: number][] = [
  [0.1, 0.1, 0.42],
  [0.68, 0.08, 0.36],
  [0.98, 0.3, 0.38],
  [0.0, 0.72, 0.38],
  [0.44, 0.87, 0.4],
  [0.95, 0.76, 0.42],
];

/** The table, covered in this year's plates. Each one can be dragged. */
function Plates({ story: { recap, stack }, onTouch, onDrag }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.plates);
  const shown = useCountUp(recap.plates);
  const room = useSlideRoom('plates', false);
  const art = favoriteArt(recap);
  // At least three on the table; drawings fill in for someone with only a plate or two.
  const seats = stack.length > 3 ? SEATS.slice(0, stack.length) : [SEATS[0], SEATS[2], SEATS[4]];
  return (
    <View style={styles.fill}>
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
        {seats.map(([x, y, share], i) => {
          const size = Math.min(room.width * share, room.height * 0.27);
          const photo = stack[i];
          return (
            <View key={i} pointerEvents="box-none" style={{ position: 'absolute', left: x * room.width - size / 2, top: Math.min(y * room.height - size / 2 + 24, room.height - size - 8) }}>
              <Land delay={260 + i * 110} dy={-90} from={0.7}>
                <Draggable onTouch={onTouch} onDrag={onDrag}>
                  {photo ? <PhotoPlate url={photo.url} size={size} /> : <Dish art={i % 2 ? 'pizza' : art} size={size} />}
                </Draggable>
              </Land>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Something on the table you can pick up and put down anywhere. */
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
      // It slides on a little, the way a plate does on a cloth.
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

/** Months as loaves: the more plates, the longer the bread. */
function Months({ story: { recap, monthPhotos }, onTouch }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.months);
  const most = Math.max(...recap.months.map((month) => month.count));
  const top = recap.months.findIndex((month) => month.count === most);
  const [picked, setPicked] = useState(top);
  const month = recap.months[picked];
  const photo = monthPhotos[picked];
  return (
    <View style={styles.fill}>
      <View style={styles.monthTop}>
        <View style={styles.flex}>
          <Text style={styles.headline}>
            <Text style={styles.pop}>{month.name}</Text>
            {picked === top ? '\nwas your hungriest month' : `\n${plural(month.count, 'plate')}`}
          </Text>
        </View>
        <Land key={picked} dy={-24}>
          {photo ? <PhotoPlate url={photo} size={104} /> : <Dish art={favoriteArt(recap)} size={104} />}
        </Land>
      </View>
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
                onTouch();
              }}
              style={styles.barRow}
            >
              <Text style={[styles.barLabel, i === picked && styles.barPicked]}>{entry.name.slice(0, 3)}</Text>
              <View style={styles.barTrack}>
                <Loaf share={entry.count / most} baked={i === picked} />
              </View>
              <Text style={styles.barCount}>{entry.count}</Text>
            </PressableScale>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function Loaf({ share, baked }: { share: number; baked: boolean }) {
  const cuts = Math.max(1, Math.round(share * 7));
  return (
    <View style={[props.loaf, { width: `${Math.max(12, share * 100)}%` }, baked && props.loafBaked]}>
      {Array.from({ length: cuts }, (_, i) => (
        <View key={i} style={[props.cut, !baked && props.cutPale]} />
      ))}
    </View>
  );
}

/** Guess which meal you ate most before it tells you. */
function Meal({ story: { recap }, revealed, onTouch }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.meal);
  const room = useSlideRoom('meal', false);
  const [guess, setGuess] = useState<string | null>(null);
  const top = recap.topMeal;
  if (!top) return null;
  const size = Math.min((room.width - space.lg) / 2, (room.height - 150) / 2 - 26);
  if (!revealed) {
    return (
      <View style={styles.fill}>
        <Animated.Text entering={rise(0)} style={styles.headline}>
          which meal did you post the most?
        </Animated.Text>
        <View style={styles.choices}>
          {recap.mealChoices.map((meal, i) => (
            <Land key={meal} delay={220 + i * 90}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={mealName(meal)}
                pressedScale={0.92}
                onPress={() => {
                  setGuess(meal);
                  if (meal === top.meal) buzz.celebrate();
                  else buzz.tap();
                  onTouch();
                }}
                style={{ width: size, alignItems: 'center' }}
              >
                <Dish art={mealArt(meal)} size={size} />
                <Text style={styles.choiceLabel}>{mealName(meal)}</Text>
              </PressableScale>
            </Land>
          ))}
        </View>
      </View>
    );
  }
  const plate = Math.min(room.width * 0.86, room.height - 230);
  const right = guess === top.meal;
  return (
    <View style={styles.fill}>
      <View style={styles.middle}>
        <Land dy={0} from={0.5}>
          <Dish art={mealArt(top.meal)} size={plate} />
        </Land>
        <Burst run={right ? 1 : 0} emoji={['🎉', '✨', '🍽️', '🎉', '✨', '🍽️']} reach={plate * 0.6} />
      </View>
      <View style={styles.words}>
        <Text style={styles.lead}>{guess ? (right ? 'you know yourself. it’s' : 'close, but it’s') : 'your meal of the year'}</Text>
        <BigWords ink={SLIDE_INK.meal} step={0} pop text={mealName(top.meal)} />
        <Animated.Text entering={rise(2)} style={styles.note}>
          {Math.round((top.count / recap.plates) * 100)}% of your plates
          {recap.topWeekday ? `, and you eat biggest on ${recap.topWeekday.day}` : ''}.
        </Animated.Text>
      </View>
    </View>
  );
}

/** The house specials, in chalk. */
function Spots({ story: { recap, spotPhotos }, onTouch }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.spots);
  const short = useWindowDimensions().height < 620;
  const shown = short ? recap.topSpots.slice(0, 3) : recap.topSpots;
  const [picked, setPicked] = useState(0);
  const spot = shown[picked];
  const photo = spotPhotos[picked];
  return (
    <View style={styles.fill}>
      <Animated.View entering={rise(0)} style={[props.board, lifted]}>
        <Text style={props.boardTitle}>{shown.length === 1 ? 'your spot' : 'your top spots'}</Text>
        <View style={props.boardRule} />
        <View style={styles.boardRows}>
          {shown.map((item, i) => (
            <Animated.View key={item.key} entering={rise(1 + shown.length - i)}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`${i + 1}, ${item.name.toLowerCase()}, ${plural(item.count, 'plate')}`}
                accessibilityState={{ selected: i === picked }}
                pressedScale={0.98}
                onPress={() => {
                  buzz.tick();
                  setPicked(i);
                  onTouch();
                }}
                style={props.boardRow}
              >
                <Text style={[props.boardName, i === picked && props.boardPicked]} numberOfLines={1}>
                  {item.name.toLowerCase()}
                </Text>
                <View style={props.boardDots} />
                <Text style={[props.boardCount, i === picked && props.boardPicked]}>{item.count}</Text>
              </PressableScale>
            </Animated.View>
          ))}
        </View>
        {recap.newSpots ? (
          <Text style={props.boardNote}>
            {recap.newSpots === recap.spots && recap.spots > 1 ? 'every one of them new this year' : `${plural(recap.newSpots, 'new spot')} this year`}
          </Text>
        ) : null}
        <View pointerEvents="none" style={props.boardPlate}>
          <Land key={picked} dy={30} from={0.7}>
            {photo ? (
              <PhotoPlate url={photo} size={short ? 110 : 150} />
            ) : (
              <Dish art={foodArt(spotKind({ name: spot.name }).label)} size={short ? 110 : 150} />
            )}
          </Land>
        </View>
      </Animated.View>
    </View>
  );
}

/** Your favorite food, there to be eaten. */
function Taste({ story: { recap }, onTouch }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.taste);
  const room = useSlideRoom('taste', false);
  const [bites, setBites] = useState(0);
  const [first, ...rest] = recap.topCuisines;
  const dish = recap.topDish;
  const art = favoriteArt(recap);
  const size = Math.min(room.width, room.height - 220);
  const done = bites >= BITES_TO_FINISH;
  return (
    <View style={styles.fill}>
      <View style={styles.middle}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={done ? 'have seconds' : 'take a bite'}
          pressedScale={0.96}
          onPress={() => {
            if (done) {
              buzz.success();
              setBites(0);
            } else {
              buzz.pop();
              setBites(bites + 1);
            }
            onTouch();
          }}
        >
          <Bump run={bites}>
            <Dish art={art} size={size} bites={bites} />
          </Bump>
          {done ? (
            <View pointerEvents="none" style={styles.overDish}>
              <Text style={styles.clean}>seconds?</Text>
            </View>
          ) : null}
        </PressableScale>
      </View>
      <View style={styles.words}>
        <Animated.Text entering={rise(0)} style={styles.lead}>
          {first ? 'you kept craving' : 'your go-to order'}
        </Animated.Text>
        <BigWords ink={SLIDE_INK.taste} step={1} pop text={(first ?? dish)?.name.toLowerCase() ?? ''} />
        {rest.length || dish ? (
          <Animated.Text entering={rise(3)} style={styles.note}>
            {rest.length ? `then ${rest.slice(0, 3).map((cuisine) => cuisine.name).join(', ')}.` : ''}
            {rest.length && first && dish ? ' ' : ''}
            {dish ? (first ? `go-to order: ${dish.name.toLowerCase()}, ${dish.count}×.` : `you had it ${dish.count} times.`) : ''}
          </Animated.Text>
        ) : null}
      </View>
    </View>
  );
}

/** Everyone you ate with, around one table. */
function People({ story: { recap, faces }, onTouch }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.people);
  const room = useSlideRoom('people', false);
  const guests = recap.topCompanions;
  const [picked, setPicked] = useState(0);
  const size = Math.min(room.width, room.height - 110);
  const seat = size * 0.29;
  const ring = size / 2 - seat * 0.52;
  const guest = guests[picked];
  return (
    <View style={styles.fill}>
      <Animated.Text entering={rise(0)} style={styles.headline}>
        {guests.length === 1 ? 'your foodie of the year' : 'you saved them a seat'}
      </Animated.Text>
      <View style={styles.middle}>
        <Animated.View entering={rise(1)} style={{ width: size, height: size }}>
          <View style={[props.table, lifted, { width: size, height: size, borderRadius: size / 2 }]}>
            {[0.86, 0.62, 0.38].map((share) => (
              <View key={share} style={[props.grain, { width: size * share, height: size * share, borderRadius: size }]} />
            ))}
            <View style={{ width: size * 0.42, alignItems: 'center' }}>
              <Text style={props.tableName} numberOfLines={2} adjustsFontSizeToFit>
                {guest.name}
              </Text>
              <Text style={props.tableCount}>{plural(guest.count, 'meal')}</Text>
            </View>
          </View>
          {guests.map((person, i) => {
            const angle = (i / guests.length) * Math.PI * 2 - Math.PI / 2;
            return (
              <View
                key={person.name}
                style={{
                  position: 'absolute',
                  left: size / 2 + Math.cos(angle) * ring - seat / 2,
                  top: size / 2 + Math.sin(angle) * ring - seat / 2,
                }}
              >
                <Land delay={320 + i * 100} from={0.6}>
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={`${person.name}, ${plural(person.count, 'meal')} together`}
                    accessibilityState={{ selected: i === picked }}
                    pressedScale={0.9}
                    onPress={() => {
                      buzz.pop();
                      setPicked(i);
                      onTouch();
                    }}
                    style={i !== picked && styles.resting}
                  >
                    <Plated size={seat}>
                      <Avatar name={person.name} path={faces[person.name]} size={seat * 0.64} />
                    </Plated>
                  </PressableScale>
                </Land>
              </View>
            );
          })}
        </Animated.View>
      </View>
    </View>
  );
}

function Loved({ story: { loved }, onTouch }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.loved);
  const room = useSlideRoom('loved', false);
  const [run, setRun] = useState(0);
  if (!loved) return null;
  const width = Math.min(room.width - 16, (room.height - 90) * 0.76);
  return (
    <View style={styles.fill}>
      <Animated.Text entering={rise(0)} style={styles.headline}>
        your most loved plate
      </Animated.Text>
      <View style={styles.middle}>
        <Animated.View entering={rise(1)}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="show this plate some love"
            pressedScale={0.97}
            onPress={() => {
              buzz.pop();
              setRun(run + 1);
              onTouch();
            }}
            style={props.tilted}
          >
            <Print photo={loved} width={width} note={plural(loved.responses, 'reaction or comment', 'reactions & comments')} />
          </PressableScale>
        </Animated.View>
        <Burst run={run} emoji={['❤️', '😍', '🔥', '😋', '❤️', '🤤', '🔥', '😍']} reach={width * 0.7} />
      </View>
    </View>
  );
}

/** A photo print with its caption on the white border. */
function Print({ photo, width, note }: { photo: StoryPhoto; width: number; note?: string }) {
  return (
    <View style={[props.print, lifted, { width }]}>
      <Image source={signedSource(photo.url)} style={{ width: '100%', aspectRatio: 1 }} contentFit="cover" />
      <View style={props.printText}>
        <Text style={props.printTitle} numberOfLines={1}>
          {photo.caption?.toLowerCase() ?? shortDate(photo.day)}
        </Text>
        <Text style={props.printNote} numberOfLines={1}>
          {[photo.caption ? shortDate(photo.day) : null, note].filter(Boolean).join(' · ') || ' '}
        </Text>
      </View>
    </View>
  );
}

/** A stack of prints. Swipe the top one off and it goes to the bottom. */
function Photos({ story: { stack }, onTouch, onDrag }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.photos);
  const room = useSlideRoom('photos', false);
  const [gone, setGone] = useState(0);
  const width = Math.min(room.width - 36, (room.height - 100) * 0.76);
  const toss = () => {
    setGone(gone + 1);
    onTouch();
  };
  return (
    <View style={styles.fill}>
      <Animated.Text entering={rise(0)} style={styles.headline}>
        your year, plate by plate
      </Animated.Text>
      <Animated.View entering={rise(1)} style={styles.middle}>
        <View style={{ width, height: width * 1.27 }}>
          {[2, 1, 0].map((depth) => {
            const at = gone + depth;
            const photo = stack[at % stack.length];
            return <Tossable key={at} photo={photo} width={width} depth={depth} onToss={toss} onTouch={onTouch} onDrag={onDrag} />;
          })}
        </View>
      </Animated.View>
    </View>
  );
}

const TILTS = [-2.5, 3.5, -5];

function Tossable({
  photo,
  width,
  depth,
  onToss,
  onTouch,
  onDrag,
}: { photo: StoryPhoto; width: number; depth: number; onToss: () => void } & Pick<SlideProps, 'onTouch' | 'onDrag'>) {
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
          <Print photo={photo} width={width} />
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

/** A fortune cookie with your food personality inside. */
function Personality({ story: { recap }, year, revealed, onTouch }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.personality);
  const room = useSlideRoom('personality', false);
  const size = Math.min(room.width * 0.92, room.height * 0.55);
  const open = useSharedValue(revealed ? 1 : 0);
  const wobble = useSharedValue(0);
  const still = useReducedMotion();
  useEffect(() => {
    open.value = revealed ? withSpring(1, { damping: 12, stiffness: 120 }) : 0;
  }, [revealed, open]);
  useEffect(() => {
    if (revealed || still) return;
    // A little shake now and then says it can be cracked.
    const shake = () => {
      wobble.value = withSequence(...[5, -5, 3, -3, 0].map((to) => withTiming(to, { duration: 80 })));
    };
    const timer = setInterval(shake, 1900);
    return () => clearInterval(timer);
  }, [revealed, still, wobble]);
  const shaking = useAnimatedStyle(() => ({ transform: [{ rotate: `${wobble.value}deg` }] }));
  const left = useAnimatedStyle(() => ({
    transform: [{ translateX: -open.value * size * 0.2 }, { translateY: open.value * size * 0.06 }, { rotate: `${-open.value * 20}deg` }],
  }));
  const right = useAnimatedStyle(() => ({
    transform: [{ translateX: open.value * size * 0.2 }, { translateY: open.value * size * 0.06 }, { rotate: `${open.value * 20}deg` }],
  }));
  if (!recap.personality) return null;
  const { title, line, words } = recap.personality;
  return (
    <View style={styles.fill}>
      <Animated.Text entering={rise(0)} style={[styles.headline, styles.centered]}>
        your {year} food personality
      </Animated.Text>
      <View style={styles.middle}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={revealed ? title : 'crack the fortune cookie'}
          disabled={revealed}
          pressedScale={0.94}
          onPress={() => {
            buzz.knock();
            onTouch();
          }}
        >
          <Animated.View style={[{ width: size, height: size * 0.86 }, shaking]}>
            <Animated.View style={[StyleSheet.absoluteFill, left]}>
              <Tableware kind="cookieLeft" size={size} />
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, right]}>
              <Tableware kind="cookieRight" size={size} />
            </Animated.View>
          </Animated.View>
        </PressableScale>
        {revealed ? (
          <Land delay={120} dy={-size * 0.35} from={0.4} style={{ marginTop: -size * 0.3 }}>
            <View style={[props.fortune, lifted, { width: room.width }]}>
              <Text style={props.fortuneTitle} numberOfLines={1} adjustsFontSizeToFit>
                {title}
              </Text>
              <Text style={props.fortuneLine}>{line}</Text>
              <View style={props.fortuneWords}>
                {words.map((word) => (
                  <Text key={word} style={props.fortuneWord}>
                    {word}
                  </Text>
                ))}
              </View>
            </View>
          </Land>
        ) : null}
      </View>
    </View>
  );
}

/** What the personality is made of: where they fall on each scale, and what it means at a table. */
function Traits({ story: { recap } }: SlideProps) {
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
    <View style={styles.fill}>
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
    </View>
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
function ClosingCard({ story, year, name, card, framed }: SlideProps) {
  const styles = useInkStyles(SLIDE_INK.card);
  const room = useSlideRoom('card', framed);
  return (
    <View style={[styles.fill, styles.middle]}>
      <Land key={card} dy={26} from={0.94}>
        <FinalCard design={card} story={story} year={year} name={name} art={favoriteArt(story.recap)} room={{ width: room.width, height: room.height - 20 }} />
      </Land>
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
    monthTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 112 },
    // Rows share the height that's left, so all twelve months fit the shortest phones.
    bars: { flex: 1, minHeight: 0, justifyContent: 'center' },
    barSlot: { flex: 1, maxHeight: 38 },
    barRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
    barLabel: { ...type.label, width: 30, color: ink.soft },
    barPicked: { color: ink.text },
    barTrack: { flex: 1, height: '72%' },
    barCount: { ...type.label, minWidth: 26, textAlign: 'right', color: ink.text },
    choices: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, alignContent: 'center', justifyContent: 'center' },
    choiceLabel: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 24, color: ink.text },
    boardRows: { flex: 1, justifyContent: 'space-evenly' },
    overDish: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
    clean: { fontFamily: fonts.serifItalic, fontSize: 30, color: storyProps.paperInk },
    resting: { opacity: 0.82, transform: [{ scale: 0.86 }] },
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
  loaf: {
    height: '100%',
    borderRadius: radii.pill,
    backgroundColor: storyProps.dough,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    overflow: 'hidden',
  },
  loafBaked: { backgroundColor: storyProps.crust },
  cut: { width: 3, height: '62%', borderRadius: 2, backgroundColor: storyProps.crustScore, transform: [{ rotate: '28deg' }] },
  cutPale: { backgroundColor: storyProps.crust, opacity: 0.4 },
  board: {
    flex: 1,
    padding: space.xl,
    paddingBottom: 96,
    marginBottom: space.lg,
    borderRadius: radii.md,
    borderWidth: 10,
    borderColor: storyProps.wood,
    backgroundColor: storyProps.chalkboard,
  },
  boardTitle: { fontFamily: fonts.serifItalic, fontSize: 32, lineHeight: 38, textAlign: 'center', color: storyProps.chalk },
  boardRule: { alignSelf: 'center', width: 64, height: 2, marginTop: space.sm, borderRadius: 1, backgroundColor: storyProps.chalkSoft },
  boardRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  boardName: { flexShrink: 1, fontFamily: fonts.serifMedium, fontSize: 23, lineHeight: 30, letterSpacing: -0.3, color: storyProps.chalk },
  boardPicked: { color: storyInks.teal.pop },
  boardDots: { flex: 1, minWidth: 16, height: 1, borderBottomWidth: 2, borderStyle: 'dotted', borderColor: storyProps.chalkSoft },
  boardCount: { fontFamily: fonts.serifMedium, fontSize: 23, lineHeight: 30, color: storyProps.chalk },
  boardNote: { position: 'absolute', left: space.xl, bottom: space.xl, width: '48%', fontFamily: fonts.serifItalic, fontSize: 18, lineHeight: 23, color: storyProps.chalkSoft },
  boardPlate: { position: 'absolute', right: -14, bottom: -24 },
  table: { alignItems: 'center', justifyContent: 'center', backgroundColor: storyProps.wood, borderWidth: 6, borderColor: storyProps.woodDark },
  grain: { position: 'absolute', borderWidth: 2, borderColor: storyProps.woodGrain },
  tableName: { fontFamily: fonts.serifMedium, fontSize: 27, lineHeight: 31, letterSpacing: -0.5, textAlign: 'center', color: storyProps.paper },
  tableCount: { ...type.meta, textAlign: 'center', color: storyProps.paper },
  tilted: { transform: [{ rotate: '-2.5deg' }] },
  print: { padding: 12, borderRadius: 4, backgroundColor: storyProps.paper },
  printText: { paddingTop: 10, paddingBottom: 4 },
  printTitle: { fontFamily: fonts.serifItalic, fontSize: 23, lineHeight: 28, color: storyProps.paperInk },
  printNote: { ...type.meta, color: storyProps.paperSoft },
  stacked: { position: 'absolute', top: 0, left: 0 },
  fortune: { paddingVertical: space.lg, paddingHorizontal: space.lg, borderRadius: 3, backgroundColor: storyProps.paper, alignItems: 'center', gap: space.xs },
  fortuneTitle: { fontFamily: fonts.serifMedium, fontSize: 42, lineHeight: 48, letterSpacing: -1.2, color: storyInks.butter.pop },
  fortuneLine: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22, textAlign: 'center', color: storyProps.paperInk },
  fortuneWords: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: space.sm },
  fortuneWord: {
    ...type.label,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    overflow: 'hidden',
    color: storyProps.paperInk,
    backgroundColor: storyInks.butter.bg,
  },
});
