// The yearly wrapped: a full-screen story you tap through, one idea a slide, any of which can be shared.
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, Text, View } from 'react-native';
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
import { CHROME_BOTTOM, SLIDE_INK, SLIDE_SETTLED_MS, StorySlideView } from '@/components/wrapped/StorySlides';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles } from '@/contexts/ThemeContext';
import { fonts, gutter, maxContentWidth, radii, space, storyInks, type StoryInk } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { localDate } from '@/lib/meals';
import { prefetchPhotos } from '@/lib/prefetchPhotos';
import { recapPeriod, storySlides } from '@/lib/recap';
import { shareView } from '@/lib/shareView';
import { loadYearStory, type YearStory } from '@/lib/wrapped';

/** How long a slide stays up on its own. */
const SLIDE_MS = 6000;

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
  const [index, setIndex] = useState(0);
  const [holding, setHolding] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [active, setActive] = useState(true);
  const page = useRef<ComponentRef<typeof View>>(null);
  const shownAt = useRef(0);
  const startAtCard = params.at === 'card';

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    setError(null);
    loadYearStory(userId, recapPeriod('year', `${year}-01-01`))
      .then((loaded) => {
        if (!alive) return;
        prefetchPhotos([loaded.cover, ...loaded.wall]);
        setStory(loaded);
        if (startAtCard) setIndex(slidesOf(loaded).length - 1);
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

  useEffect(() => {
    shownAt.current = Date.now();
  }, [slide]);

  // Nothing plays while the app is in the background or the phone is locked.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);

  const go = useCallback(
    (step: -1 | 1) => setIndex((i) => Math.max(0, Math.min(slides.length - 1, i + step))),
    [slides.length]
  );
  const progress = useStoryTimer({
    index,
    running: !!slide && !last && active && !holding && !sharing && !error,
    onDone: () => go(1),
  });

  async function share() {
    setSharing(true);
    setError(null);
    try {
      const settling = shownAt.current + SLIDE_SETTLED_MS - Date.now();
      if (settling > 0) await new Promise((resolve) => setTimeout(resolve, settling));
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
          <View ref={page} collapsable={false} style={styles.fill}>
            <StorySlideView
              key={slide}
              slide={slide}
              story={story}
              year={year}
              soFar={year === today.slice(0, 4) && today.slice(5, 7) !== '12'}
              name={name}
            />
          </View>
          <View style={styles.taps}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="previous slide"
              accessibilityState={{ disabled: index === 0 }}
              style={styles.tapBack}
              delayLongPress={220}
              onLongPress={() => setHolding(true)}
              onPressOut={() => setHolding(false)}
              disabled={sharing}
              onPress={() => go(-1)}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="next slide"
              accessibilityState={{ disabled: last }}
              style={styles.tapNext}
              delayLongPress={220}
              onLongPress={() => setHolding(true)}
              onPressOut={() => setHolding(false)}
              disabled={sharing}
              onPress={() => go(1)}
            />
          </View>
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
        <View style={styles.bars} accessible accessibilityLabel={slides.length ? `slide ${index + 1} of ${slides.length}` : undefined}>
          {slides.map((key, i) => (
            <Bar key={key} state={i < index || (last && i === index) ? 'done' : i === index ? 'now' : 'next'} progress={progress} ink={ink} />
          ))}
        </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="close wrapped"
          hitSlop={10}
          pressedScale={0.9}
          onPress={close}
          style={styles.close}
        >
          <Icon ios="xmark" md="close" size={18} color={ink.text} />
        </PressableScale>
      </View>

      {slide ? (
        <View pointerEvents="box-none" style={[styles.bottom, { height: Math.max(insets.bottom, 12) + CHROME_BOTTOM }]}>
          {error ? (
            <Text accessibilityRole="alert" style={[styles.error, { color: ink.text }]} numberOfLines={1}>
              {error}
            </Text>
          ) : null}
          <View style={styles.actions}>
            {last ? <Pill label="replay" ink={ink} quiet disabled={sharing} onPress={() => setIndex(0)} /> : null}
            {Platform.OS !== 'web' ? <Pill label="share" ink={ink} busy={sharing} share onPress={share} /> : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function slidesOf(story: YearStory) {
  return storySlides(story.recap, { loved: !!story.loved, wall: story.wall.length });
}

/**
 * Runs one slide's clock. Pausing keeps the time already spent, and with motion reduced nothing moves on by itself.
 * The clock decides when to advance; the shared value only draws the bar.
 */
function useStoryTimer({ index, running, onDone }: { index: number; running: boolean; onDone: () => void }) {
  const still = useReducedMotion();
  const progress = useSharedValue(0);
  const spent = useRef({ index, ms: 0 });
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (spent.current.index !== index) spent.current = { index, ms: 0 };
    const clock = spent.current;
    if (still) {
      progress.value = 1;
      return;
    }
    if (!running) {
      progress.value = clock.ms / SLIDE_MS;
      return;
    }
    const left = Math.max(0, SLIDE_MS - clock.ms);
    const startedAt = Date.now();
    progress.value = withSequence(
      withTiming(clock.ms / SLIDE_MS, { duration: 0 }),
      withTiming(1, { duration: left, easing: Easing.linear })
    );
    const timer = setTimeout(() => done.current(), left);
    return () => {
      clearTimeout(timer);
      cancelAnimation(progress);
      clock.ms = Math.min(SLIDE_MS, clock.ms + Date.now() - startedAt);
    };
  }, [index, running, still, progress]);

  return progress;
}

function Bar({ state, progress, ink }: { state: 'done' | 'now' | 'next'; progress: SharedValue<number>; ink: StoryInk }) {
  const styles = useStyles();
  const fill = useAnimatedStyle(() => ({
    width: `${(state === 'done' ? 1 : state === 'now' ? progress.value : 0) * 100}%`,
  }));
  return (
    <View style={styles.bar}>
      <View style={[styles.barTrack, { backgroundColor: ink.text }]} />
      <Animated.View style={[styles.barFill, { backgroundColor: ink.text }, fill]} />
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
  taps: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
  },
  tapBack: {
    flex: 1,
  },
  tapNext: {
    flex: 2,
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
  },
  close: {
    alignSelf: 'flex-end',
    marginTop: space.lg + 2,
    width: 32,
    height: 32,
    marginRight: -space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingTop: space.md,
    gap: space.xs,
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
