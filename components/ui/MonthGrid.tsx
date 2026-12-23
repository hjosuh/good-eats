import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { dayLabel, localDate } from '@/lib/meals';
import { calendarDays, monthLabel, monthStart, nextMonth, prevMonth } from '@/lib/memories';

const WEEKDAYS = ['s', 'm', 't', 'w', 't', 'f', 's'];
const WEEKS = 6;

function weeksOf(month: string) {
  const days = calendarDays(month);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  // Every month takes six rows, so a sheet doesn't change height as you page through them.
  while (weeks.length < WEEKS) weeks.push(Array.from({ length: 7 }, () => null));
  return weeks;
}

/** One month of days to pick from, paged by its arrows. Days are YYYY-MM-DD; `min` and `max` are inclusive. */
export function MonthGrid({
  month,
  onMonth,
  selected,
  min,
  max,
  onPick,
}: {
  month: string;
  onMonth: (month: string) => void;
  selected: string;
  min: string;
  max: string;
  onPick: (day: string) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const today = localDate();
  const canPrev = prevMonth(month) >= monthStart(min);
  const canNext = nextMonth(month) <= max;

  function page(to: string) {
    buzz.tick();
    onMonth(to);
  }

  return (
    <View>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {monthLabel(month)}
        </Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="previous month"
          accessibilityState={{ disabled: !canPrev }}
          pressedScale={0.88}
          hitSlop={4}
          disabled={!canPrev}
          onPress={() => page(prevMonth(month))}
          style={[styles.pager, !canPrev && styles.off]}
        >
          <Icon ios="chevron.left" md="chevron_left" size={15} color={colors.text} />
        </PressableScale>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="next month"
          accessibilityState={{ disabled: !canNext }}
          pressedScale={0.88}
          hitSlop={4}
          disabled={!canNext}
          onPress={() => page(nextMonth(month))}
          style={[styles.pager, !canNext && styles.off]}
        >
          <Icon ios="chevron.right" md="chevron_right" size={15} color={colors.text} />
        </PressableScale>
      </View>

      <View style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {WEEKDAYS.map((name, i) => (
          <Text key={i} style={styles.weekday}>
            {name}
          </Text>
        ))}
      </View>

      {weeksOf(month).map((week, weekIndex) => (
        <View key={`${month}-${weekIndex}`} style={styles.row}>
          {week.map((date, dayIndex) => {
            if (!date) return <View key={`blank-${dayIndex}`} style={styles.cell} />;
            const allowed = date >= min && date <= max;
            const isSelected = date === selected;
            return (
              <PressableScale
                key={date}
                accessibilityRole="button"
                accessibilityLabel={dayLabel(date, today)}
                accessibilityState={{ selected: isSelected, disabled: !allowed }}
                pressedScale={0.9}
                disabled={!allowed}
                onPress={() => {
                  buzz.tick();
                  onPick(date);
                }}
                style={styles.cell}
              >
                <View style={[styles.day, isSelected && styles.daySelected]}>
                  <Text
                    style={[
                      styles.dayText,
                      date === today && styles.dayTextToday,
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
  );
}

const useStyles = makeStyles((c) => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: space.sm,
  },
  title: {
    ...type.name,
    flex: 1,
    fontSize: 17,
    color: c.text,
    // Lines the month up with the numbers below, which sit centered in their cells.
    paddingLeft: space.md,
  },
  pager: {
    width: 40,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  off: {
    opacity: 0.25,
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
    color: c.textFaint,
  },
  cell: {
    flex: 1,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  day: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySelected: {
    backgroundColor: c.accent,
  },
  dayText: {
    fontFamily: fonts.medium,
    fontSize: 15,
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
    opacity: 0.45,
  },
}));
