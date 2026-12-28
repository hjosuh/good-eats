import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { InvitePass } from '@/components/InvitePass';
import { OnScreen } from '@/components/tutorial/motion';
import { Scene, SCENE_HEIGHT } from '@/components/tutorial/Scenes';
import { Button } from '@/components/ui/Button';
import { GlassButton, Glow } from '@/components/ui/Glass';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { glassPane, gutter, maxContentWidth, motion, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { INVITE_GOAL, canInvite, homeRoute } from '@/lib/invite';
import { canTextContacts, shareInvite } from '@/lib/sendInvite';
import { TUTORIAL_STEPS, tutorialSeenKey } from '@/lib/tutorial';
import { useInvites } from '@/lib/useInvites';

/**
 * A swipeable walkthrough of the whole app. The feed opens it once per account on this phone, and it's always in
 * Settings → help. Each page pairs a small working drawing of the real
 * screen with what to do there: it plays when you reach it, and most ask you to try the thing they describe.
 */
export default function TutorialScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const scroller = useRef<Animated.ScrollView>(null);
  const x = useSharedValue(0);
  const [page, setPage] = useState(0);
  // Drawings play when first reached, then stay as they were left.
  const [reached, setReached] = useState<number[]>([0]);
  const [tried, setTried] = useState<string[]>([]);
  /** Where a button or dot is taking us, so the pages it passes on the way don't play. */
  const target = useRef<number | null>(null);
  const invites = useInvites(profile?.username);
  const tableSet = invites.guests.length >= INVITE_GOAL;
  const inviting = TUTORIAL_STEPS[page].art === 'invite';
  const last = TUTORIAL_STEPS.length - 1;
  // Short phones get smaller drawings, so the words stay on screen.
  const zoom = Math.min(1, Math.max(0.72, (height - insets.top - insets.bottom) / 740));
  const column = Math.min(width, maxContentWidth) - gutter * 2;

  useEffect(() => {
    if (user) AsyncStorage.setItem(tutorialSeenKey(user.id), '1').catch(() => undefined);
  }, [user]);

  const onScroll = useAnimatedScrollHandler((e) => {
    x.value = e.contentOffset.x;
  });

  const arrive = useCallback((i: number) => {
    setPage(i);
    setReached((seen) => (seen.includes(i) ? seen : [...seen, i]));
  }, []);

  const passed = useCallback(
    (i: number) => {
      if (target.current !== null) {
        if (target.current === i) target.current = null;
        return;
      }
      if (i < 0 || i > last) return;
      buzz.tick();
      arrive(i);
    },
    [arrive, last]
  );

  // Turns the page as it crosses the middle, so the drawing is already moving when a swipe settles.
  useAnimatedReaction(
    () => Math.round(x.value / width),
    (now, before) => {
      if (before !== null && now !== before) scheduleOnRN(passed, now);
    },
    [width, passed]
  );

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(last, i));
    if (next === page) return;
    buzz.tick();
    target.current = next;
    scroller.current?.scrollTo({ x: next * width, animated: true });
    arrive(next);
  };

  const finish = (then?: () => void) => {
    buzz.tick();
    if (!router.canGoBack()) router.replace(homeRoute());
    else router.back();
    if (then) setTimeout(then, 350);
  };

  const invite = async () => {
    buzz.tick();
    try {
      await shareInvite(profile?.username);
    } catch {
      buzz.error();
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Lights x={x} width={width} on={inviting} warm={tableSet} />
      <View style={styles.top}>
        <Text style={[styles.count, inviting && styles.onLight]} accessibilityLabel={`page ${page + 1} of ${last + 1}`}>
          {page + 1} / {last + 1}
        </Text>
        {page < last ? (
          <PressableScale accessibilityRole="button" accessibilityLabel="skip the tour" hitSlop={12} onPress={() => finish()}>
            <Text style={styles.skip}>skip</Text>
          </PressableScale>
        ) : null}
      </View>

      <Animated.ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => {
          target.current = null;
        }}
        style={styles.pager}
      >
        {TUTORIAL_STEPS.map((step, i) => (
          <ScrollView
            key={step.art}
            style={{ width }}
            contentContainerStyle={styles.pageScroll}
            showsVerticalScrollIndicator={false}
            accessibilityElementsHidden={i !== page}
            importantForAccessibility={i === page ? 'auto' : 'no-hide-descendants'}
          >
            <View style={[styles.page, { width: column + gutter * 2 }]}>
              <View
                style={[styles.art, { minHeight: SCENE_HEIGHT * zoom + (step.art === 'done' || step.art === 'invite' ? 0 : 34) }]}
              >
                <Parallax x={x} index={i} width={width} zoom={zoom}>
                  {reached.includes(i) ? (
                    <OnScreen.Provider value={i === page}>
                      {step.art === 'invite' ? (
                        <InvitePass
                          width={Math.min(column / zoom, 350)}
                          guests={invites.guests}
                          name={profile?.display_name || profile?.username || 'you'}
                          username={canInvite(profile?.username) ? profile.username : null}
                          photo={profile?.avatar_url}
                          onSeat={invites.share}
                        />
                      ) : (
                        <Scene
                          kind={step.art}
                          width={column}
                          onTried={() => setTried((done) => (done.includes(step.art) ? done : [...done, step.art]))}
                        />
                      )}
                    </OnScreen.Provider>
                  ) : null}
                </Parallax>
                {step.tryIt ? (
                  <Animated.Text
                    key={tried.includes(step.art) ? 'tried' : 'try'}
                    accessibilityLiveRegion="polite"
                    entering={FadeIn.duration(motion.enter)}
                    exiting={FadeOut.duration(motion.press.duration)}
                    style={[styles.tryIt, tried.includes(step.art) && styles.tried]}
                  >
                    {tried.includes(step.art) ? step.tried : step.tryIt}
                  </Animated.Text>
                ) : null}
              </View>
              <Text style={[styles.eyebrow, step.art === 'invite' && styles.gilt]}>{step.eyebrow}</Text>
              <Text style={styles.title} accessibilityRole="header">
                {step.art === 'invite' && tableSet ? 'your table’s set' : step.title}
              </Text>
              <Text style={[styles.body, step.art === 'invite' && styles.onLight]}>
                {step.art === 'invite' && tableSet
                  ? 'once they join and add you, you’ll see each other’s plates. room for more, too.'
                  : step.body}
              </Text>
              {step.art === 'invite' ? (
                <View style={styles.doneActions}>
                  <GlassButton
                    label={invites.guests.length ? 'send another' : 'send an invite'}
                    ios="paperplane.fill"
                    md="send"
                    strong={!tableSet}
                    disabled={invites.busy}
                    onPress={invites.share}
                  />
                  {canTextContacts ? (
                    <PressableScale
                      accessibilityRole="button"
                      disabled={invites.busy}
                      hitSlop={6}
                      onPress={invites.text}
                      style={styles.contacts}
                    >
                      <Text style={styles.contactsText}>or text someone in your contacts</Text>
                    </PressableScale>
                  ) : null}
                  {invites.error ? (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {invites.error}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              {step.art === 'done' ? (
                <View style={styles.doneActions}>
                  <Button
                    label="post my first plate"
                    icon={<Icon ios="camera.fill" md="photo_camera" size={16} color={colors.onAccent} />}
                    onPress={() => finish(() => router.push('/capture'))}
                  />
                  <Button
                    label="invite friends"
                    variant="secondary"
                    icon={<Icon ios="square.and.arrow.up" md="share" size={16} color={colors.text} />}
                    onPress={invite}
                  />
                </View>
              ) : null}
            </View>
          </ScrollView>
        ))}
      </Animated.ScrollView>

      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <View style={styles.dots}>
          {TUTORIAL_STEPS.map((step, i) => (
            <Dot key={step.art} x={x} index={i} width={width} onPress={() => goTo(i)} />
          ))}
        </View>
        {page < last ? (
          <Button
            label={page === 0 ? 'show me around' : inviting && !invites.guests.length ? 'maybe later' : 'next'}
            // Inviting is the thing to do on its page, until the table is set.
            variant={inviting && !tableSet ? 'plain' : 'primary'}
            onPress={() => goTo(page + 1)}
          />
        ) : (
          <Button label="take me to the feed" variant="plain" size="sm" onPress={() => finish()} />
        )}
      </View>
    </View>
  );
}

function Dot({ x, index, width, onPress }: { x: SharedValue<number>; index: number; width: number; onPress: () => void }) {
  const styles = useStyles();
  const style = useAnimatedStyle(() => {
    const at = x.value / width;
    const near = interpolate(Math.abs(at - index), [0, 1], [1, 0], Extrapolation.CLAMP);
    return { width: 6 + near * 14, opacity: 0.35 + near * 0.65 };
  });
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={`go to page ${index + 1}`} hitSlop={6} onPress={onPress}>
      <Animated.View style={[styles.dot, style]} />
    </PressableScale>
  );
}

const INVITE_PAGE = TUTORIAL_STEPS.findIndex((step) => step.art === 'invite');

/** Colored light behind the invite page, for its glass to sit on. It comes up as the page does. */
function Lights({ x, width, on, warm }: { x: SharedValue<number>; width: number; on: boolean; warm: boolean }) {
  const styles = useStyles();
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(x.value / width - INVITE_PAGE), [0, 0.9], [1, 0], Extrapolation.CLAMP),
  }));
  return (
    <Animated.View pointerEvents="none" style={[styles.lights, style]}>
      <Glow on={on} warm={warm} />
    </Animated.View>
  );
}

/** The drawing drifts a little slower than the page, and settles in as it arrives. */
function Parallax({ x, index, width, zoom, children }: { x: SharedValue<number>; index: number; width: number; zoom: number; children: ReactNode }) {
  const styles = useStyles();
  const style = useAnimatedStyle(() => {
    const offset = x.value / width - index;
    return {
      transform: [
        { translateX: interpolate(offset, [-1, 0, 1], [-width * 0.25, 0, width * 0.25], Extrapolation.CLAMP) },
        { scale: interpolate(Math.abs(offset), [0, 1], [zoom, zoom * 0.9], Extrapolation.CLAMP) },
      ],
      opacity: interpolate(Math.abs(offset), [0, 0.8], [1, 0], Extrapolation.CLAMP),
    };
  });
  return <Animated.View style={[styles.scene, { marginVertical: (-SCENE_HEIGHT * (1 - zoom)) / 2 }, style]}>{children}</Animated.View>;
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  lights: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
    paddingVertical: space.md,
    minHeight: 48,
  },
  count: { ...type.meta, color: c.textFaint, fontVariant: ['tabular-nums'] },
  skip: { ...type.label, color: c.textMuted },
  pager: { flex: 1 },
  // Each page scrolls on its own, so big text or a small phone never cuts off the words or the last buttons.
  pageScroll: { flexGrow: 1, justifyContent: 'center', paddingVertical: space.md },
  page: { flexShrink: 0, alignSelf: 'center', paddingHorizontal: gutter, gap: space.sm },
  // Room for the drawing and the line under it, whether or not they're showing yet.
  art: { alignItems: 'center', marginBottom: space.lg },
  scene: { height: SCENE_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  tryIt: { ...type.label, color: c.accent, marginTop: space.md },
  tried: { color: c.textMuted },
  eyebrow: { ...type.eyebrow, color: c.accent },
  title: { ...type.title, color: c.text },
  body: { ...type.body, color: c.textMuted },
  gilt: { color: glassPane(c).gold },
  contacts: { alignSelf: 'center', paddingVertical: 8 },
  contactsText: { ...type.label, color: glassPane(c).ink },
  onLight: { color: glassPane(c).soft },
  doneActions: { gap: space.sm, marginTop: space.lg },
  error: { ...type.meta, color: c.danger, textAlign: 'center' },
  bottom: { paddingHorizontal: gutter, gap: space.lg, paddingTop: space.md },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  dot: { height: 6, borderRadius: 3, backgroundColor: c.accent },
}));
