import { useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Burst, Emoji, Land, OnScreen, Pulse, decorative, usePlay } from '@/components/tutorial/motion';
import { Avatar } from '@/components/ui/Avatar';
import { Pane } from '@/components/ui/Glass';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, glassPane, passInks, type } from '@/constants/theme';
import type { Beat } from '@/lib/hapticPatterns';
import { INVITE_GOAL } from '@/lib/invite';
import type { Guest } from '@/lib/useInvites';

const HEIGHT = 256;
const RADIUS = 28;
const SEAT = 66;
const SEATS = Array.from({ length: INVITE_GOAL }, (_, i) => i);
/** Stands in for a face when the invite went through the share sheet, which doesn't say who got it. */
const FACES = ['😋', '🤤', '😍'];
const PARTY = ['✨', '🥂', '✨', '🍽️', '✨', '🥂', '✨', '🍽️'];

const ARRIVE: readonly Beat[] = [
  [0, 'soft'],
  [260, 'tap'],
  [480, 'soft'],
];
/** The last seat fills, the pass turns over once, and lands gold. */
const TABLE_SET: readonly Beat[] = [
  [0, 'soft'],
  [260, 'tap'],
  [700, 'tick'],
  [980, 'tick'],
  [1260, 'tick'],
  [1640, 'success'],
];
const FLIP_AT = 600;
const FLIP_MS = 1100;

/**
 * Your table as a glass pass with three seats to give out. It sways a little, light runs across it with each invite,
 * and filling the last seat flips it over and turns it gold. Empty seats invite when tapped.
 */
export function InvitePass({
  width,
  guests,
  name,
  username,
  photo,
  onSeat,
}: {
  width: number;
  guests: Guest[];
  name: string;
  username: string | null;
  photo?: string | null;
  onSeat: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const glass = glassPane(colors);
  const play = usePlay();
  const still = useReducedMotion();
  const onScreen = useContext(OnScreen);
  const sway = useSharedValue(0);
  const flip = useSharedValue(0);
  const shine = useSharedValue(0);
  const seen = useRef(guests.length);
  const [party, setParty] = useState(0);
  const [gold, setGold] = useState(guests.length >= INVITE_GOAL);
  const filled = Math.min(guests.length, INVITE_GOAL);

  useEffect(() => {
    if (!onScreen || still) return;
    sway.value = withRepeat(withTiming(1, { duration: 3400, easing: Easing.inOut(Easing.sin) }), -1, true);
    // Catches the light once as the page arrives.
    shine.value = 0;
    shine.value = withDelay(500, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }));
    return () => {
      sway.value = withTiming(0.5, { duration: 300 });
    };
  }, [onScreen, still, sway, shine]);

  useEffect(() => {
    if (guests.length <= seen.current) return;
    const full = seen.current < INVITE_GOAL && guests.length >= INVITE_GOAL;
    seen.current = guests.length;
    shine.value = 0;
    shine.value = withDelay(full ? FLIP_AT + FLIP_MS - 100 : 220, withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }));
    if (!full) {
      play(ARRIVE);
      if (guests.length > INVITE_GOAL) setParty((n) => n + 1);
      return;
    }
    play(TABLE_SET);
    flip.value = 0;
    flip.value = withDelay(FLIP_AT, withTiming(360, { duration: FLIP_MS, easing: Easing.inOut(Easing.cubic) }));
    // Turns gold while its back is showing.
    const turned = setTimeout(() => setGold(true), FLIP_AT + FLIP_MS / 2);
    const landed = setTimeout(() => setParty((n) => n + 1), FLIP_AT + FLIP_MS - 120);
    return () => {
      clearTimeout(turned);
      clearTimeout(landed);
      setGold(true);
    };
  }, [guests.length, play, flip, shine]);

  const front = useAnimatedStyle(() => ({
    transform: [
      { perspective: 900 },
      { rotateX: `${interpolate(sway.value, [0, 1], [3, -3])}deg` },
      { rotateY: `${interpolate(sway.value, [0, 1], [-5, 5]) + flip.value}deg` },
    ],
  }));
  const back = useAnimatedStyle(() => ({
    opacity: flip.value > 0 && flip.value < 360 ? 1 : 0,
    transform: [
      { perspective: 900 },
      { rotateX: `${interpolate(sway.value, [0, 1], [3, -3])}deg` },
      { rotateY: `${interpolate(sway.value, [0, 1], [-5, 5]) + flip.value + 180}deg` },
    ],
  }));
  const shining = useAnimatedStyle(() => ({
    opacity: interpolate(shine.value, [0, 0.15, 0.85, 1], [0, 1, 1, 0]),
    transform: [{ translateX: interpolate(shine.value, [0, 1], [-150, width + 60]) }, { rotate: '18deg' }],
  }));
  const metal = gold ? glass.gold : glass.ink;

  return (
    <View style={{ width, height: HEIGHT }}>
      <Animated.View {...decorative} pointerEvents="none" style={[styles.pass, styles.back, gold && { borderColor: glass.gold }, back]}>
        <Pane radius={RADIUS} />
        <Text allowFontScaling={false} style={styles.backMark}>
          good eats<Text style={{ color: metal }}>.</Text>
        </Text>
      </Animated.View>

      <Animated.View style={[styles.pass, gold && { borderColor: glass.gold }, front]}>
        <Pane radius={RADIUS} />
        <View {...decorative} pointerEvents="none" style={styles.clip}>
          <Animated.View style={[styles.shine, shining]}>
            <LinearGradient
              colors={['rgba(255, 255, 255, 0)', glass.shine, 'rgba(255, 255, 255, 0)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.fill}
            />
          </Animated.View>
        </View>

        <View style={styles.row}>
          <Text allowFontScaling={false} style={styles.mark}>
            good eats<Text style={{ color: metal }}>.</Text>
          </Text>
          <View style={styles.chip}>
            <Icon ios={gold ? 'checkmark.seal.fill' : 'lock.fill'} md={gold ? 'verified' : 'lock'} size={11} color={metal} />
            <Text allowFontScaling={false} style={[styles.chipText, { color: metal }]}>
              {gold ? 'table’s set' : 'private table'}
            </Text>
          </View>
        </View>

        <View style={styles.seats}>
          {SEATS.map((i) => {
            const guest = guests[i];
            const label = guest?.name?.toLowerCase();
            return (
              <View key={i} style={styles.seat}>
                {guest ? (
                  // Up from the buttons below, so it looks like the invite just sent.
                  <Land dy={130} from={0.4}>
                    <View
                      accessible
                      accessibilityLabel={`${label ?? 'a friend'}, invited`}
                      style={[styles.circle, styles.taken]}
                    >
                      <LinearGradient colors={['rgba(255, 255, 255, 0.24)', 'rgba(255, 255, 255, 0)']} style={styles.round} />
                      {label ? (
                        <Text allowFontScaling={false} style={styles.initial}>
                          {[...label][0]}
                        </Text>
                      ) : (
                        <Emoji size={30}>{FACES[i]}</Emoji>
                      )}
                    </View>
                  </Land>
                ) : (
                  <View style={styles.pulse}>
                    {i === filled ? <Pulse size={SEAT} color={colors.accent} on={onScreen} /> : null}
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel="empty seat, invite a friend"
                      pressedScale={0.88}
                      onPress={onSeat}
                      style={styles.circle}
                    >
                      <Icon ios="plus" md="add" size={22} color={i === filled ? colors.text : glass.soft} />
                    </PressableScale>
                  </View>
                )}
                <Text {...decorative} allowFontScaling={false} numberOfLines={1} style={[styles.seatName, guest && styles.seatTaken]}>
                  {guest ? (label ?? 'invited') : `seat ${i + 1}`}
                </Text>
              </View>
            );
          })}
        </View>

        <View style={styles.rule} />
        <View style={styles.row}>
          <View style={styles.hostRow}>
            <Avatar name={name} path={photo} size={30} />
            <View style={styles.hostText}>
              <Text allowFontScaling={false} style={styles.small}>
                hosted by
              </Text>
              <Text allowFontScaling={false} numberOfLines={1} style={styles.host}>
                {username ? `@${username}` : 'you'}
              </Text>
            </View>
          </View>
          <View
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel={`${filled} of ${INVITE_GOAL} friends invited`}
            style={styles.tally}
          >
            <Text allowFontScaling={false} style={styles.small}>
              seats given
            </Text>
            <Text allowFontScaling={false} style={[styles.count, { color: metal }]}>
              {guests.length > INVITE_GOAL ? guests.length : `${filled} of ${INVITE_GOAL}`}
            </Text>
          </View>
        </View>
      </Animated.View>
      <Burst run={party} emoji={PARTY} reach={165} />
    </View>
  );
}

const useStyles = makeStyles((c) => {
  const glass = glassPane(c);
  return {
    fill: { flex: 1 },
    pass: {
      ...StyleSheet.absoluteFill,
      borderRadius: RADIUS,
      borderWidth: 1,
      borderColor: glass.edge,
      boxShadow: `${glass.rim}, ${glass.shadow}`,
      paddingHorizontal: 20,
      paddingVertical: 17,
      justifyContent: 'space-between',
      backfaceVisibility: 'hidden',
    },
    back: { alignItems: 'center', justifyContent: 'center' },
    backMark: { fontFamily: fonts.serifMedium, fontSize: 44, letterSpacing: -1.2, color: c.text },
    clip: { ...StyleSheet.absoluteFill, borderRadius: RADIUS, overflow: 'hidden' },
    shine: { position: 'absolute', top: -60, bottom: -60, width: 90 },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    mark: { fontFamily: fonts.serifMedium, fontSize: 21, lineHeight: 26, letterSpacing: -0.5, color: c.text },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: glass.well,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: glass.edge,
    },
    chipText: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14 },
    seats: { flexDirection: 'row', justifyContent: 'space-around' },
    seat: { width: 90, alignItems: 'center', gap: 6 },
    pulse: { width: SEAT, height: SEAT },
    circle: {
      width: SEAT,
      height: SEAT,
      borderRadius: SEAT / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: glass.well,
      borderWidth: 1,
      borderColor: glass.edge,
      boxShadow: 'inset 0px 2px 6px rgba(255, 255, 255, 0.18)',
    },
    // Dark glass with a gold rim in both modes, like the picture the friend gets.
    taken: { backgroundColor: passInks.bg, borderColor: passInks.gold },
    round: { ...StyleSheet.absoluteFill, borderRadius: SEAT / 2 },
    initial: { fontFamily: fonts.serifMedium, fontSize: 30, lineHeight: 38, color: passInks.text },
    seatName: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 15, color: glass.soft },
    seatTaken: { fontFamily: fonts.semibold, color: c.text },
    rule: { height: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: glass.rule },
    hostRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
    hostText: { flex: 1 },
    small: { ...type.meta, fontSize: 11, lineHeight: 14, color: glass.soft },
    host: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, color: c.text },
    tally: { alignItems: 'flex-end' },
    count: { fontFamily: fonts.serifMedium, fontSize: 18, lineHeight: 21, letterSpacing: -0.3 },
  };
});
