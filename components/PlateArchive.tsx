import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { PostViewer } from '@/components/PostViewer';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { ScreenList } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, imageFade, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { errorText } from '@/lib/copy';
import { dayLabel, localDate } from '@/lib/meals';
import { calendarDays, monthLabel, monthStart, nextMonth, plateMonths } from '@/lib/memories';
import { pendingPlateMonth, plateMonthRevealed } from '@/lib/plateReveal';
import { loadPlateMonth, loadPlateRange } from '@/lib/posts';
import { supabase } from '@/lib/supabase';
import type { PostWithPhotos } from '@/lib/types';
import { signedSource } from '@/lib/imageSource';

type Month = { date: string; posts: PostWithPhotos[] };
/** What the list draws: a month's title and its photos three to a row, or a whole calendar month. */
type Row =
  | { kind: 'month'; key: string; month: Month }
  | { kind: 'plates'; key: string; plates: (PostWithPhotos | null)[] }
  | { kind: 'calendar'; key: string; month: Month };
const NO_ROWS: Row[] = [];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function chunkRows<T>(items: T[], size: number): (T | null)[][] {
  const rows: (T | null)[][] = [];
  for (let i = 0; i < items.length; i += size) {
    const slice: (T | null)[] = items.slice(i, i + size);
    while (slice.length < size) slice.push(null);
    rows.push(slice);
  }
  return rows;
}

/** Your plates by month, as a full screen: `header` (who you are) scrolls above them and `footer` below. */
export function PlateArchive({
  header,
  title,
  footer,
  userId,
  authorName,
  authorAvatar,
  onTotal,
}: {
  header: ReactNode;
  title: ReactNode;
  footer?: ReactNode;
  userId: string;
  authorName: string;
  authorAvatar?: string | null;
  /** Called with the plate count, or `null` when it could not be loaded. */
  onTotal: (count: number | null) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [mode, setMode] = useState<'memories' | 'calendar'>('memories');
  const [months, setMonths] = useState<Month[]>([]);
  const [oldest, setOldest] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const generation = useRef(0);
  const monthsRef = useRef<Month[]>([]);
  const posts = useMemo(() => months.flatMap((month) => month.posts), [months]);
  const lastMonth = months.at(-1)?.date;
  const hasOlder = !!(oldest && lastMonth && oldest < lastMonth);
  const today = localDate();
  // Refreshes keep the plates on screen; only the very first load shows placeholders.
  const firstLoad = loading && !months.length;

  useEffect(() => {
    monthsRef.current = months;
  }, [months]);

  const load = useCallback(async () => {
    const version = ++generation.current;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    try {
      const current = monthStart(localDate());
      const reveal = pendingPlateMonth();
      // Months already opened stay open, and the month a late plate was just filed under is opened too.
      // Loading everything from there keeps the list unbroken: no month with plates is skipped.
      const from = [reveal, monthsRef.current.at(-1)?.date].reduce<string>(
        (earliest, month) => (month && month < earliest ? month : earliest),
        current
      );
      const [first, plates] = await Promise.all([
        supabase
          .from('posts')
          .select('eaten_on', { count: 'exact' })
          .eq('user_id', userId)
          .order('eaten_on', { ascending: true })
          .limit(1),
        loadPlateRange(userId, from, nextMonth(current)),
      ]);
      if (first.error) throw first.error;
      const archive: Month[] = plateMonths(plates, current);
      if (!plates.length && first.data.length) {
        const latest = await supabase
          .from('posts')
          .select('eaten_on')
          .eq('user_id', userId)
          .order('eaten_on', { ascending: false })
          .limit(1);
        if (latest.error) throw latest.error;
        if (latest.data.length) {
          const date = monthStart(latest.data[0].eaten_on);
          if (date !== current) archive.push({ date, posts: await loadPlateMonth(userId, date) });
        }
      }
      if (version !== generation.current) return;
      setMonths(archive);
      setOldest(first.data[0]?.eaten_on ?? null);
      onTotal(first.count ?? 0);
      plateMonthRevealed(reveal);
    } catch (err) {
      if (version === generation.current) {
        setError(errorText(err, 'could not load your plates.'));
        onTotal(null);
      }
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }, [userId, onTotal]);

  useFocusEffect(
    useCallback(() => {
      load();
      return () => {
        generation.current += 1;
      };
    }, [load])
  );

  async function loadOlder() {
    if (loadingMore || !lastMonth || !hasOlder) return;
    const version = generation.current;
    setLoadingMore(true);
    setError(null);
    try {
      const { data, error: queryError } = await supabase
        .from('posts')
        .select('eaten_on')
        .eq('user_id', userId)
        .lt('eaten_on', lastMonth)
        .order('eaten_on', { ascending: false })
        .limit(1);
      if (queryError) throw queryError;
      if (!data.length) {
        if (version === generation.current) setOldest(null);
        return;
      }
      const date = monthStart(data[0].eaten_on);
      const olderPosts = await loadPlateMonth(userId, date);
      if (version === generation.current) {
        setMonths((current) => [...current, { date, posts: olderPosts }]);
      }
    } catch (err) {
      if (version === generation.current) {
        setError(errorText(err, 'could not load older plates.'));
      }
    } finally {
      if (version === generation.current) setLoadingMore(false);
    }
  }

  const openPost = useCallback((id: string) => {
    buzz.tick();
    setSelected(id);
  }, []);

  const rows = useMemo(
    () =>
      months.flatMap((month): Row[] => {
        if (mode === 'calendar') return [{ kind: 'calendar', key: month.date, month }];
        if (!month.posts.length) return [];
        return [
          { kind: 'month', key: month.date, month },
          ...chunkRows(month.posts, 3).map(
            (plates, i): Row => ({ kind: 'plates', key: `${month.date}-row-${i}`, plates })
          ),
        ];
      }),
    [months, mode]
  );

  return (
    <ScreenList
      tabbed
      data={firstLoad ? NO_ROWS : rows}
      keyExtractor={(row) => row.key}
      initialNumToRender={mode === 'calendar' ? 2 : 6}
      renderItem={({ item }) =>
        item.kind === 'month' ? (
          <View style={[styles.monthStart, styles.monthRow]}>
            <MonthHeader month={item.month} />
          </View>
        ) : item.kind === 'plates' ? (
          <PlatesRow plates={item.plates} userId={userId} onOpen={openPost} />
        ) : (
          <CalendarMonth month={item.month} today={today} onOpen={openPost} />
        )
      }
      contentStyle={styles.page}
      gap={space.xl}
      header={
        <>
          {header}
          <View style={styles.monthSection}>
            {title}
            <View style={styles.modeBar}>
              <Segmented
                options={[
                  { value: 'memories', label: 'memories' },
                  { value: 'calendar', label: 'calendar' },
                ]}
                value={mode}
                onChange={setMode}
              />
              {mode === 'calendar' ? <Text style={styles.hint}>tap an empty day to add a meal you missed</Text> : null}
            </View>
          </View>
          {firstLoad ? <ArchiveSkeleton mode={mode} /> : null}
        </>
      }
      footer={
        <View style={styles.footer}>
          {!firstLoad && !loading && !posts.length && !error ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <Icon ios="camera.fill" md="photo_camera" color={colors.accent} size={20} />
              </View>
              <Text style={styles.emptyTitle}>no plates yet</Text>
              <Text style={styles.meta}>every meal you post becomes a memory here.</Text>
              <Button
                label="post a meal"
                size="sm"
                onPress={() => router.push('/capture')}
                style={styles.emptyBtn}
              />
            </View>
          ) : null}

          {error ? (
            <View style={styles.emptyCard}>
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
              <Button label="retry plates" size="sm" variant="secondary" onPress={load} />
            </View>
          ) : null}

          {!firstLoad && hasOlder ? (
            <Button
              label="load older memories"
              variant="secondary"
              size="sm"
              loading={loadingMore}
              onPress={loadOlder}
            />
          ) : null}

          {footer}
        </View>
      }
    >
      <PostViewer
        posts={posts}
        startId={selected}
        authorName={authorName}
        authorAvatar={authorAvatar}
        onClose={() => setSelected(null)}
        onChanged={load}
        onLoadMore={hasOlder ? loadOlder : undefined}
        loadingMore={loadingMore}
        error={error}
      />
    </ScreenList>
  );
}

function addPlate(date: string) {
  buzz.tick();
  router.push({ pathname: '/capture', params: { date } });
}

function MonthHeader({ month }: { month: Month }) {
  const styles = useStyles();
  return (
    <View style={styles.monthHeader}>
      <Text style={styles.monthTitle}>{monthLabel(month.date)}</Text>
      {month.posts.length ? (
        <Text style={styles.monthMeta}>
          {month.posts.length} {month.posts.length === 1 ? 'plate' : 'plates'}
        </Text>
      ) : null}
    </View>
  );
}

/** Three plates side by side, with spacers filling a short last row. */
const PlatesRow = memo(function PlatesRow({
  plates,
  userId,
  onOpen,
}: {
  plates: (PostWithPhotos | null)[];
  userId: string;
  onOpen: (id: string) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.memoryRow}>
      {plates.map((post, colIndex) => {
        if (!post) {
          return <View key={`spacer-${colIndex}`} style={styles.tileSpacer} />;
        }
        const withFoodie = post.user_id !== userId;
        const hasAttachments = !!(post.location_name || post.apple_music_url || withFoodie);
        return (
          <PressableScale
            key={post.id}
            accessibilityRole="button"
            accessibilityLabel={`open ${withFoodie ? `${(post.profiles?.display_name || post.profiles?.username || 'a foodie').toLowerCase()}'s ` : ''}plate from ${post.eaten_on}${post.caption ? `: ${post.caption}` : ''}`}
            pressedScale={0.96}
            onPress={() => onOpen(post.id)}
            style={styles.tile}
          >
            <Image
              source={post.foodThumbUrl || post.foodUrl ? signedSource((post.foodThumbUrl || post.foodUrl)!) : null}
              style={styles.fill}
              contentFit="cover"
              transition={imageFade(150)}
            />
            {post.selfieUrl ? (
              <View style={styles.selfieFrame}>
                <View style={styles.selfieClip}>
                  <Image source={signedSource(post.selfieThumbUrl || post.selfieUrl)} style={styles.fill} contentFit="cover" />
                </View>
              </View>
            ) : null}
            <LinearGradient
              pointerEvents="none"
              colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.68)']}
              style={styles.tileGradient}
            >
              <Text maxFontSizeMultiplier={1.25} style={styles.tileDay}>{Number(post.eaten_on.slice(-2))}</Text>
              {hasAttachments ? (
                <View style={styles.tilePins}>
                  {post.location_name ? (
                    <Icon ios="mappin.and.ellipse" md="place" size={11} color="rgba(255,255,255,0.9)" />
                  ) : null}
                  {post.apple_music_url ? (
                    <Icon ios="music.note" md="music_note" size={11} color="rgba(255,255,255,0.9)" />
                  ) : null}
                  {withFoodie ? (
                    <Icon ios="person.2.fill" md="group" size={11} color="rgba(255,255,255,0.9)" />
                  ) : null}
                </View>
              ) : null}
            </LinearGradient>
          </PressableScale>
        );
      })}
    </View>
  );
});

const CalendarMonth = memo(function CalendarMonth({
  month,
  today,
  onOpen,
}: {
  month: Month;
  today: string;
  onOpen: (id: string) => void;
}) {
  const styles = useStyles();
  const byDay = new Map<string, PostWithPhotos[]>();
  for (const post of month.posts) {
    const day = byDay.get(post.eaten_on) ?? [];
    day.push(post);
    byDay.set(post.eaten_on, day);
  }
  const weeks = chunkRows(calendarDays(month.date), 7);

  return (
    <View style={[styles.calendarMonth, styles.monthStart]}>
      <MonthHeader month={month} />

      <View style={styles.weekdayRow}>
        {WEEKDAYS.map((day) => (
          <Text key={day} style={styles.weekday}>
            {day}
          </Text>
        ))}
      </View>

      <View style={styles.weeksWrap}>
        {weeks.map((week, weekIndex) => (
          <View key={`${month.date}-w-${weekIndex}`} style={styles.weekRow}>
            {week.map((date, dayIndex) => {
              if (!date) {
                return <View key={`blank-${weekIndex}-${dayIndex}`} style={styles.daySlot} />;
              }

              const dayPosts = byDay.get(date) ?? [];
              const cover = dayPosts[0];
              const dayNum = Number(date.slice(-2));
              const isToday = date === today;
              const isFuture = date > today;

              if (!cover) {
                if (isFuture) {
                  return (
                    <View key={date} style={styles.daySlot}>
                      <Text maxFontSizeMultiplier={1.25} style={[styles.emptyDayText, styles.futureDayText]}>{dayNum}</Text>
                    </View>
                  );
                }
                return (
                  <PressableScale
                    key={date}
                    accessibilityRole="button"
                    accessibilityLabel={`add a plate for ${dayLabel(date, today)}`}
                    pressedScale={0.92}
                    onPress={() => addPlate(date)}
                    style={styles.daySlot}
                  >
                    <View style={styles.emptyDay}>
                      <Text maxFontSizeMultiplier={1.25} style={[styles.emptyDayText, isToday && styles.todayEmptyText]}>{dayNum}</Text>
                      {isToday ? <View style={styles.todayDot} /> : null}
                    </View>
                  </PressableScale>
                );
              }

              const countText = dayPosts.length > 99 ? '99+' : String(dayPosts.length);

              return (
                <PressableScale
                  key={date}
                  accessibilityRole="button"
                  accessibilityLabel={`${date}, ${dayPosts.length} ${dayPosts.length === 1 ? 'plate' : 'plates'}`}
                  pressedScale={0.94}
                  onPress={() => onOpen(cover.id)}
                  style={styles.daySlot}
                >
                  <View style={[styles.dayPhotoFrame, isToday && styles.dayPhotoToday]}>
                    <Image
                      source={cover.foodThumbUrl || cover.foodUrl ? signedSource((cover.foodThumbUrl || cover.foodUrl)!) : null}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      transition={imageFade(150)}
                    />
                    <LinearGradient
                      pointerEvents="none"
                      colors={['rgba(0,0,0,0.06)', 'rgba(0,0,0,0.42)']}
                      style={styles.dayScrim}
                    >
                      <Text maxFontSizeMultiplier={1.25} style={styles.photoDay}>{dayNum}</Text>
                    </LinearGradient>
                  </View>
                  {dayPosts.length > 1 ? (
                    <View style={styles.countBadge}>
                      <Text maxFontSizeMultiplier={1.25} style={styles.countBadgeText}>{countText}</Text>
                    </View>
                  ) : null}
                </PressableScale>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
});

const CALENDAR_SKELETON_WEEKS = chunkRows(Array.from({ length: 35 }, (_, i) => i), 7);

function ArchiveSkeleton({ mode }: { mode: 'memories' | 'calendar' }) {
  const styles = useStyles();

  if (mode === 'memories') {
    return (
      <Skeleton style={styles.monthSection}>
        <View style={styles.skeletonHeader}>
          <Bone w={112} h={15} />
          <Bone w={48} h={10} />
        </View>
        <View>
          {[0, 1].map((row) => (
            <View key={row} style={styles.memoryRow}>
              {[0, 1, 2].map((col) => (
                <Bone key={col} w="auto" aspect={4 / 5} r={radii.photo} style={styles.skeletonCell} />
              ))}
            </View>
          ))}
        </View>
      </Skeleton>
    );
  }

  return (
    <Skeleton style={styles.calendarMonth}>
      <View style={styles.skeletonHeader}>
        <Bone w={112} h={15} />
      </View>
      <View style={styles.weekdayRow}>
        {WEEKDAYS.map((day) => (
          <View key={day} style={styles.skeletonWeekday}>
            <Bone w={20} h={8} r={4} />
          </View>
        ))}
      </View>
      <View style={styles.weeksWrap}>
        {CALENDAR_SKELETON_WEEKS.map((week, weekIndex) => (
          <View key={weekIndex} style={styles.weekRow}>
            {week.map((cell) => (
              <Bone key={cell} w="auto" aspect={0.76} r={6} style={styles.skeletonCell} />
            ))}
          </View>
        ))}
      </View>
    </Skeleton>
  );
}

const useStyles = makeStyles((c) => ({
  page: {
    paddingTop: space.sm,
  },
  footer: {
    paddingTop: space.xl,
    gap: space.xl,
  },
  monthStart: {
    paddingTop: space.xl,
  },
  monthRow: {
    paddingBottom: space.md,
  },
  skeletonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    minHeight: 22,
  },
  skeletonCell: {
    flex: 1,
  },
  skeletonWeekday: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 3,
  },
  monthSection: {
    gap: space.md,
  },
  calendarMonth: {
    gap: space.md,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingHorizontal: 2,
  },
  monthTitle: {
    fontFamily: fonts.serifMedium,
    fontSize: 20,
    lineHeight: 24,
    color: c.text,
  },
  monthMeta: {
    ...type.meta,
    fontSize: 12,
    color: c.textFaint,
  },
  memoryRow: {
    flexDirection: 'row',
    gap: 3,
    paddingBottom: 3,
  },
  tile: {
    flex: 1,
    aspectRatio: 4 / 5,
    borderRadius: radii.photo,
    overflow: 'hidden',
    backgroundColor: c.fill,
  },
  tileSpacer: {
    flex: 1,
  },
  fill: {
    width: '100%',
    height: '100%',
  },
  // Shadow on the outer frame, clipping on the inner one (iOS drops shadows on clipping views).
  selfieFrame: {
    position: 'absolute',
    top: 5,
    left: 5,
    width: '24%',
    aspectRatio: 3 / 4,
    borderRadius: 4,
    backgroundColor: '#000',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  selfieClip: {
    flex: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
  tileGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '40%',
    paddingHorizontal: 8,
    paddingBottom: 6,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  tileDay: {
    fontFamily: fonts.semibold,
    fontSize: 13.5,
    color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  tilePins: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingBottom: 1,
  },
  weekdayRow: {
    flexDirection: 'row',
    gap: 6,
    paddingBottom: 2,
  },
  weekday: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.medium,
    fontSize: 11,
    letterSpacing: 0.2,
    color: c.textFaint,
  },
  weeksWrap: {
    gap: 7,
  },
  weekRow: {
    flexDirection: 'row',
    gap: 6,
  },
  daySlot: {
    flex: 1,
    aspectRatio: 0.76,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyDayText: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    color: c.textMuted,
  },
  emptyDay: {
    width: '100%',
    height: '100%',
    borderRadius: 6,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBar: {
    gap: space.sm,
  },
  hint: {
    ...type.meta,
    fontSize: 12,
    color: c.textFaint,
    textAlign: 'center',
  },
  futureDayText: {
    color: c.textFaint,
    opacity: 0.38,
  },
  todayEmptyText: {
    fontFamily: fonts.bold,
    color: c.accent,
  },
  todayDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.accent,
    marginTop: 3,
  },
  dayPhotoFrame: {
    width: '100%',
    height: '100%',
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: c.fill,
  },
  dayPhotoToday: {
    borderWidth: 1.5,
    borderColor: c.text,
  },
  dayScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoDay: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  countBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 8.5,
    backgroundColor: c.text,
    borderWidth: 1.5,
    borderColor: c.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 9.5,
    lineHeight: 11,
    color: c.bg,
  },
  emptyCard: {
    paddingVertical: space.xxl,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    gap: space.xs + 2,
  },
  emptyIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  emptyTitle: {
    ...type.place,
    fontSize: 19,
    color: c.text,
  },
  emptyBtn: {
    marginTop: space.sm,
  },
  meta: {
    ...type.meta,
    color: c.textMuted,
    textAlign: 'center',
  },
  error: {
    ...type.meta,
    color: c.danger,
    textAlign: 'center',
  },
}));
