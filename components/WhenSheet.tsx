import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { MonthGrid } from '@/components/ui/MonthGrid';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { makeStyles } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import {
  EARLIEST_DAY,
  MEAL_SLOTS,
  localDate,
  mealAvailable,
  mealOfHour,
  type MealSlot,
} from '@/lib/meals';
import { monthStart } from '@/lib/memories';

/** Where a plate belongs: the day it was eaten (any day since 2020, up to today) and which meal it was. */
export function WhenSheet({
  open,
  day,
  meal,
  onClose,
  onChange,
}: {
  open: boolean;
  /** The day chosen, or null for today. */
  day: string | null;
  /** The meal chosen, or null for whichever meal it is right now. */
  meal: MealSlot | null;
  onClose: () => void;
  onChange: (next: { day: string | null; meal: MealSlot | null }) => void;
}) {
  const styles = useStyles();
  const today = localDate();
  const [month, setMonth] = useState(() => monthStart(day ?? today));

  // Each time it opens, start on the month of the chosen day.
  useEffect(() => {
    if (open) setMonth(monthStart(day ?? localDate()));
  }, [open, day]);

  const now = new Date();
  const currentMeal = mealOfHour(now.getHours());
  const activeMeal = meal ?? currentMeal;
  function pickDay(date: string) {
    const nextDay = date === localDate() ? null : date;
    // A meal that hasn't happened yet today can't carry over from another day.
    onChange({ day: nextDay, meal: meal && mealAvailable(meal, nextDay) ? meal : null });
  }

  function pickMeal(slot: MealSlot) {
    buzz.tick();
    onChange({ day, meal: slot === mealOfHour(new Date().getHours()) ? null : slot });
  }

  return (
    <Sheet open={open} onClose={onClose}>
      <ScrollView style={styles.scroll} bounces={false} showsVerticalScrollIndicator={false}>
        <MonthGrid
          month={month}
          onMonth={setMonth}
          selected={day ?? today}
          min={EARLIEST_DAY}
          max={today}
          onPick={pickDay}
        />

        <Text style={styles.mealLabel}>which meal</Text>
        <View style={styles.chips}>
          {MEAL_SLOTS.map(({ slot, label }) => {
            const available = mealAvailable(slot, day, now);
            const active = slot === activeMeal;
            return (
              <PressableScale
                key={slot}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: active, disabled: !available }}
                pressedScale={0.94}
                disabled={!available}
                onPress={() => pickMeal(slot)}
                style={[styles.chip, active && styles.chipActive, !available && styles.off]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
              </PressableScale>
            );
          })}
        </View>
      </ScrollView>
      {day || meal ? (
        <Button
          label="back to now"
          size="sm"
          variant="plain"
          onPress={() => {
            buzz.tick();
            setMonth(monthStart(today));
            onChange({ day: null, meal: null });
          }}
          style={styles.reset}
        />
      ) : null}
      <Button label="done" onPress={onClose} style={styles.done} />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  scroll: {
    flexGrow: 0,
  },
  off: {
    opacity: 0.35,
  },
  mealLabel: {
    ...type.meta,
    color: c.textMuted,
    marginTop: space.lg,
    marginBottom: space.sm,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    // Stretches so the five meals fill one row on most phones.
    flexGrow: 1,
    height: 34,
    paddingHorizontal: 8,
    borderRadius: radii.pill,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: c.accent,
    borderColor: c.accent,
  },
  chipText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.text,
  },
  chipTextActive: {
    color: c.onAccent,
  },
  reset: {
    marginTop: space.md,
  },
  done: {
    marginTop: space.md,
  },
}));
