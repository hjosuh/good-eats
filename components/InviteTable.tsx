import { useContext, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Bump, Burst, Emoji, Land, OnScreen, Pulse, decorative, usePlay } from '@/components/tutorial/motion';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii } from '@/constants/theme';
import type { Beat } from '@/lib/hapticPatterns';
import { INVITE_GOAL } from '@/lib/invite';
import type { Guest } from '@/lib/useInvites';

const SIZE = 256;
const SEAT = 58;
const TABLE = 128;
/** Middle of the table to the middle of a seat, and to the dish in front of it. */
const REACH = (SIZE - SEAT) / 2;
const DISH_REACH = 41;
/** Clockwise from the left, in degrees. You sit at the bottom. */
const SEATS = [180, 270, 0];
const DISHES = ['🍜', '🌮', '🍣'];
/** Stands in for a face when the invite went through the share sheet, which doesn't say who got it. */
const FACES = ['😋', '🤤', '😍'];
const PARTY = ['🍜', '🎉', '🌮', '🍣', '🥐', '🎉', '🍕', '🥗', '🍩', '🥟'];

const ARRIVE: readonly Beat[] = [
  [0, 'soft'],
  [260, 'tap'],
  [520, 'soft'],
];
/** The last seat fills, the table turns once, and the food goes up. */
const TABLE_SET: readonly Beat[] = [
  [0, 'soft'],
  [260, 'tap'],
  [520, 'soft'],
  [760, 'tick'],
  [920, 'tick'],
  [1080, 'tick'],
  [1240, 'tick'],
  [1480, 'success'],
];
const SPIN_AT = 640;
const SPIN_MS = 1000;

const at = (degrees: number, reach: number, size: number, box: number) => {
  const angle = (degrees * Math.PI) / 180;
  return {
    left: box / 2 + Math.cos(angle) * reach - size / 2,
    top: box / 2 + Math.sin(angle) * reach - size / 2,
  };
};

/**
 * A table for four with you at it. Each invite sends a friend up into the next empty seat with a dish for the
 * middle, and filling the last one turns the whole table and throws a party. Empty seats invite when tapped.
 */
export function InviteTable({
  guests,
  name,
  photo,
  onSeat,
}: {
  guests: Guest[];
  name: string;
  photo?: string | null;
  onSeat: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const play = usePlay();
  const onScreen = useContext(OnScreen);
  const turn = useSharedValue(0);
  const seen = useRef(guests.length);
  const [party, setParty] = useState(0);
  const filled = Math.min(guests.length, INVITE_GOAL);

  useEffect(() => {
    if (guests.length <= seen.current) return;
    const full = seen.current < INVITE_GOAL && guests.length >= INVITE_GOAL;
    seen.current = guests.length;
    if (!full) {
      play(ARRIVE);
      // Everyone past the third gets the food thrown for them.
      if (guests.length > INVITE_GOAL) setParty((n) => n + 1);
      return;
    }
    play(TABLE_SET);
    turn.value = 0;
    turn.value = withDelay(SPIN_AT, withTiming(360, { duration: SPIN_MS, easing: Easing.inOut(Easing.cubic) }));
    const timer = setTimeout(() => setParty((n) => n + 1), SPIN_AT + SPIN_MS - 160);
    return () => clearTimeout(timer);
  }, [guests.length, play, turn]);

  const turning = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));

  return (
    <View style={styles.box}>
      <Animated.View style={[styles.ring, turning]}>
        <View {...decorative} style={styles.table}>
          {SEATS.map((degrees, i) => (
            <Land
              key={degrees}
              show={i < filled}
              delay={340}
              dy={-34}
              from={0.3}
              style={[styles.dish, at(degrees, DISH_REACH, 36, TABLE)]}
            >
              <Upright turn={turn}>
                <Emoji size={26}>{DISHES[i]}</Emoji>
              </Upright>
            </Land>
          ))}
        </View>

        {SEATS.map((degrees, i) => {
          const guest = guests[i];
          const label = guest?.name?.toLowerCase();
          return (
            <View key={degrees} style={[styles.seat, at(degrees, REACH, SEAT, SIZE)]}>
              <Upright turn={turn}>
                {guest ? (
                  // Up from the buttons below, so it looks like the invite you just sent.
                  <Land dy={150} from={0.35} style={styles.guest}>
                    <View accessible accessibilityLabel={`${label ?? 'a friend'}, invited`} style={styles.face}>
                      {label ? (
                        <Text allowFontScaling={false} style={styles.initial}>
                          {[...label][0]}
                        </Text>
                      ) : (
                        <Emoji size={28}>{FACES[i]}</Emoji>
                      )}
                    </View>
                    {label ? (
                      <View {...decorative} style={styles.tag}>
                        <Text allowFontScaling={false} numberOfLines={1} style={styles.tagText}>
                          {label}
                        </Text>
                      </View>
                    ) : null}
                  </Land>
                ) : (
                  <View style={styles.guest}>
                    {i === filled ? <Pulse size={SEAT} color={colors.accent} on={onScreen} /> : null}
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel="empty seat, invite a friend"
                      pressedScale={0.88}
                      onPress={onSeat}
                      style={[styles.empty, i === filled && styles.next]}
                    >
                      <Icon ios="plus" md="add" size={20} color={i === filled ? colors.accent : colors.textFaint} />
                    </PressableScale>
                  </View>
                )}
              </Upright>
            </View>
          );
        })}

        <View {...decorative} style={[styles.seat, at(90, REACH, SEAT, SIZE)]}>
          <Upright turn={turn}>
            <Avatar name={name} path={photo} size={SEAT} />
          </Upright>
        </View>
      </Animated.View>

      <View
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${filled} of ${INVITE_GOAL} friends invited`}
        pointerEvents="none"
        style={styles.middle}
      >
        <Bump run={guests.length}>
          <Text allowFontScaling={false} style={styles.count}>
            {guests.length > INVITE_GOAL ? guests.length : `${filled}/${INVITE_GOAL}`}
          </Text>
        </Bump>
      </View>
      <Burst run={party} emoji={PARTY} reach={135} />
    </View>
  );
}

/** Keeps what's on the table the right way up while the table turns. */
function Upright({ turn, children }: { turn: SharedValue<number>; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${-turn.value}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const useStyles = makeStyles((c) => ({
  box: { width: SIZE, height: SIZE },
  ring: { width: SIZE, height: SIZE },
  table: {
    position: 'absolute',
    left: (SIZE - TABLE) / 2,
    top: (SIZE - TABLE) / 2,
    width: TABLE,
    height: TABLE,
    borderRadius: TABLE / 2,
    backgroundColor: c.accentSoft,
    borderWidth: 1.5,
    borderColor: c.accent,
  },
  // The border sits inside the table's box, so what's placed on it shifts by the same amount.
  dish: { position: 'absolute', width: 36, height: 36, marginLeft: -1.5, marginTop: -1.5, alignItems: 'center', justifyContent: 'center' },
  middle: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  count: { fontFamily: fonts.serifMedium, fontSize: 24, lineHeight: 30, letterSpacing: -0.5, color: c.accent },
  seat: { position: 'absolute', width: SEAT, height: SEAT },
  guest: { width: SEAT, height: SEAT, alignItems: 'center', justifyContent: 'center' },
  face: {
    width: SEAT,
    height: SEAT,
    borderRadius: SEAT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.accent,
  },
  initial: { fontFamily: fonts.serifMedium, fontSize: 27, lineHeight: 34, color: c.onAccent },
  tag: {
    position: 'absolute',
    bottom: -9,
    maxWidth: 84,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: c.bg,
    borderWidth: 1,
    borderColor: c.hairline,
  },
  tagText: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14, color: c.text },
  empty: {
    width: SEAT,
    height: SEAT,
    borderRadius: SEAT / 2,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: c.textFaint,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.bg,
  },
  next: { borderColor: c.accent },
}));
