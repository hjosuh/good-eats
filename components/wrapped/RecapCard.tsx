import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Fit, Photo, Shade, type PhotoWatch } from '@/components/wrapped/art';
import { fonts, storyInks, type StoryInk } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { monthWeeks, periodLabel, type RecapPeriod } from '@/lib/recap';
import type { MonthDay, MonthStory, StoryPhoto } from '@/lib/wrapped';

/** The card is drawn at this size and scaled to the phone. It's as tall as a story, so it fills one when it's shared. */
const WIDTH = 360;
const HEIGHT = 640;
export const CARD_RATIO = HEIGHT / WIDTH;

const PAD = 20;
const GAP = 4;
const CELL = (WIDTH - PAD * 2 - GAP * 6) / 7;

/** Fewer days than this would leave a calendar mostly bare, so their photos are shown larger in a row. */
const CALENDAR_MIN = 5;

/** Each month has its own color, January first, so a row of shared months doesn't look like one card. */
const { teal, night, tomato, cream, butter } = storyInks;
const MONTH_INKS = [night, tomato, cream, butter, teal, tomato, butter, teal, cream, tomato, butter, teal];

const times = (n: number) => n.toLocaleString();
const count = (n: number, one: string, many = `${one}s`) => `${times(n)} ${n === 1 ? one : many}`;

/** A month in food as one card: its best plate, every day you posted as a photo on the calendar, and what stood out. */
export function RecapCard({
  ref,
  story,
  period,
  width,
  name,
  handle,
  watch,
}: {
  ref?: Ref<ComponentRef<typeof View>>;
  story: MonthStory;
  period: RecapPeriod;
  width: number;
  name: string;
  /** Their username, so someone who sees the shared card knows who to add. */
  handle?: string | null;
  /** Told about every photo, so sharing can wait for them. */
  watch: PhotoWatch;
}) {
  const { recap, days } = story;
  // The cover is the most loved plate until another day is tapped.
  const [picked, setPicked] = useState<string | null>(null);
  const cover = days.find((day) => day.date === picked)?.photo ?? story.cover;
  const ink = MONTH_INKS[Number(period.start.slice(5, 7)) - 1];
  const over = cover ? storyInks.photo : ink;
  const [month, year] = periodLabel(period).split(' ');
  const pick = (day: MonthDay) => {
    buzz.tick();
    setPicked(day.date);
  };
  const facts = standouts(story);
  const numbers = [
    count(recap.plates, 'plate'),
    recap.spots ? count(recap.spots, 'spot') : null,
    recap.newSpots ? `${times(recap.newSpots)} new` : null,
    recap.lateNights ? count(recap.lateNights, 'late night') : null,
  ].filter(Boolean);

  return (
    <View ref={ref} collapsable={false} style={styles.shot}>
      <Fit width={WIDTH} height={HEIGHT} room={{ width, height: Infinity }}>
        <View style={[styles.card, { backgroundColor: ink.bg }]}>
          <Photo photo={cover} ink={ink} watch={watch} style={styles.cover}>
            {cover ? <Shade from="top" height="36%" /> : null}
            {cover ? <Shade height="76%" /> : null}
            <View style={styles.top}>
              <T style={[styles.brand, { color: over.text }]}>
                good eats<Text style={{ color: over.pop }}>.</Text>
              </T>
              <View style={styles.who}>
                {handle ? <T style={[styles.year, styles.handle, { color: over.text }]}>@{handle}</T> : null}
                <T style={[styles.year, { color: over.text }]}>{handle ? `\u00A0· ${year}` : year}</T>
              </View>
            </View>
            <View>
              <T style={[styles.lead, { color: over.text }]}>{name ? `${name}’s month in food` : 'my month in food'}</T>
              <T style={[styles.month, { color: over.text }]}>{month}</T>
              <T style={[styles.numbers, { color: over.pop }]}>{numbers.join(' · ')}</T>
            </View>
          </Photo>
          {days.length >= CALENDAR_MIN ? (
            <Calendar period={period} days={days} ink={ink} cover={cover} onPick={pick} watch={watch} />
          ) : (
            <Prints days={days} month={month} ink={ink} cover={cover} onPick={pick} watch={watch} />
          )}
          {facts.length ? (
            <View style={[styles.facts, { borderTopColor: ink.soft }]}>
              {facts.map(([label, value]) => (
                <View key={label} style={styles.fact} accessible accessibilityLabel={`${label}, ${value}`}>
                  <T style={[styles.factLabel, { color: ink.soft }]}>{label}</T>
                  <T style={[styles.factValue, { color: ink.text }]}>{value}</T>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </Fit>
    </View>
  );
}

/** The month's most telling facts, the most personal first. Six fit. */
function standouts({ recap, loved }: MonthStory): [string, string][] {
  const { topSpot, topDish, topMeal, topWeekday } = recap;
  // Once is a plate, not a habit.
  const repeated = <T extends { count: number }>(top: T | null | undefined) => (top && top.count > 1 ? top : null);
  const meal = repeated(topMeal)?.meal;
  const facts: [string, string | null | undefined][] = [
    ['favorite spot', topSpot?.name],
    [
      'ate with',
      recap.topCompanions
        .slice(0, 2)
        .map((foodie) => foodie.name)
        .join(' & '),
    ],
    ['craving', repeated(recap.topCuisines[0])?.name],
    ['the usual', topDish?.name],
    ['most loved plate', loved],
    ['hungriest on', repeated(topWeekday)?.day],
    ['go-to meal', meal === 'late night grubby' ? 'late night' : meal],
  ];
  const known = facts.flatMap(([label, value]): [string, string][] => (value ? [[label, value.toLowerCase()]] : []));
  // Two to a row, without one left over at the end.
  return known.slice(0, known.length < 2 ? 1 : Math.min(6, known.length - (known.length % 2)));
}

type DaysProps = { days: MonthDay[]; ink: StoryInk; cover: StoryPhoto | null; onPick: (day: MonthDay) => void; watch: PhotoWatch };

function Calendar({ period, days, ink, cover, onPick, watch }: DaysProps & { period: RecapPeriod }) {
  const posted = new Map(days.map((day) => [Number(day.date.slice(8)), day]));
  return (
    <View style={styles.calendar}>
      <View style={styles.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {['s', 'm', 't', 'w', 't', 'f', 's'].map((letter, i) => (
          <T key={i} style={[styles.weekday, { color: ink.soft }]}>
            {letter}
          </T>
        ))}
      </View>
      {monthWeeks(period).map((week, row) => (
        <View key={row} style={styles.week}>
          {week.map((date, column) => {
            const day = date ? posted.get(date) : undefined;
            return day ? (
              <Day
                key={column}
                day={day}
                ink={ink}
                picked={!!day.photo && day.photo.url === cover?.url}
                onPick={onPick}
                watch={watch}
                style={styles.cell}
              />
            ) : (
              <View key={column} style={styles.cell}>
                {date ? <T style={[styles.date, { color: ink.soft }]}>{date}</T> : null}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** A quiet month's days, side by side. One alone is already the cover. */
function Prints({ days, month, ink, cover, onPick, watch }: DaysProps & { month: string }) {
  if (days.length < 2) return null;
  return (
    <View style={styles.prints}>
      {days.map((day) => (
        <View key={day.date} style={styles.print}>
          <Day day={day} ink={ink} picked={!!day.photo && day.photo.url === cover?.url} onPick={onPick} watch={watch} style={styles.printPhoto} />
          <T style={[styles.printDate, { color: ink.soft }]}>
            {month.slice(0, 3)} {Number(day.date.slice(8))}
          </T>
        </View>
      ))}
    </View>
  );
}

/** A day's plate. Tapping it puts it on the cover. */
function Day({
  day,
  ink,
  picked,
  onPick,
  watch,
  style,
}: Pick<DaysProps, 'ink' | 'onPick' | 'watch'> & { day: MonthDay; picked: boolean; style: StyleProp<ViewStyle> }) {
  const date = Number(day.date.slice(8));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`day ${date}, ${day.photo?.caption?.toLowerCase() ?? count(day.plates, 'plate')}, put on the cover`}
      accessibilityState={{ selected: picked }}
      disabled={!day.photo}
      onPress={() => onPick(day)}
      style={style}
    >
      <Photo photo={day.photo} small ink={ink} watch={watch} style={[styles.dayPhoto, !day.photo && { backgroundColor: ink.pop }]}>
        {day.photo ? null : <T style={[styles.plainDate, { color: ink.bg }]}>{date}</T>}
      </Photo>
      {picked ? <View pointerEvents="none" style={[styles.pickedRing, { borderColor: ink.pop }]} /> : null}
      {day.plates > 1 ? (
        <View style={[styles.badge, { backgroundColor: ink.pop, borderColor: ink.bg }]}>
          <T style={[styles.badgeText, { color: ink.bg }]}>{day.plates}</T>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Card text never scales with the phone's text size: the card is a picture with a fixed layout. */
function T({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Text allowFontScaling={false} numberOfLines={1} style={style}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  shot: { alignSelf: 'center' },
  card: { width: WIDTH, height: HEIGHT, borderRadius: 26, overflow: 'hidden' },
  // Takes whatever the calendar and the facts leave.
  cover: { flex: 1, paddingHorizontal: PAD, paddingTop: 16, paddingBottom: 12, justifyContent: 'space-between' },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  brand: { fontFamily: fonts.heavy, fontSize: 18, letterSpacing: -0.7 },
  who: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'baseline', marginLeft: 12 },
  handle: { flexShrink: 1 },
  year: { fontFamily: fonts.semibold, fontSize: 14 },
  lead: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  month: { fontFamily: fonts.serifMedium, fontSize: 60, lineHeight: 64, letterSpacing: -2.4 },
  numbers: { marginTop: 2, fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19 },

  calendar: { paddingHorizontal: PAD, paddingTop: 10, gap: GAP },
  week: { flexDirection: 'row', gap: GAP },
  weekday: { width: CELL, fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14, textAlign: 'center' },
  cell: { width: CELL, height: CELL, alignItems: 'center', justifyContent: 'center' },
  date: { fontFamily: fonts.medium, fontSize: 12, opacity: 0.7 },
  dayPhoto: { width: '100%', height: '100%', borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  plainDate: { fontFamily: fonts.bold, fontSize: 13 },
  pickedRing: { ...StyleSheet.absoluteFill, borderRadius: 9, borderWidth: 2.5 },
  badge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    minWidth: 19,
    height: 19,
    borderWidth: 1.5,
    paddingHorizontal: 4,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 13 },

  prints: { flexDirection: 'row', gap: 8, paddingHorizontal: PAD, paddingTop: 16 },
  print: { flex: 1, maxWidth: 156, gap: 5 },
  printPhoto: { width: '100%', aspectRatio: 0.82 },
  printDate: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16 },

  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: PAD,
    marginTop: 12,
    paddingTop: 10,
    paddingBottom: 16,
    rowGap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  fact: { width: '50%', paddingRight: 10 },
  factLabel: { fontFamily: fonts.medium, fontSize: 11.5, lineHeight: 15 },
  factValue: { fontFamily: fonts.serifMedium, fontSize: 17, lineHeight: 21, letterSpacing: -0.2 },
});
