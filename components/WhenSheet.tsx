import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import {
  EARLIEST_DAY,
  MEAL_SLOTS,
  dayLabel,
  localDate,
  mealAvailable,
  mealOfHour,
  validDay,
  type MealSlot,
} from '@/lib/meals';
import { calendarDays, monthLabel, monthStart, nextMonth, prevMonth } from '@/lib/memories';

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEKS = 6;

function weeksOf(month: string) {
  const days = calendarDays(month);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  // Every month takes six rows, so the sheet doesn't change height as you page through them.
  while (weeks.length < WEEKS) weeks.push(Array.from({ length: 7 }, () => null));
  return weeks;
}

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
  const { colors } = useTheme();
  const today = localDate();
  const [month, setMonth] = useState(() => monthStart(day ?? today));

  // Each time it opens, start on the month of the chosen day.
  useEffect(() => {
    if (open) setMonth(monthStart(day ?? localDate()));
  }, [open, day]);

  const now = new Date();
  const currentMeal = mealOfHour(now.getHours());
  const activeMeal = meal ?? currentMeal;
  const selected = day ?? today;
  const canPrev = prevMonth(month) >= monthStart(EARLIEST_DAY);
  const canNext = nextMonth(month) <= today;

  function page(to: string) {
    buzz.tick();
    setMonth(to);
  }

  function pickDay(date: string) {
    buzz.tick();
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
        <View style={styles.header}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="previous month"
            accessibilityState={{ disabled: !canPrev }}
            pressedScale={0.88}
            hitSlop={6}
            disabled={!canPrev}
            onPress={() => page(prevMonth(month))}
            style={[styles.pager, !canPrev && styles.off]}
          >
            <Icon ios="chevron.left" md="chevron_left" size={15} color={colors.text} />
          </PressableScale>
          <Text accessibilityRole="header" style={styles.title}>
            {monthLabel(month)}
          </Text>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="next month"
            accessibilityState={{ disabled: !canNext }}
            pressedScale={0.88}
            hitSlop={6}
            disabled={!canNext}
            onPress={() => page(nextMonth(month))}
            style={[styles.pager, !canNext && styles.off]}
          >
            <Icon ios="chevron.right" md="chevron_right" size={15} color={colors.text} />
          </PressableScale>
        </View>

        <View style={styles.row}>
          {WEEKDAYS.map((name) => (
            <Text key={name} style={styles.weekday}>
              {name}
            </Text>
          ))}
        </View>

        <View style={styles.weeks}>
          {weeksOf(month).map((week, weekIndex) => (
            <View key={`${month}-${weekIndex}`} style={styles.row}>
              {week.map((date, dayIndex) => {
                if (!date) return <View key={`blank-${dayIndex}`} style={styles.cell} />;
                const allowed = validDay(date, today) !== null;
                const isSelected = date === selected;
                const isToday = date === today;
                return (
                  <PressableScale
                    key={date}
                    accessibilityRole="button"
                    accessibilityLabel={dayLabel(date, today)}
                    accessibilityState={{ selected: isSelected, disabled: !allowed }}
                    pressedScale={0.9}
                    disabled={!allowed}
                    onPress={() => pickDay(date)}
                    style={styles.cell}
                  >
                    <View style={[styles.day, isToday && styles.dayToday, isSelected && styles.daySelected]}>
                      <Text
                        style={[
                          styles.dayText,
                          isToday && styles.dayTextToday,
                          isSelected && styles.dayTextSelected,
                          !allowed && styles.dayTextOff,
                        ]}
                      >
                        {Number(date.slice(-2))}
                      </Text>
                    </View>
                  </PressableScale>
                );
              })}
            </View>
          ))}
        </View>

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
      <Button label="done" onPress={onClose} style={styles.done} />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  scroll: {
    flexGrow: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space.md,
  },
  title: {
    ...type.title,
    color: c.text,
  },
  pager: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  off: {
    opacity: 0.35,
  },
  row: {
    flexDirection: 'row',
  },
  weekday: {
    flex: 1,
    textAlign: 'center',
    paddingBottom: space.xs,
    fontFamily: fonts.medium,
    fontSize: 11,
    letterSpacing: 0.2,
    color: c.textFaint,
  },
  weeks: {
    gap: 2,
  },
  cell: {
    flex: 1,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  day: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayToday: {
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: c.accent,
  },
  daySelected: {
    backgroundColor: c.accent,
    borderWidth: 0,
  },
  dayText: {
    fontFamily: fonts.medium,
    fontSize: 16,
    color: c.text,
  },
  dayTextToday: {
    color: c.accent,
    fontFamily: fonts.bold,
  },
  dayTextSelected: {
    color: c.onAccent,
    fontFamily: fonts.bold,
  },
  dayTextOff: {
    color: c.textFaint,
    opacity: 0.4,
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
    height: 34,
    paddingHorizontal: 13,
    borderRadius: radii.pill,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: c.accent,
    borderColor: c.accent,
  },
  chipText: {
    fontFamily: fonts.semibold,
    fontSize: 13.5,
    color: c.text,
  },
  chipTextActive: {
    color: c.onAccent,
  },
  done: {
    marginTop: space.lg,
  },
}));
