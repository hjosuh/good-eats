import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, Share, Text, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Extrapolation,
  FadeIn,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { ScoreBadge } from '@/components/recs/kit';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, gutter, maxContentWidth, motion, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { GET_APP_URL, homeRoute } from '@/lib/invite';
import { TUTORIAL_STEPS, tutorialSeenKey, type TutorialArt } from '@/lib/tutorial';

/**
 * A swipeable walkthrough of the whole app. The feed opens it once per account on this phone, and it's always in
 * Settings → help. Each page pairs a small drawing of the real screen with what to do there.
 */
export default function TutorialScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scroller = useRef<Animated.ScrollView>(null);
  const x = useSharedValue(0);
  const [page, setPage] = useState(0);
  const last = TUTORIAL_STEPS.length - 1;
  const column = Math.min(width, maxContentWidth) - gutter * 2;

  useEffect(() => {
    if (user) AsyncStorage.setItem(tutorialSeenKey(user.id), '1').catch(() => undefined);
  }, [user]);

  const onScroll = useAnimatedScrollHandler((e) => {
    x.value = e.contentOffset.x;
  });

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(last, i));
    scroller.current?.scrollTo({ x: next * width, animated: true });
    setPage(next);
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
      await Share.share({ message: `come eat with me on good eats - for foodies 🍽️\n${GET_APP_URL}` });
    } catch {
      buzz.error();
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.top}>
        <Text style={styles.count} accessibilityLabel={`page ${page + 1} of ${last + 1}`}>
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
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / width);
          if (i !== page) buzz.tick();
          setPage(i);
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
          >
            <View style={[styles.page, { width: column + gutter * 2 }]}>
              <View style={styles.art} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Parallax x={x} index={i} width={width}>
                  <Art kind={step.art} width={column} />
                </Parallax>
              </View>
              <Text style={styles.eyebrow}>{step.eyebrow}</Text>
              <Text style={styles.title} accessibilityRole="header">
                {step.title}
              </Text>
              <Text style={styles.body}>{step.body}</Text>
              {step.tips?.length ? (
                <View style={styles.tips}>
                  {step.tips.map((tip) => (
                    <View key={tip} style={styles.tip}>
                      <View style={styles.tipDot} />
                      <Text style={styles.tipText}>{tip}</Text>
                    </View>
                  ))}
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
                    label="invite friends to the beta"
                    variant="secondary"
                    icon={<Icon ios="square.and.arrow.up" md="share" size={16} color={colors.text} />}
                    onPress={invite}
                  />
                  <Button label="take me to the feed" variant="plain" onPress={() => finish()} />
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
          <View style={styles.nav}>
            {page > 0 ? (
              <Button label="back" variant="secondary" size="sm" style={styles.navBtn} onPress={() => goTo(page - 1)} />
            ) : (
              <View style={styles.navBtn} />
            )}
            <Button
              label={page === 0 ? 'show me around' : 'next'}
              size="sm"
              style={styles.navBtn}
              onPress={() => {
                buzz.tick();
                goTo(page + 1);
              }}
            />
          </View>
        ) : null}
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

/** The drawing drifts a little slower than the page, and settles in as it arrives. */
function Parallax({ x, index, width, children }: { x: SharedValue<number>; index: number; width: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const offset = x.value / width - index;
    return {
      transform: [
        { translateX: interpolate(offset, [-1, 0, 1], [-width * 0.25, 0, width * 0.25], Extrapolation.CLAMP) },
        { scale: interpolate(Math.abs(offset), [0, 1], [1, 0.9], Extrapolation.CLAMP) },
      ],
      opacity: interpolate(Math.abs(offset), [0, 0.8], [1, 0], Extrapolation.CLAMP),
    };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** Small drawings of each screen, built from the app's own colors and type so they match light and dark mode. */
function Art({ kind, width }: { kind: TutorialArt; width: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const w = Math.min(width, 340);

  switch (kind) {
    case 'welcome':
      return (
        <View style={[styles.hero, { width: w }]}>
          <Text style={styles.wordmark}>good eats.</Text>
          <Text style={styles.tagline}>for foodies</Text>
          <View style={styles.emojiRow}>
            {['🍜', '🌮', '🍣', '🥐', '🍕'].map((e, i) => (
              <Animated.Text key={e} entering={FadeIn.delay(120 * i).duration(motion.enter)} style={styles.heroEmoji}>
                {e}
              </Animated.Text>
            ))}
          </View>
        </View>
      );

    case 'post':
      return (
        <View style={[styles.cardArt, { width: w }]}>
          <View style={[styles.photo, { height: w * 0.72 }]}>
            <Text style={styles.bigEmoji}>🍜</Text>
            <View style={styles.selfie}>
              <Text style={styles.selfieEmoji}>😋</Text>
            </View>
          </View>
          <Text style={styles.caption}>late night ramen run</Text>
          <View style={styles.chips}>
            <Chip icon="📍" text="ippudo" />
            <Chip icon="♪" text="add a song" />
            <Chip icon="👥" text="with maya" />
          </View>
          <View style={styles.fab}>
            <Icon ios="plus" md="add" size={22} color={colors.onAccent} />
          </View>
        </View>
      );

    case 'unlock':
      return (
        <View style={[styles.row2, { width: w }]}>
          <View style={[styles.lockCard, { width: (w - space.md) / 2 }]}>
            <View style={[styles.photo, styles.blurred, { height: w * 0.5 }]}>
              <Icon ios="lock.fill" md="lock" size={22} color={colors.textMuted} />
            </View>
            <Text style={styles.small}>post to see maya’s plate</Text>
          </View>
          <View style={[styles.lockCard, { width: (w - space.md) / 2 }]}>
            <View style={[styles.photo, { height: w * 0.5 }]}>
              <Text style={styles.midEmoji}>🥗</Text>
            </View>
            <Text style={[styles.small, { color: colors.accent }]}>unlocked · maya</Text>
          </View>
        </View>
      );

    case 'react':
      return (
        <View style={[styles.cardArt, { width: w }]}>
          <View style={styles.emojiBar}>
            {['😍', '😋', '🤤', '🔥', '😂', '👏', '👎'].map((e) => (
              <Text key={e} style={styles.reactEmoji}>
                {e}
              </Text>
            ))}
          </View>
          <Bubble who="ben" text="this looks unreal 🔥" />
          <Bubble who="maya" text={<><Text style={{ color: colors.accent }}>@you</Text> save me a bite</>} />
          <View style={styles.chips}>
            <Chip icon="🔔" text="3 new" />
            <Chip icon="👥" text="with maya & ben" />
          </View>
        </View>
      );

    case 'circle':
      return (
        <View style={[styles.cardArt, { width: w }]}>
          {[
            ['maya', '92% taste match', 'nudge 👋'],
            ['ben', 'requested you', 'accept'],
            ['sam', 'from your contacts', 'add'],
          ].map(([name, meta, action]) => (
            <View key={name} style={styles.personRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{name[0]}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.personName}>{name}</Text>
                <Text style={styles.small}>{meta}</Text>
              </View>
              <View style={styles.pillBtn}>
                <Text style={styles.pillBtnText}>{action}</Text>
              </View>
            </View>
          ))}
          <View style={[styles.pillBtn, styles.wideBtn]}>
            <Text style={styles.pillBtnText}>share my invite link</Text>
          </View>
        </View>
      );

    case 'rate':
      return (
        <View style={[styles.cardArt, { width: w }]}>
          <View style={styles.spotHead}>
            <Text style={styles.spotName}>joe’s pizza</Text>
            <ScoreBadge score={4.6} />
          </View>
          <View style={styles.slider}>
            <View style={[styles.sliderFill, { width: '86%' }]} />
            <View style={[styles.sliderKnob, { left: '86%' }]} />
          </View>
          <Text style={styles.reviewText}>classic slice, crispy bottom. get the fresh mozz.</Text>
          <View style={styles.voteRow}>
            <Text style={styles.small}>helpful?</Text>
            <View style={[styles.votePill, styles.votePillOn]}>
              <Icon ios="hand.thumbsup.fill" md="thumb_up" size={13} color={colors.accent} />
              <Text style={[styles.voteText, { color: colors.accent }]}>12</Text>
            </View>
            <View style={styles.votePill}>
              <Icon ios="hand.thumbsdown" md="thumb_down" size={13} color={colors.textMuted} />
              <Text style={styles.voteText}>1</Text>
            </View>
          </View>
        </View>
      );

    case 'recs':
      return (
        <View style={[styles.mapArt, { width: w, height: w * 0.78 }]}>
          {[
            [0.18, 0.22, 4.7, '🍣'],
            [0.6, 0.14, 4.2, '☕'],
            [0.42, 0.5, 4.9, '🍕'],
            [0.75, 0.62, 3.8, '🌮'],
            [0.14, 0.7, 4.4, '🍜'],
          ].map(([left, top, score, emoji]) => (
            <View
              key={String(emoji)}
              style={[styles.pin, { left: (left as number) * w, top: (top as number) * w * 0.78 }]}
            >
              <Text style={styles.pinEmoji}>{emoji}</Text>
              <Text style={styles.pinScore}>{(score as number).toFixed(1)}</Text>
            </View>
          ))}
          <View style={styles.mapChips}>
            <Chip icon="⭐" text="circle 4+" />
            <Chip icon="🔖" text="want to try" />
          </View>
        </View>
      );

    case 'you':
      return (
        <View style={[styles.cardArt, { width: w }]}>
          <Text style={styles.monthLabel}>december</Text>
          <View style={styles.calendar}>
            {Array.from({ length: 21 }, (_, i) => {
              const plates = [1, 3, 4, 7, 8, 10, 12, 13, 15, 16, 18].includes(i);
              const missed = i === 19;
              return (
                <View key={i} style={[styles.day, { width: (w - space.lg * 2 - 6 * 6) / 7 }, plates && styles.dayOn]}>
                  {plates ? <Text style={styles.dayEmoji}>{['🍜', '🥗', '🍕', '🍣'][i % 4]}</Text> : null}
                  {missed ? <Icon ios="plus" md="add" size={12} color={colors.accent} /> : null}
                </View>
              );
            })}
          </View>
          <View style={styles.chips}>
            <Chip icon="🗺️" text="food map" />
            <Chip icon="✓" text="been · 24" />
          </View>
        </View>
      );

    case 'done':
      return (
        <View style={[styles.hero, { width: w }]}>
          <Text style={styles.doneEmoji}>🍽️</Text>
        </View>
      );
  }
}

function Chip({ icon, text }: { icon: string; text: string }) {
  const styles = useStyles();
  return (
    <View style={styles.chip}>
      <Text style={styles.chipText}>
        {icon} {text}
      </Text>
    </View>
  );
}

function Bubble({ who, text }: { who: string; text: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.bubbleRow}>
      <View style={[styles.avatar, styles.avatarSm]}>
        <Text style={styles.avatarText}>{who[0]}</Text>
      </View>
      <View style={styles.bubble}>
        <Text style={styles.bubbleText}>
          <Text style={styles.bubbleWho}>{who} </Text>
          {text}
        </Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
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
  art: { alignItems: 'center', marginBottom: space.xl, minHeight: 220, justifyContent: 'center' },
  eyebrow: { ...type.eyebrow, color: c.accent },
  title: { ...type.title, color: c.text },
  body: { ...type.body, color: c.textMuted },
  tips: { gap: space.sm, marginTop: space.sm },
  tip: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  tipDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: c.accent, marginTop: 8 },
  tipText: { ...type.body, fontSize: 14, lineHeight: 20, color: c.text, flex: 1 },
  doneActions: { gap: space.sm, marginTop: space.lg },
  bottom: { paddingHorizontal: gutter, gap: space.lg, paddingTop: space.md },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  dot: { height: 6, borderRadius: 3, backgroundColor: c.accent },
  nav: { flexDirection: 'row', gap: space.md },
  navBtn: { flex: 1 },

  // Drawings
  hero: { alignItems: 'center', paddingVertical: space.xl, gap: space.xs },
  wordmark: { fontFamily: fonts.serifMedium, fontSize: 52, letterSpacing: -1.5, color: c.accent },
  tagline: { fontFamily: fonts.serifItalic, fontSize: 20, color: c.textMuted },
  emojiRow: { flexDirection: 'row', gap: space.md, marginTop: space.xl },
  heroEmoji: { fontSize: 34 },
  doneEmoji: { fontSize: 96 },
  cardArt: {
    backgroundColor: c.card,
    borderRadius: radii.lg,
    padding: space.lg,
    gap: space.md,
    borderWidth: 1,
    borderColor: c.hairline,
  },
  photo: {
    borderRadius: radii.md,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  blurred: { opacity: 0.7 },
  bigEmoji: { fontSize: 88 },
  midEmoji: { fontSize: 56 },
  selfie: {
    position: 'absolute',
    top: space.md,
    left: space.md,
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: c.bg,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selfieEmoji: { fontSize: 28 },
  caption: { ...type.body, color: c.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.pill, backgroundColor: c.accentSoft },
  chipText: { fontFamily: fonts.medium, fontSize: 12, color: c.accent },
  fab: {
    position: 'absolute',
    right: -10,
    bottom: -14,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row2: { flexDirection: 'row', gap: space.md },
  lockCard: { gap: space.sm },
  small: { fontFamily: fonts.medium, fontSize: 12, color: c.textMuted },
  emojiBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: c.bg,
    borderRadius: radii.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  reactEmoji: { fontSize: 24 },
  bubbleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bubble: { flex: 1, backgroundColor: c.bg, borderRadius: radii.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  bubbleText: { ...type.body, fontSize: 14, lineHeight: 19, color: c.text },
  bubbleWho: { fontFamily: fonts.semibold },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSm: { width: 28, height: 28, borderRadius: 14 },
  avatarText: { fontFamily: fonts.bold, fontSize: 14, color: c.accent },
  personName: { ...type.name, color: c.text },
  pillBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.pill, backgroundColor: c.accent },
  pillBtnText: { fontFamily: fonts.semibold, fontSize: 12, color: c.onAccent, textAlign: 'center' },
  wideBtn: { paddingVertical: 10 },
  spotHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  spotName: { ...type.place, color: c.text },
  slider: { height: 6, borderRadius: 3, backgroundColor: c.fill, marginVertical: space.sm },
  sliderFill: { height: 6, borderRadius: 3, backgroundColor: c.accent },
  sliderKnob: {
    position: 'absolute',
    top: -7,
    width: 20,
    height: 20,
    marginLeft: -10,
    borderRadius: 10,
    backgroundColor: c.bg,
    borderWidth: 2,
    borderColor: c.accent,
  },
  reviewText: { ...type.body, fontSize: 14, lineHeight: 20, color: c.text },
  voteRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  votePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: c.fill,
  },
  votePillOn: { backgroundColor: c.accentSoft },
  voteText: { fontFamily: fonts.semibold, fontSize: 12, color: c.textMuted },
  mapArt: { borderRadius: radii.lg, backgroundColor: c.fill, overflow: 'hidden', borderWidth: 1, borderColor: c.hairline },
  pin: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: c.bg,
    borderWidth: 1,
    borderColor: c.hairline,
  },
  pinEmoji: { fontSize: 13 },
  pinScore: { fontFamily: fonts.serifMedium, fontSize: 14, color: c.accent },
  mapChips: { position: 'absolute', left: space.md, bottom: space.md, flexDirection: 'row', gap: 6 },
  monthLabel: { ...type.eyebrow, color: c.textMuted },
  calendar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  day: {
    aspectRatio: 1,
    borderRadius: radii.sm,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayOn: { backgroundColor: c.accentSoft },
  dayEmoji: { fontSize: 14 },
}));
