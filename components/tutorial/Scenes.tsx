import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { ScoreBadge } from '@/components/recs/kit';
import { Bump, Burst, decorative, Emoji, Land, OnScreen, Pulse, useBeats, usePlay } from '@/components/tutorial/motion';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { CELEBRATE, type Beat } from '@/lib/hapticPatterns';
import { buzz } from '@/lib/haptics';
import type { TutorialArt } from '@/lib/tutorial';

/** Every drawing fits this height, so the words under it never jump from page to page. */
export const SCENE_HEIGHT = 256;

/** The invite page draws its own table (components/InviteTable.tsx), because it fills with real invites. */
type SceneArt = Exclude<TutorialArt, 'invite'>;

type SceneProps = {
  width: number;
  /** Called once the person has done the thing the page asks them to try. */
  onTried: () => void;
};

/**
 * Small working drawings of each screen, built from the app's own colors and type so they match light and dark mode.
 * Each one plays as it mounts, and answers when it's touched.
 */
export function Scene({ kind, ...props }: SceneProps & { kind: SceneArt }) {
  const Body = SCENES[kind];
  return <Body {...props} />;
}

const LETTERS = [...'good eats.'];
const TABLE = ['🍜', '🌮', '🍣', '🥐', '🍕'];
const WELCOME_BEATS: Beat[] = [...TABLE.map((_, i): Beat => [640 + i * 110, 'soft']), [1220, 'tap']];

function Welcome() {
  const styles = useStyles();
  useBeats(WELCOME_BEATS);
  return (
    <View {...decorative} style={styles.hero}>
      <View style={styles.wordmark}>
        {LETTERS.map((letter, i) => (
          <Land key={i} delay={60 + i * 45} dy={26} from={1}>
            <Text allowFontScaling={false} style={styles.letter}>
              {letter === ' ' ? '\u00A0' : letter}
            </Text>
          </Land>
        ))}
      </View>
      <Land delay={560} dy={8} from={1}>
        <Text style={styles.tagline}>for foodies</Text>
      </Land>
      <View style={styles.table}>
        {TABLE.map((e, i) => (
          <Land key={e} delay={560 + i * 110} dy={-60} from={0.6}>
            <Hop emoji={e} />
          </Land>
        ))}
      </View>
    </View>
  );
}

function Hop({ emoji }: { emoji: string }) {
  const [run, setRun] = useState(0);
  return (
    <PressableScale
      hitSlop={6}
      onPress={() => {
        buzz.pop();
        setRun((n) => n + 1);
      }}
    >
      <Bump run={run}>
        <Emoji size={36}>{emoji}</Emoji>
      </Bump>
    </PressableScale>
  );
}

function Post({ width, onTried }: SceneProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [taken, setTaken] = useState(false);
  const play = usePlay();
  const flash = useSharedValue(0);
  const flashing = useAnimatedStyle(() => ({ opacity: flash.value }));

  const snap = () => {
    if (taken) return;
    flash.value = withSequence(withTiming(0.9, { duration: 50 }), withTiming(0, { duration: 260 }));
    play([
      [0, 'tap'],
      [380, 'soft'],
      [620, 'soft'],
      [860, 'success'],
    ]);
    setTaken(true);
    onTried();
  };

  return (
    <View style={[styles.finder, { width: Math.min(width, 300) }]}>
      <Bump run={taken ? 1 : 0}>
        <Emoji size={104}>🍜</Emoji>
      </Bump>
      <Land show={taken} delay={320} dx={-50} dy={0} style={styles.selfie}>
        <Emoji size={30}>😋</Emoji>
      </Land>
      {taken ? (
        <View style={styles.finderChips}>
          <Land delay={560}>
            <Chip icon="📍" text="ippudo" />
          </Land>
          <Land delay={640}>
            <Chip icon="♪" text="add a song" />
          </Land>
          <Land delay={720}>
            <Chip icon="👥" text="with maya" />
          </Land>
        </View>
      ) : (
        <View style={styles.shutterWrap}>
          <Pulse size={58} color={colors.accent} on />
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="try the shutter"
            pressedScale={0.86}
            hitSlop={14}
            onPress={snap}
            style={styles.shutter}
          >
            <View style={styles.shutterInner} />
          </PressableScale>
        </View>
      )}
      <Animated.View pointerEvents="none" style={[styles.flash, flashing]} />
    </View>
  );
}

function Unlock({ width, onTried }: SceneProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [posted, setPosted] = useState(false);
  const play = usePlay();
  const card = (Math.min(width, 340) - space.md) / 2;
  const cover = useSharedValue(1);
  const shake = useSharedValue(0);
  const covering = useAnimatedStyle(() => ({ opacity: cover.value }));
  const lock = useAnimatedStyle(() => ({ transform: [{ rotate: `${shake.value}deg` }] }));

  const post = () => {
    if (posted) return;
    setPosted(true);
    shake.value = withDelay(
      320,
      withSequence(withRepeat(withTiming(14, { duration: 70 }), 4, true), withTiming(0, { duration: 70 }))
    );
    cover.value = withDelay(700, withTiming(0, { duration: 320 }));
    play([
      [0, 'tap'],
      [330, 'tick'],
      [470, 'tick'],
      [610, 'tick'],
      [740, 'success'],
    ]);
    onTried();
  };

  return (
    <View style={styles.pair}>
      <Land dx={-30} dy={0} style={{ width: card, gap: space.sm }}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={posted ? 'your plate, posted' : 'try adding your plate'}
          accessibilityState={{ disabled: posted }}
          disabled={posted}
          onPress={post}
          style={[styles.plate, !posted && styles.plateEmpty]}
        >
          {posted ? (
            <Land from={0.4} dy={0}>
              <Emoji size={64}>🌮</Emoji>
            </Land>
          ) : (
            <View style={styles.plusWrap}>
              <Pulse size={48} color={colors.accent} on />
              <View style={styles.plus}>
                <Icon ios="plus" md="add" size={22} color={colors.onAccent} />
              </View>
            </View>
          )}
        </PressableScale>
        <Text style={styles.small}>{posted ? 'you · just now' : 'your plate'}</Text>
      </Land>
      <Land dx={30} dy={0} delay={90} style={{ width: card, gap: space.sm }}>
        <View style={styles.plate}>
          <Bump run={posted ? 1 : 0}>
            <Emoji size={64}>🥗</Emoji>
          </Bump>
          <Animated.View style={[styles.cover, covering]}>
            <Animated.View style={lock}>
              <Icon ios="lock.fill" md="lock" size={26} color={colors.textMuted} />
            </Animated.View>
          </Animated.View>
        </View>
        <Text style={[styles.small, posted && { color: colors.accent }]}>
          {posted ? 'maya · unlocked' : 'post to see maya’s'}
        </Text>
      </Land>
    </View>
  );
}

const REACT_BEATS: Beat[] = [
  [120, 'soft'],
  [420, 'soft'],
];
const REACTIONS = ['😍', '😋', '🤤', '🔥', '😂', '👏'];

function Reactions({ width, onTried }: SceneProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [mine, setMine] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  useBeats(REACT_BEATS);
  return (
    <View style={[styles.stack, { width: Math.min(width, 320) }]}>
      <View style={styles.reactPlate}>
        <Emoji size={60}>🍝</Emoji>
        <Burst run={run} emoji={Array.from({ length: 8 }, () => mine ?? '')} reach={96} />
        <Land show={Boolean(mine)} from={0.3} dy={0} style={styles.reactBadge}>
          <Emoji size={18}>{mine ?? ' '}</Emoji>
        </Land>
      </View>
      <Land delay={60}>
        <View style={styles.emojiBar}>
          {REACTIONS.map((e) => (
            <PressableScale
              key={e}
              accessibilityRole="button"
              accessibilityLabel={`react with ${e}`}
              accessibilityState={{ selected: mine === e }}
              pressedScale={0.8}
              hitSlop={{ top: 10, bottom: 10, left: 3, right: 3 }}
              onPress={() => {
                buzz.pop();
                setMine(e);
                setRun((n) => n + 1);
                onTried();
              }}
              style={mine === e && styles.emojiOn}
            >
              <Emoji size={25}>{e}</Emoji>
            </PressableScale>
          ))}
        </View>
      </Land>
      <Land delay={360} dx={-24} dy={0}>
        <View style={styles.bubble}>
          <Text style={styles.bubbleText}>
            <Text style={styles.strong}>ben </Text>
            <Text style={{ color: colors.accent }}>@you</Text> save me a bite
          </Text>
        </View>
      </Land>
    </View>
  );
}

const PEOPLE = [
  ['maya', 'hasn’t eaten yet', 'nudge 👋'],
  ['ben', 'requested you', 'accept'],
  ['sam', 'from your contacts', 'add'],
] as const;
const DONE = ['nudged', 'in your circle', 'requested'];
const CIRCLE_BEATS: Beat[] = [
  [60, 'soft'],
  [190, 'soft'],
  [320, 'soft'],
];
const VERBS = ['nudge', 'accept', 'add'];

function Circle({ width, onTried }: SceneProps) {
  const styles = useStyles();
  const [done, setDone] = useState<number[]>([]);
  useBeats(CIRCLE_BEATS);
  return (
    <View style={[styles.stack, { width: Math.min(width, 340) }]}>
      {PEOPLE.map(([name, meta, action], i) => {
        const on = done.includes(i);
        return (
          <Land key={name} delay={i * 130} dx={40} dy={0}>
            <View style={styles.person}>
              <Bump run={on ? 1 : 0}>
                <View style={styles.avatar}>
                  <Text allowFontScaling={false} style={styles.avatarText}>
                    {name[0]}
                  </Text>
                </View>
              </Bump>
              <View style={styles.fill}>
                <Text style={styles.personName}>{name}</Text>
                <Text style={styles.small}>{meta}</Text>
              </View>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={on ? `${name}, ${DONE[i]}` : `${VERBS[i]} ${name}`}
                accessibilityState={{ disabled: on }}
                pressedScale={0.92}
                hitSlop={8}
                disabled={on}
                onPress={() => {
                  if (i === 0) buzz.knock();
                  else buzz.success();
                  setDone((d) => [...d, i]);
                  if (i === 0) onTried();
                }}
                style={[styles.pill, on && styles.pillDone]}
              >
                <Text style={[styles.pillText, on && styles.pillTextDone]}>{on ? DONE[i] : action}</Text>
              </PressableScale>
            </View>
          </Land>
        );
      })}
    </View>
  );
}

const SCORES = [1, 2, 3, 4, 5];

function Rate({ width, onTried }: SceneProps) {
  const styles = useStyles();
  const [score, setScore] = useState(3);
  const play = usePlay();
  const [run, setRun] = useState(0);
  const w = Math.min(width, 340);
  const track = w - 2 - space.lg * 2;
  const at = useSharedValue(0);
  useEffect(() => {
    at.value = withSpring((score - 1) / (SCORES.length - 1), {
      damping: 15,
      stiffness: 180,
      // It stops at the end of the track rather than swinging past it.
      overshootClamping: true,
    });
  }, [score, at]);
  const fill = useAnimatedStyle(() => ({ width: KNOB / 2 + Math.max(0, at.value) * (track - KNOB) }));
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: at.value * (track - KNOB) }] }));
  return (
    <Land style={[styles.card, { width: w }]}>
      <View style={styles.spotHead}>
        <View>
          <Text style={styles.spotName}>joe’s pizza</Text>
          <Text style={styles.small}>pizza · $ · 0.3 mi</Text>
        </View>
        <Bump run={run}>
          <ScoreBadge score={score} />
        </Bump>
      </View>
      <View style={styles.track}>
        <View style={styles.rail} />
        <Animated.View style={[styles.railFill, fill]} />
        <Animated.View style={[styles.knob, knob]} />
      </View>
      <View style={styles.marks}>
        {SCORES.map((n) => (
          <PressableScale
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`score ${n}`}
            accessibilityState={{ selected: n === score }}
            pressedScale={0.85}
            hitSlop={{ top: 48, bottom: 12, left: 10, right: 10 }}
            onPress={() => {
              if (n === 5) play(CELEBRATE);
              else buzz.pop();
              setScore(n);
              setRun((r) => r + 1);
              onTried();
            }}
            style={styles.mark}
          >
            <Text style={[styles.markText, n === score && styles.markOn]}>{n}</Text>
          </PressableScale>
        ))}
      </View>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Burst run={score === 5 ? run : 0} emoji={['🍕', '⭐', '🍕', '⭐', '🍕', '⭐', '🍕', '⭐']} reach={130} />
      </View>
    </Land>
  );
}

const PINS = [
  { left: 0.08, top: 0.12, score: 4.7, emoji: '🍣', name: 'the sushi spot' },
  { left: 0.62, top: 0.1, score: 4.2, emoji: '☕', name: 'the coffee spot' },
  { left: 0.36, top: 0.4, score: 4.9, emoji: '🍕', name: 'the pizza spot' },
  { left: 0.68, top: 0.55, score: 3.8, emoji: '🌮', name: 'the taco spot' },
  { left: 0.06, top: 0.62, score: 4.4, emoji: '🍜', name: 'the ramen spot' },
];
const PIN_BEATS = PINS.map((_, i): Beat => [150 + i * 130, 'soft']);

function Recs({ width, onTried }: SceneProps) {
  const styles = useStyles();
  const [saved, setSaved] = useState<string[]>([]);
  const w = Math.min(width, 340);
  useBeats(PIN_BEATS);
  return (
    <View style={[styles.map, { width: w }]}>
      <View style={[styles.road, { top: '34%', transform: [{ rotate: '-8deg' }] }]} />
      <View style={[styles.road, { top: '70%', transform: [{ rotate: '5deg' }] }]} />
      <View style={[styles.road, styles.avenue]} />
      {PINS.map((pin, i) => {
        const on = saved.includes(pin.emoji);
        return (
          <Land
            key={pin.emoji}
            delay={80 + i * 130}
            dy={-70}
            style={{ position: 'absolute', left: pin.left * w, top: pin.top * SCENE_HEIGHT }}
          >
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`save ${pin.name}, ${pin.score.toFixed(1)}`}
              accessibilityState={{ selected: on }}
              pressedScale={0.9}
              hitSlop={8}
              onPress={() => {
                buzz.pop();
                setSaved((s) => (on ? s.filter((e) => e !== pin.emoji) : [...s, pin.emoji]));
                onTried();
              }}
              style={[styles.pin, on && styles.pinOn]}
            >
              <Emoji size={15}>{pin.emoji}</Emoji>
              <Text allowFontScaling={false} style={[styles.pinScore, on && styles.pinScoreOn]}>
                {pin.score.toFixed(1)}
              </Text>
            </PressableScale>
          </Land>
        );
      })}
      <View style={styles.mapChip}>
        <Bump run={saved.length}>
          <Chip icon="🔖" text={saved.length ? `want to try · ${saved.length}` : 'want to try'} />
        </Bump>
      </View>
    </View>
  );
}

const PLATES = [1, 3, 4, 7, 8, 10, 12, 13, 15, 16, 18];
const EMPTY_DAY = 19;
const DAY_BEATS = PLATES.filter((_, i) => i % 2 === 0).map((_, i): Beat => [160 + i * 110, 'tick']);

function You({ width, onTried }: SceneProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [filled, setFilled] = useState(false);
  const play = usePlay();
  const w = Math.min(width, 320);
  const day = Math.floor((w - 2 - space.lg * 2 - 6 * 6) / 7);
  useBeats(DAY_BEATS);
  return (
    <View style={[styles.card, { width: w }]}>
      <Text style={styles.month}>this month</Text>
      <View style={styles.calendar}>
        {Array.from({ length: 21 }, (_, i) => {
          const nth = PLATES.indexOf(i);
          if (i === EMPTY_DAY) {
            return (
              <PressableScale
                key={i}
                accessibilityRole="button"
                accessibilityLabel={filled ? 'meal added' : 'add a meal to the empty day'}
                accessibilityState={{ disabled: filled }}
                pressedScale={0.85}
                hitSlop={8}
                disabled={filled}
                onPress={() => {
                  play([
                    [0, 'tap'],
                    [160, 'success'],
                  ]);
                  setFilled(true);
                  onTried();
                }}
                style={[styles.day, { width: day, height: day }, filled ? styles.dayOn : styles.dayEmpty]}
              >
                {filled ? (
                  <Land from={0.2} dy={0}>
                    <Emoji size={17}>🌮</Emoji>
                  </Land>
                ) : (
                  <Icon ios="plus" md="add" size={14} color={colors.accent} />
                )}
              </PressableScale>
            );
          }
          return (
            <View key={i} style={[styles.day, { width: day, height: day }]}>
              {nth >= 0 ? (
                <Land delay={120 + nth * 55} from={0.2} dy={0} style={[styles.dayFill, styles.dayOn]}>
                  <Emoji size={17}>{['🍜', '🥗', '🍕', '🍣'][nth % 4]}</Emoji>
                </Land>
              ) : null}
            </View>
          );
        })}
      </View>
      <View style={styles.chips}>
        <Chip icon="🗺️" text="food map" />
        <Chip icon="✓" text={`plates · ${PLATES.length + (filled ? 1 : 0)}`} />
      </View>
    </View>
  );
}

const PARTY = ['🍜', '🌮', '🍣', '🥐', '🍕', '🥗', '☕', '🍝', '🍩', '🥟'];

function Done() {
  const styles = useStyles();
  const [run, setRun] = useState(0);
  const still = useReducedMotion();
  const onScreen = useContext(OnScreen);
  const play = usePlay();
  const thrown = useRef(false);
  const throwFood = () => {
    thrown.current = true;
    play(CELEBRATE);
    setRun((n) => n + 1);
  };
  const arrive = useRef(throwFood);
  arrive.current = throwFood;
  useEffect(() => {
    if (still || !onScreen || thrown.current) return;
    const timer = setTimeout(() => arrive.current(), 320);
    return () => clearTimeout(timer);
  }, [still, onScreen]);
  return (
    <View {...decorative} style={styles.hero}>
      <Burst run={run} emoji={PARTY} reach={125} />
      <Land from={0.3} dy={0}>
        <PressableScale pressedScale={0.9} onPress={throwFood}>
          <Bump run={run}>
            <Emoji size={96}>🍽️</Emoji>
          </Bump>
        </PressableScale>
      </Land>
    </View>
  );
}

const SCENES: Record<SceneArt, (props: SceneProps) => ReactNode> = {
  welcome: Welcome,
  post: Post,
  unlock: Unlock,
  react: Reactions,
  circle: Circle,
  rate: Rate,
  recs: Recs,
  you: You,
  done: Done,
};

function Chip({ icon, text }: { icon: string; text: string }) {
  const styles = useStyles();
  return (
    <View style={styles.chip}>
      <Text allowFontScaling={false} style={styles.chipText}>
        {icon} {text}
      </Text>
    </View>
  );
}

const KNOB = 24;

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  hero: { height: SCENE_HEIGHT, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  wordmark: { flexDirection: 'row' },
  letter: { fontFamily: fonts.serifMedium, fontSize: 56, lineHeight: 68, letterSpacing: -1.5, color: c.accent },
  tagline: { fontFamily: fonts.serifItalic, fontSize: 20, color: c.textMuted },
  table: { flexDirection: 'row', gap: space.md, marginTop: space.xl },
  finder: {
    height: SCENE_HEIGHT,
    borderRadius: radii.xl,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: space.xxl,
    overflow: 'hidden',
  },
  flash: { ...StyleSheet.absoluteFill, backgroundColor: '#FFFFFF' },
  selfie: {
    position: 'absolute',
    top: space.md,
    left: space.md,
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: c.bg,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterWrap: { position: 'absolute', bottom: space.lg, width: 58, height: 58, alignItems: 'center', justifyContent: 'center' },
  shutter: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 3,
    borderColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.accent },
  finderChips: { position: 'absolute', bottom: space.lg, flexDirection: 'row', gap: 6 },
  chips: { flexDirection: 'row', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.pill, backgroundColor: c.scheme === 'dark' ? '#1D302D' : c.accentSoft },
  chipText: { fontFamily: fonts.medium, fontSize: 12, color: c.accent },
  pair: { flexDirection: 'row', gap: space.md },
  plate: {
    height: 190,
    borderRadius: radii.lg,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  plateEmpty: { backgroundColor: 'transparent', borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.textFaint },
  plusWrap: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  plus: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' },
  small: { fontFamily: fonts.medium, fontSize: 12, color: c.textMuted },
  stack: { gap: space.md },
  reactPlate: { height: 118, borderRadius: radii.lg, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' },
  reactBadge: {
    position: 'absolute',
    right: space.md,
    bottom: -14,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.bg,
    borderWidth: 1,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: c.card,
    borderRadius: radii.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: c.hairline,
  },
  emojiOn: { backgroundColor: c.accentSoft, borderRadius: radii.pill },
  bubble: {
    alignSelf: 'flex-start',
    backgroundColor: c.fill,
    borderRadius: radii.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  bubbleText: { ...type.body, fontSize: 14, lineHeight: 19, color: c.text },
  strong: { fontFamily: fonts.semibold },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: c.card,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.hairline,
    padding: space.md,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.bold, fontSize: 15, color: c.accent },
  personName: { ...type.name, color: c.text },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.pill, backgroundColor: c.accent },
  pillDone: { backgroundColor: c.accentSoft },
  pillText: { fontFamily: fonts.semibold, fontSize: 13, color: c.onAccent },
  pillTextDone: { color: c.accent },
  card: {
    backgroundColor: c.card,
    borderRadius: radii.lg,
    padding: space.lg,
    gap: space.md,
    borderWidth: 1,
    borderColor: c.hairline,
  },
  spotHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  spotName: { ...type.place, color: c.text },
  track: { height: KNOB, justifyContent: 'center', marginTop: space.md },
  rail: { position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 3, backgroundColor: c.fill },
  railFill: { position: 'absolute', left: 0, height: 6, borderRadius: 3, backgroundColor: c.accent },
  knob: { width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: c.bg, borderWidth: 2, borderColor: c.accent },
  marks: { flexDirection: 'row', justifyContent: 'space-between' },
  mark: { width: KNOB, alignItems: 'center' },
  markText: { fontFamily: fonts.semibold, fontSize: 14, color: c.textFaint },
  markOn: { color: c.accent },
  map: {
    height: SCENE_HEIGHT,
    borderRadius: radii.lg,
    backgroundColor: c.fill,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: c.hairline,
  },
  road: { position: 'absolute', left: -20, right: -20, height: 10, backgroundColor: c.bg, opacity: 0.8 },
  avenue: { left: '52%', right: undefined, width: 10, height: undefined, top: -20, bottom: -20, transform: [{ rotate: '12deg' }] },
  pin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: c.bg,
    borderWidth: 1,
    borderColor: c.hairline,
  },
  pinOn: { backgroundColor: c.accent, borderColor: c.accent },
  pinScore: { fontFamily: fonts.serifMedium, fontSize: 15, color: c.accent },
  pinScoreOn: { color: c.onAccent },
  mapChip: { position: 'absolute', left: space.md, bottom: space.md },
  month: { ...type.eyebrow, color: c.textMuted },
  calendar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  day: { borderRadius: radii.sm, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' },
  dayFill: { ...StyleSheet.absoluteFill, borderRadius: radii.sm, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: c.accentSoft },
  dayEmpty: { backgroundColor: 'transparent', borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.accent },
}));
