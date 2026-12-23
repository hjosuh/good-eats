import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { MonthGrid } from '@/components/ui/MonthGrid';
import { Sheet } from '@/components/ui/Sheet';
import { Wheel, WHEEL_ROW } from '@/components/ui/Wheel';
import { makeStyles } from '@/contexts/ThemeContext';
import { radii, space, type } from '@/constants/theme';
import { addDays, localDate } from '@/lib/meals';
import { monthStart } from '@/lib/memories';
import { MINUTE_STEP, PLAN_MAX_DAYS, atTime, hourOf, onDay, planWhen, uses24Hours } from '@/lib/together';

const pad = (n: number) => String(n).padStart(2, '0');
const HOURS_12 = ['12', ...Array.from({ length: 11 }, (_, i) => String(i + 1))];
const HOURS_24 = Array.from({ length: 24 }, (_, i) => pad(i));
const MINUTES = Array.from({ length: 60 / MINUTE_STEP }, (_, i) => pad(i * MINUTE_STEP));
const HALVES = ['am', 'pm'];

/** When a plan happens: a day on the calendar and a time on the wheels. Nothing changes until "set". */
export function PlanWhenSheet({
  open,
  value,
  onClose,
  onDone,
}: {
  open: boolean;
  value: Date;
  onClose: () => void;
  onDone: (at: Date) => void;
}) {
  const styles = useStyles();
  const [draft, setDraft] = useState(value);
  const [month, setMonth] = useState(() => monthStart(localDate(value)));
  const [clock24] = useState(() => uses24Hours());

  // Each opening starts from the plan's time.
  useEffect(() => {
    if (!open) return;
    setDraft(value);
    setMonth(monthStart(localDate(value)));
  }, [open, value]);

  const today = localDate();
  const hour = draft.getHours();
  const past = draft.getTime() <= Date.now();

  return (
    <Sheet open={open} onClose={onClose}>
      <MonthGrid
        month={month}
        onMonth={setMonth}
        selected={localDate(draft)}
        min={today}
        max={addDays(today, PLAN_MAX_DAYS)}
        onPick={(day) => setDraft((d) => onDay(d, day))}
      />
      <View style={styles.wheels}>
        <View pointerEvents="none" style={styles.band} />
        {clock24 ? (
          <Wheel
            label="hour"
            items={HOURS_24}
            index={hour}
            onChange={(h) => setDraft((d) => atTime(d, h, d.getMinutes()))}
          />
        ) : (
          <Wheel
            label="hour"
            items={HOURS_12}
            index={hour % 12}
            onChange={(row) => setDraft((d) => atTime(d, hourOf(row, d.getHours() >= 12), d.getMinutes()))}
          />
        )}
        <Text style={styles.colon}>:</Text>
        <Wheel
          label="minute"
          items={MINUTES}
          index={Math.floor(draft.getMinutes() / MINUTE_STEP)}
          onChange={(row) => setDraft((d) => atTime(d, d.getHours(), row * MINUTE_STEP))}
        />
        {clock24 ? null : (
          <Wheel
            label="am or pm"
            items={HALVES}
            index={hour >= 12 ? 1 : 0}
            onChange={(row) => setDraft((d) => atTime(d, hourOf(d.getHours() % 12, row === 1), d.getMinutes()))}
          />
        )}
      </View>
      <Button
        label={past ? 'that time has passed' : `set for ${planWhen(draft)}`}
        disabled={past}
        onPress={() => {
          // The time may have gone by while the sheet sat open; a fresh draft redraws the button as passed.
          if (draft.getTime() <= Date.now()) setDraft(new Date(draft));
          else onDone(draft);
        }}
      />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  wheels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.sm,
    marginBottom: space.lg,
  },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: WHEEL_ROW,
    height: WHEEL_ROW,
    borderRadius: radii.md,
    backgroundColor: c.fill,
  },
  colon: {
    ...type.name,
    fontSize: 19,
    color: c.text,
  },
}));
