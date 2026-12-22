import { ScrollView, Text, View } from 'react-native';
import { Chip } from '@/components/recs/kit';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';

const DAYS = 14;
const STEP_MIN = 15;

function dayLabel(d: Date, i: number) {
  if (i === 0) return 'today';
  if (i === 1) return 'tomorrow';
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }).toLowerCase();
}

/** A day (the next two weeks) and a time in 15 minute steps, without a native date picker. */
export function WhenPicker({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: DAYS }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i));

  function setDay(d: Date) {
    buzz.tick();
    const next = new Date(value);
    next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    onChange(next);
  }

  function step(minutes: number) {
    buzz.tick();
    const next = new Date(value.getTime() + minutes * 60_000);
    // Stay on the chosen day; wrapping past midnight would quietly move the plan.
    if (next.toDateString() !== value.toDateString()) return;
    onChange(next);
  }

  const time = value.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();

  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
        {days.map((d, i) => (
          <Chip
            key={d.toDateString()}
            label={dayLabel(d, i)}
            active={d.toDateString() === value.toDateString()}
            onPress={() => setDay(d)}
          />
        ))}
      </ScrollView>
      <View style={styles.timeRow}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="earlier"
          hitSlop={8}
          onPress={() => step(-STEP_MIN)}
          onLongPress={() => step(-60)}
          style={styles.stepper}
        >
          <Icon ios="minus" md="remove" size={16} color={colors.text} />
        </PressableScale>
        <Text style={styles.time} accessibilityLiveRegion="polite">
          {time}
        </Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="later"
          hitSlop={8}
          onPress={() => step(STEP_MIN)}
          onLongPress={() => step(60)}
          style={styles.stepper}
        >
          <Icon ios="plus" md="add" size={16} color={colors.text} />
        </PressableScale>
      </View>
      <Text style={styles.hint}>tap for 15 minutes, hold for an hour</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    gap: space.sm,
  },
  days: {
    gap: space.sm,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xl,
    paddingVertical: space.sm,
    borderRadius: radii.md,
    backgroundColor: c.card,
  },
  stepper: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.fill,
  },
  time: {
    ...type.title,
    color: c.text,
    minWidth: 110,
    textAlign: 'center',
  },
  hint: {
    ...type.meta,
    fontSize: 12,
    color: c.textFaint,
    textAlign: 'center',
  },
}));
