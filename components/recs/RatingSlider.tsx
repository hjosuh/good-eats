import { useRef, useState } from 'react';
import { Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { SCORE_MAX, SCORE_MIN, formatScore, offsetOf, scoreAt, scoreTier, stepScore } from '@/lib/scores';

const THUMB = 28;
const MARKS = [1, 2, 3, 4, 5];

/**
 * Picks a score from 1.0 to 5.0 in tenths: drag or tap the track for the rough number, then nudge it with − and +.
 * Screen readers get an adjustable control that steps by 0.1.
 */
export function RatingSlider({ value, onChange }: { value: number; onChange: (next: number) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const start = useRef({ x: 0, pageX: 0 });
  const last = useRef(value);
  last.current = value;

  function set(next: number) {
    if (next === last.current) return;
    last.current = next;
    if (Number.isInteger(next)) buzz.pop();
    else buzz.tick();
    onChange(next);
  }

  function track(event: GestureResponderEvent) {
    const x = start.current.x + (event.nativeEvent.pageX - start.current.pageX);
    set(scoreAt(x - THUMB / 2, width - THUMB));
  }

  const left = offsetOf(value, Math.max(0, width - THUMB));

  return (
    <View style={styles.root}>
      <View style={styles.readout}>
        <Step ios="minus" md="remove" label="lower score" disabled={value <= SCORE_MIN} onPress={() => set(stepScore(value, -1))} />
        <View style={styles.readoutText}>
          <Text maxFontSizeMultiplier={1.3} style={styles.score} accessibilityElementsHidden importantForAccessibility="no">
            {formatScore(value)}
          </Text>
          <Text style={styles.tier}>{scoreTier(value)}</Text>
        </View>
        <Step ios="plus" md="add" label="raise score" disabled={value >= SCORE_MAX} onPress={() => set(stepScore(value, 1))} />
      </View>

      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="score"
        accessibilityValue={{ min: SCORE_MIN, max: SCORE_MAX, now: value, text: `${formatScore(value)}, ${scoreTier(value)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'increment') set(stepScore(last.current, 1));
          if (event.nativeEvent.actionName === 'decrement') set(stepScore(last.current, -1));
        }}
        onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          start.current = { x: event.nativeEvent.locationX, pageX: event.nativeEvent.pageX };
          track(event);
        }}
        onResponderMove={track}
        style={styles.hit}
      >
        <View pointerEvents="none" style={styles.rail}>
          <View style={[styles.fill, { width: left + THUMB / 2 }]} />
        </View>
        <View pointerEvents="none" style={[styles.thumb, { left }]} />
      </View>

      <View pointerEvents="none" style={styles.marks}>
        {MARKS.map((mark) => (
          <Text key={mark} maxFontSizeMultiplier={1.3} style={[styles.mark, Math.floor(value) === mark && { color: colors.text }]}>
            {mark}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Step({
  ios,
  md,
  label,
  disabled,
  onPress,
}: {
  ios: 'minus' | 'plus';
  md: 'remove' | 'add';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      pressedScale={0.9}
      hitSlop={8}
      onPress={onPress}
      style={[styles.step, disabled && styles.stepDisabled]}
    >
      <Icon ios={ios} md={md} size={16} color={colors.text} />
    </PressableScale>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    gap: space.sm,
  },
  readout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space.xs,
  },
  readoutText: {
    alignItems: 'center',
  },
  score: {
    fontFamily: fonts.heavy,
    fontSize: 52,
    lineHeight: 58,
    letterSpacing: -2,
    color: c.text,
    fontVariant: ['tabular-nums'],
  },
  tier: {
    ...type.label,
    color: c.accent,
  },
  step: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDisabled: {
    opacity: 0.35,
  },
  hit: {
    height: 44,
    justifyContent: 'center',
  },
  rail: {
    height: 6,
    marginHorizontal: THUMB / 2,
    borderRadius: 3,
    backgroundColor: c.fill,
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    left: -THUMB / 2,
    top: 0,
    bottom: 0,
    borderRadius: 3,
    backgroundColor: c.accent,
  },
  thumb: {
    position: 'absolute',
    top: (44 - THUMB) / 2,
    width: THUMB,
    height: THUMB,
    borderRadius: radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: c.hairline,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  marks: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: THUMB / 2 - 3,
  },
  mark: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.textFaint,
    width: 6,
    textAlign: 'center',
    overflow: 'visible',
  },
}));
