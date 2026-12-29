// The yearly wrapped: a full-screen story you tap through and play with, one idea a slide, any of which can be shared.
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { CARD_DESIGNS, type CardDesign } from '@/components/wrapped/FinalCards';
import {
  CARD_CHROME_BOTTOM,
  CHROME_BOTTOM,
  SLIDE_HINT,
  SLIDE_INK,
  SLIDE_SETTLED_MS,
  SLIDE_WAITS,
  StorySlideView,
} from '@/components/wrapped/StorySlides';
import { usePhotosSettled } from '@/components/wrapped/art';
import { Arrive, softly, Turning, TURN_MS } from '@/components/wrapped/motion';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles } from '@/contexts/ThemeContext';
import { fonts, gutter, maxContentWidth, radii, space, storyInks, type StoryInk } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { localDate } from '@/lib/meals';
import { prefetchPhotos } from '@/lib/prefetchPhotos';
import { recapPeriod, storySlides, type StorySlide } from '@/lib/recap';
import { tourMs } from '@/lib/journey';
import { shareView } from '@/lib/shareView';
import { loadYearStory, type YearStory } from '@/lib/wrapped';

/** How long a slide stays up on its own. */
const SLIDE_MS = 7000;
/** Slides with more to read stay longer. */
const READING_MS: Partial<Record<StorySlide, number>> = { profile: 20000 };

/** Time for a slide to spread into the room the controls leave when it's shared. */
const FRAMED_MS = 150;

/** How far a finger can wander and still be tapping. */
const TAP_SLOP = 12;

type Deck = { index: number; layers: number[]; direction: 1 | -1 };

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/wrapped');
}

export default function WrappedStoryScreen() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const userId = user?.id;
  const params = useLocalSearchParams<{ year: string; at?: string }>();
  const today = localDate();
  const year = /^\d{4}$/.test(params.year ?? '') ? params.year : today.slice(0, 4);
  const [story, setStory] = useState<YearStory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // `layers` are the slides on screen, the last to come in on top. Ones on their way out stay until the turning stops.
  const [{ index, layers, direction }, setAt] = useState<Deck>({ index: 0, layers: [0], direction: 1 });
  const [holding, setHolding] = useState(false);
  // Kept apart from holding: a drag takes the touch over, which ends the hold while the finger is still down.
  const [dragging, setDragging] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [active, setActive] = useState(true);
  const page = useRef<ComponentRef<typeof View>>(null);
  const { watch, settled } = usePhotosSettled();
  const shownAt = useRef(0);
  const pressedAt = useRef({ x: 0, y: 0 });
  const { width } = useWindowDimensions();
  // Slides stay revealed when you go back to them; replaying starts over.
  const [revealed, setRevealed] = useState<StorySlide[]>([]);
  // Goes up each time a slide is played with, to give it a fresh stretch of time.
  const [touches, setTouches] = useState(0);
  const [card, setCard] = useState<CardDesign>('receipt');
  const startAtCard = params.at === 'card';

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    setError(null);
    loadYearStory(userId, recapPeriod('year', `${year}-01-01`))
      .then((loaded) => {
        if (!alive) return;
        // In the order they come up.
        const { cover, stack, months, meals, spots, views, taste, people } = loaded;
        const photos = [cover, ...stack.slice(0, 6), ...months, ...Object.values(meals), ...spots, ...Object.values(views), taste, ...people, ...stack];
        prefetchPhotos([...photos.map((photo) => photo?.url), ...[...months, ...spots, cover].map((photo) => photo?.small)]);
        setStory(loaded);
        if (startAtCard) {
          const end = slidesOf(loaded).length - 1;
          setAt({ index: end, layers: [end], direction: 1 });
        }
      })
      .catch((err) => {
        if (alive) setError(errorText(err, 'could not build your wrapped.'));
      });
    return () => {
      alive = false;
    };
  }, [userId, year, startAtCard, attempt]);

  const slides = useMemo(() => (story ? slidesOf(story) : []), [story]);
  const slide = slides[index];
  const ink = slide ? SLIDE_INK[slide] : storyInks.teal;
  const last = index === slides.length - 1;

  const open = !!slide && revealed.includes(slide);
  const waiting = !!slide && SLIDE_WAITS.includes(slide) && !open;

  // Entrances play when a slide appears, and again when it gives up its surprise.
  useEffect(() => {
    shownAt.current = Date.now();
  }, [slide, open, card]);

  const touch = useCallback(() => {
    setTouches((n) => n + 1);
    if (slide) setRevealed((seen) => (seen.includes(slide) ? seen : [...seen, slide]));
  }, [slide]);

  // Nothing plays while the app is in the background or the phone is locked.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);

  const turnTo = useCallback((to: (index: number) => number) => {
    setAt((at) => {
      const next = to(at.index);
      if (next === at.index) return at;
      // Turning back to a slide that's still leaving brings that one back, from wherever it got to.
      const layers = at.layers.includes(next) ? at.layers : [...at.layers, next];
      return { index: next, layers, direction: next > at.index ? 1 : -1 };
    });
  }, []);
  const go = useCallback((step: -1 | 1) => turnTo((i) => Math.max(0, Math.min(slides.length - 1, i + step))), [turnTo, slides.length]);
  useEffect(() => {
    if (layers.length === 1) return;
    const timer = setTimeout(() => setAt((at) => ({ ...at, layers: [at.index] })), TURN_MS + 60);
    return () => clearTimeout(timer);
  }, [index, layers]);
  const position = useStoryTimer({
    index,
    touches,
    // Time to see the whole trip and then look around.
    length: slide === 'world' && story ? tourMs(story.journey.stops.length) + 5500 : ((slide && READING_MS[slide]) ?? SLIDE_MS),
    running: !!slide && !last && !waiting && active && !holding && !dragging && !sharing && !error,
    onDone: () => go(1),
  });

  function replay() {
    setRevealed([]);
    turnTo(() => 0);
  }

  async function share() {
    setSharing(true);
    setError(null);
    // A shared slide shows the answer, not the lid.
    if (waiting) {
      shownAt.current = Date.now();
      touch();
    }
    try {
      const settling = Math.max(FRAMED_MS, shownAt.current + SLIDE_SETTLED_MS - Date.now());
      await new Promise((resolve) => setTimeout(resolve, settling));
      await settled();
      await shareView(page, 'share your wrapped');
      buzz.success();
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not share this slide.'));
    } finally {
      setSharing(false);
    }
  }

  const name = (profile?.display_name || profile?.username || '').trim().split(/\s+/)[0].toLowerCase();

  return (
    <View style={[styles.root, { backgroundColor: ink.bg }]}>
      <StatusBar style={ink.dark ? 'light' : 'dark'} />
      {story && slide ? (
        <>
          {/* Holds the whole slide, so what's on it can be touched first and everything else turns the page. */}
          <Pressable
            accessible={false}
            style={styles.fill}
            disabled={sharing}
            delayLongPress={220}
            onLongPress={() => setHolding(true)}
            onPressOut={() => setHolding(false)}
            onPressIn={(e) => {
              pressedAt.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
            }}
            onPress={(e) => {
              // Letting go of something dragged isn't a tap on the page.
              const { pageX: x, pageY: y } = e.nativeEvent;
              if (Math.hypot(x - pressedAt.current.x, y - pressedAt.current.y) > TAP_SLOP) return;
              go(x < width / 3 ? -1 : 1);
            }}
          >
            {/* Touches reach here even when a button on the slide takes the press, so holding anything holds the story. */}
            <View
              ref={page}
              collapsable={false}
              style={styles.fill}
              pointerEvents={sharing ? 'none' : 'auto'}
              onTouchStart={() => setHolding(true)}
              onTouchEnd={() => setHolding(false)}
              onTouchCancel={() => setHolding(false)}
            >
              {layers.map((at, layer) => {
                const key = slides[at];
                const leaving = at !== index;
                // One lying over the slide that's coming back has to clear the screen. The rest are covered.
                const away = layer > layers.indexOf(index) ? 1 : 0.3;
                return (
                  <Turning key={key} leaving={leaving} from={layers.length === 1 ? 0 : direction} to={Math.sign(at - index) * away}>
                    <StorySlideView
                      slide={key}
                      story={story}
                      year={year}
                      soFar={year === today.slice(0, 4) && today.slice(5, 7) !== '12'}
                      name={name}
                      handle={profile?.username}
                      revealed={revealed.includes(key)}
                      onTouch={touch}
                      onDrag={setDragging}
                      card={card}
                      framed={sharing && !leaving}
                      watch={watch}
                    />
                  </Turning>
                );
              })}
            </View>
          </Pressable>
        </>
      ) : (
        <View style={styles.waiting}>
          {error ? (
            <>
              <Text accessibilityRole="alert" style={styles.waitingText}>
                {error}
              </Text>
              <Pill label="try again" ink={ink} onPress={() => setAttempt((n) => n + 1)} />
            </>
          ) : (
            <>
              <ActivityIndicator color={ink.text} accessibilityLabel="loading" />
              <Text style={styles.waitingText}>plating up your {year}…</Text>
            </>
          )}
        </View>
      )}

      <View pointerEvents="box-none" style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <View
          style={styles.bars}
          accessible={slides.length > 0}
          accessibilityRole="adjustable"
          accessibilityLabel={`slide ${index + 1} of ${slides.length}`}
          accessibilityActions={[
            { name: 'increment', label: 'next slide' },
            { name: 'decrement', label: 'previous slide' },
          ]}
          onAccessibilityAction={(e) => go(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        >
          {slides.map((key, i) => (
            <Bar key={key} index={i} full={last} position={position} ink={ink} />
          ))}
        </View>
        <View pointerEvents="box-none" style={styles.corner}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="close wrapped"
            hitSlop={8}
            pressedScale={0.9}
            onPress={close}
            style={styles.cornerButton}
          >
            <Icon ios="xmark" md="close" size={18} color={ink.text} />
          </PressableScale>
        </View>
      </View>

      {slide ? (
        <View pointerEvents="box-none" style={[styles.bottom, { height: Math.max(insets.bottom, 12) + (last ? CARD_CHROME_BOTTOM : CHROME_BOTTOM) }]}>
          {error ? (
            <Text accessibilityRole="alert" style={[styles.error, { color: ink.text }]} numberOfLines={1}>
              {error}
            </Text>
          ) : last ? (
            <View style={styles.designs} accessibilityRole="tablist">
              {CARD_DESIGNS.map(({ value, label }) => (
                <PressableScale
                  key={value}
                  accessibilityRole="tab"
                  accessibilityLabel={`${label} card`}
                  accessibilityState={{ selected: value === card }}
                  disabled={sharing}
                  hitSlop={4}
                  pressedScale={0.94}
                  onPress={() => {
                    if (value !== card) buzz.tick();
                    setCard(value);
                  }}
                  style={[styles.design, { backgroundColor: value === card ? ink.text : ink.shape }]}
                >
                  <Text style={[styles.designText, { color: value === card ? ink.bg : ink.text }]}>{label}</Text>
                </PressableScale>
              ))}
            </View>
          ) : SLIDE_HINT[slide] && !open && (slide !== 'plates' || story?.stack.length) ? (
            <Arrive key={slide} delay={900} dy={6}>
              <Text style={[styles.hint, { color: ink.soft }]}>{SLIDE_HINT[slide]}</Text>
            </Arrive>
          ) : (
            <View style={styles.hintSpace} />
          )}
          <View style={styles.actions}>
            {last ? <Pill label="replay" ink={ink} quiet disabled={sharing} onPress={replay} /> : null}
            {Platform.OS !== 'web' ? <Pill label="share" ink={ink} busy={sharing} share onPress={share} /> : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function slidesOf(story: YearStory) {
  return storySlides(story.recap, { loved: !!story.loved, stack: story.stack.length, plans: story.plans.count, stops: story.journey.stops.length });
}

/**
 * Runs one slide's clock. Pausing keeps the time already spent, playing with the slide starts it over, and with motion reduced nothing moves on by itself.
 * The clock decides when to advance. The shared value only draws the bars: the slide's number plus how much of it has
 * passed, so one slide ending and the next one starting are the same place.
 */
function useStoryTimer({
  index,
  touches,
  length,
  running,
  onDone,
}: {
  index: number;
  touches: number;
  /** How long this slide stays up, in milliseconds. */
  length: number;
  running: boolean;
  onDone: () => void;
}) {
  const still = useReducedMotion();
  const position = useSharedValue(index);
  const spent = useRef({ index, touches, ms: 0 });
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (spent.current.index !== index || spent.current.touches !== touches) spent.current = { index, touches, ms: 0 };
    const clock = spent.current;
    if (still) {
      position.value = index + 1;
      return;
    }
    if (!running) {
      position.value = withTiming(index + clock.ms / length, { duration: 180 });
      return;
    }
    const left = Math.max(0, length - clock.ms);
    const startedAt = Date.now();
    // Starting over runs back quickly instead of blinking empty.
    const back = Math.min(180, left);
    position.value = withSequence(
      withTiming(index + clock.ms / length, { duration: back }),
      withTiming(index + 1, { duration: left - back, easing: Easing.linear })
    );
    const timer = setTimeout(() => done.current(), left);
    return () => {
      clearTimeout(timer);
      cancelAnimation(position);
      clock.ms = Math.min(length, clock.ms + Date.now() - startedAt);
    };
  }, [index, touches, length, running, still, position]);

  return position;
}

function Bar({ index, full, position, ink }: { index: number; full: boolean; position: SharedValue<number>; ink: StoryInk }) {
  const styles = useStyles();
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: full ? 1 : Math.max(0, Math.min(1, position.value - index)) }] }));
  return (
    <View style={styles.bar}>
      <Animated.View style={[styles.barTrack, softly('backgroundColor'), { backgroundColor: ink.text }]} />
      <Animated.View style={[styles.barFill, softly('backgroundColor'), { backgroundColor: ink.text }, fill]} />
    </View>
  );
}

function Pill({
  label,
  ink,
  onPress,
  quiet,
  disabled,
  busy,
  share,
}: {
  label: string;
  ink: StoryInk;
  onPress: () => void;
  quiet?: boolean;
  disabled?: boolean;
  busy?: boolean;
  share?: boolean;
}) {
  const styles = useStyles();
  const color = quiet ? ink.text : ink.bg;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: !!busy }}
      disabled={busy || disabled}
      pressedScale={0.95}
      onPress={() => {
        buzz.tick();
        onPress();
      }}
      style={[styles.pill, { backgroundColor: quiet ? ink.shape : ink.text }]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {share ? <Icon ios="square.and.arrow.up" md="ios_share" size={15} color={color} /> : null}
          <Text style={[styles.pillText, { color }]}>{label}</Text>
        </>
      )}
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  root: {
    flex: 1,
  },
  fill: {
    flex: 1,
  },
  waiting: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.lg,
    paddingHorizontal: gutter,
  },
  waitingText: {
    fontFamily: fonts.medium,
    fontSize: 16,
    textAlign: 'center',
    color: storyInks.teal.text,
  },
  top: {
    position: 'absolute',
    top: 0,
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: gutter,
  },
  bars: {
    flexDirection: 'row',
    gap: 4,
    height: 3,
  },
  bar: {
    flex: 1,
    height: 3,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  barTrack: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    opacity: 0.28,
  },
  barFill: {
    height: 3,
    transformOrigin: 'left',
  },
  corner: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: space.xs,
    marginTop: space.lg + 2,
    marginRight: -space.sm,
  },
  cornerButton: {
    width: 36,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingTop: space.sm,
    gap: space.sm,
  },
  hint: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 20,
  },
  hintSpace: {
    height: 20,
  },
  designs: {
    flexDirection: 'row',
    gap: 6,
    height: 44,
    alignItems: 'center',
  },
  design: {
    height: 36,
    paddingHorizontal: 13,
    borderRadius: radii.pill,
    justifyContent: 'center',
  },
  designText: {
    fontFamily: fonts.semibold,
    fontSize: 13.5,
  },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
  },
  error: {
    fontFamily: fonts.medium,
    fontSize: 13,
    paddingHorizontal: gutter,
  },
  pill: {
    minWidth: 104,
    height: 44,
    paddingHorizontal: 20,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  pillText: {
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
}));
