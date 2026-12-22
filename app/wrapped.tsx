// Good Eats wrapped: the year (or a month) in food, as a shareable teal card. Built from lib/recap.ts.
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { EmptyNote, ErrorLine, StackHeader } from '@/components/recs/kit';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { brand, fonts, imageFade, radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { spotKey } from '@/lib/foodMap';
import { buzz } from '@/lib/haptics';
import { localDate, mealOfHour, plateMeal } from '@/lib/meals';
import { signPaths } from '@/lib/photos';
import { UNNAMED_PIN } from '@/lib/places';
import {
  buildRecap,
  periodLabel,
  recapPeriod,
  shiftPeriod,
  type Recap,
  type RecapKind,
  type RecapPeriod,
  type RecapPlate,
} from '@/lib/recap';
import { reportError } from '@/lib/monitoring';
import { supabase } from '@/lib/supabase';
import { POST_TAGS, type PostTag } from '@/lib/types';

const PAGE = 1000;
const MAX_ROWS = 10000;
const FIELDS = 'id, eaten_on, local_hour, created_at, place_id, location_name, location_lat, location_lng, food_path';

type Row = {
  id: string;
  eaten_on: string;
  local_hour: number | null;
  created_at: string;
  place_id: string | null;
  location_name: string | null;
  location_lat: number | null;
  location_lng: number | null;
  food_path: string;
  tags?: PostTag[];
  post_reactions?: { count: number }[];
  post_comments?: { count: number }[];
};

async function pagedRows<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>) {
  const rows: T[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    const { data, error } = await build(offset, offset + PAGE - 1);
    if (error) throw error;
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

async function loadRecap(userId: string, period: RecapPeriod) {
  const plates = (counts: boolean) => {
    const columns: string = `${FIELDS}, ${POST_TAGS}${counts ? ', post_reactions(count), post_comments(count)' : ''}`;
    return pagedRows<Row>((from, to) =>
      supabase
        .from('posts')
        .select(columns)
        .eq('user_id', userId)
        .gte('eaten_on', period.start)
        .lt('eaten_on', period.end)
        .order('eaten_on', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    );
  };
  const earlier = pagedRows<Pick<Row, 'id' | 'eaten_on' | 'place_id' | 'location_name' | 'location_lat' | 'location_lng'>>(
    (from, to) =>
      supabase
        .from('posts')
        .select('id, eaten_on, place_id, location_name, location_lat, location_lng')
        .eq('user_id', userId)
        .lt('eaten_on', period.start)
        .not('location_lat', 'is', null)
        .order('id', { ascending: true })
        .range(from, to)
  );
  // Reaction and comment counts are a nice extra; without them the rest of the recap still works.
  const [rows, before] = await Promise.all([
    plates(true).catch((err) => {
      reportError(err, { where: 'recap counts' });
      return plates(false);
    }),
    earlier,
  ]);
  const earlierSpots = new Set(before.flatMap((row) => spotKey(row) ?? []));

  const recapPlates: RecapPlate[] = rows.map((row) => {
    const hour = row.local_hour;
    const late =
      typeof hour === 'number' ? mealOfHour(hour) === 'late' : mealOfHour(new Date(row.created_at).getHours()) === 'late';
    return {
      id: row.id,
      eaten_on: row.eaten_on,
      spot: spotKey(row),
      spotName: row.location_name?.trim() || (spotKey(row) ? UNNAMED_PIN : null),
      meal: plateMeal(row),
      late,
      responses: (row.post_reactions?.[0]?.count ?? 0) + (row.post_comments?.[0]?.count ?? 0),
      with: (row.tags ?? []).map((tag) => (tag.profiles?.display_name || tag.profiles?.username || 'a foodie').toLowerCase()),
    };
  });
  const recap = buildRecap(recapPlates, period, earlierSpots, localDate());
  const loved = recap.mostLoved ? rows.find((row) => row.id === recap.mostLoved?.id) : null;
  const photo = loved ? (await signPaths([loved.food_path])).get(loved.food_path) ?? null : null;
  return { recap, photo };
}

/**
 * Your month or year in food, as a card you can share: how much you posted, where, when, and with whom.
 * Deliberately no streaks or "missed days": the app is about meals, not guilt.
 */
export default function RecapScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const today = localDate();
  const [period, setPeriod] = useState<RecapPeriod>(() => recapPeriod('year', today));
  const [result, setResult] = useState<{ key: string; recap: Recap; photo: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  const request = useRef(0);
  const key = `${period.kind}:${period.start}`;
  const current = recapPeriod(period.kind, today);
  const atLatest = period.start >= current.start;

  const load = useCallback(async () => {
    if (!user) return;
    const version = ++request.current;
    setError(null);
    try {
      const loaded = await loadRecap(user.id, period);
      if (version === request.current) setResult({ key: `${period.kind}:${period.start}`, ...loaded });
    } catch (err) {
      if (version === request.current) setError(errorText(err, 'could not build your recap.'));
    }
  }, [user, period]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  function setKind(kind: RecapKind) {
    setPeriod(recapPeriod(kind, kind === period.kind ? period.start : today));
  }

  function step(direction: -1 | 1) {
    if (direction === 1 && atLatest) return;
    buzz.tick();
    setPeriod((p) => shiftPeriod(p, direction));
  }

  async function share() {
    if (!card.current) return;
    setSharing(true);
    try {
      const uri = await captureRef(card, { format: 'png', quality: 1, result: 'tmpfile' });
      if (!(await Sharing.isAvailableAsync())) throw new Error('sharing is not available on this device.');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'share your wrapped', UTI: 'public.png' });
      buzz.success();
    } catch (err) {
      setError(errorText(err, 'could not share your recap.'));
    } finally {
      setSharing(false);
    }
  }

  const recap = result?.key === key ? result.recap : null;
  const photo = result?.key === key ? result.photo : null;
  const label = periodLabel(period);
  const name = (profile?.display_name || profile?.username || '').toLowerCase();
  const lines = recap ? recapLines(recap) : [];
  const canShare = Platform.OS !== 'web';

  return (
    <Screen scroll contentStyle={styles.content}>
      <StackHeader title="good eats wrapped" subtitle="your year in food, or any month" />
      <Segmented
        options={[
          { value: 'month', label: 'month' },
          { value: 'year', label: 'year' },
        ]}
        value={period.kind}
        onChange={setKind}
      />

      <View style={styles.periodBar}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`previous ${period.kind}`}
          hitSlop={8}
          pressedScale={0.9}
          onPress={() => step(-1)}
          style={styles.arrow}
        >
          <Icon ios="chevron.left" md="chevron_left" size={18} color={colors.text} />
        </PressableScale>
        <Text style={styles.periodLabel} accessibilityRole="header">
          {label}
        </Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`next ${period.kind}`}
          accessibilityState={{ disabled: atLatest }}
          disabled={atLatest}
          hitSlop={8}
          pressedScale={0.9}
          onPress={() => step(1)}
          style={[styles.arrow, atLatest && styles.arrowOff]}
        >
          <Icon ios="chevron.right" md="chevron_right" size={18} color={colors.text} />
        </PressableScale>
      </View>

      <ErrorLine text={error} />

      {!recap ? (
        error ? null : (
          <Skeleton style={styles.skeleton}>
            <Bone h={420} r={radii.xl} />
          </Skeleton>
        )
      ) : !recap.plates ? (
        <EmptyNote
          ios="sparkles"
          md="auto_awesome"
          title={`no plates in ${label}`}
          body="post what you eat and your recap fills itself in."
          action={atLatest ? 'post a meal' : undefined}
          onAction={atLatest ? () => router.push('/capture') : undefined}
        />
      ) : (
        <>
          <View ref={card} collapsable={false} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardBrand}>
                good eats<Text style={styles.cardDot}>.</Text>
              </Text>
              <Text style={styles.cardPeriod}>{label}</Text>
            </View>

            <View>
              <Text style={styles.bigNumber}>{recap.plates}</Text>
              <Text style={styles.bigLabel}>
                {recap.plates === 1 ? 'plate' : 'plates'}
                {name ? ` from ${name}` : ''}
              </Text>
            </View>

            <View style={styles.statGrid}>
              <Stat value={`${recap.days}`} label={`of ${recap.daysSoFar} days posted`} />
              <Stat value={`${recap.spots}`} label={recap.spots === 1 ? 'spot' : 'spots'} />
              <Stat value={`${recap.newSpots}`} label={recap.newSpots === 1 ? 'new spot' : 'new spots'} />
              <Stat value={`${recap.lateNights}`} label={recap.lateNights === 1 ? 'late night' : 'late nights'} />
            </View>

            {lines.length ? (
              <View style={styles.lines}>
                {lines.map((line) => (
                  <View key={line.label} style={styles.line}>
                    <Text style={styles.lineLabel}>{line.label}</Text>
                    <Text style={styles.lineValue} numberOfLines={1}>
                      {line.value}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {photo && recap.mostLoved ? (
              <View style={styles.loved}>
                <Image source={{ uri: photo }} style={styles.lovedPhoto} contentFit="cover" transition={imageFade(150)} />
                <View style={styles.lovedText}>
                  <Text style={styles.lineLabel}>most loved plate</Text>
                  <Text style={styles.lineValue}>
                    {recap.mostLoved.responses} {recap.mostLoved.responses === 1 ? 'response' : 'reactions & comments'}
                  </Text>
                </View>
              </View>
            ) : null}
          </View>

          {canShare ? (
            <Button
              label="share recap"
              loading={sharing}
              onPress={share}
              icon={<Icon ios="square.and.arrow.up" md="ios_share" size={16} color={colors.onAccent} />}
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}

function recapLines(recap: Recap) {
  const lines: { label: string; value: string }[] = [];
  if (recap.topSpot) lines.push({ label: 'your spot', value: `${recap.topSpot.name.toLowerCase()} · ${recap.topSpot.count}×` });
  if (recap.topMeal) lines.push({ label: 'your meal', value: `${recap.topMeal.meal} · ${recap.topMeal.count}×` });
  if (recap.topWeekday) lines.push({ label: 'big days', value: recap.topWeekday.day });
  if (recap.topCompanion) lines.push({ label: 'ate most with', value: recap.topCompanion.name });
  return lines;
}

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

const ON = brand.onTeal;
const ON_SOFT = brand.onTealSoft;
const ON_FAINT = brand.onTealPanel;

const useStyles = makeStyles((c) => ({
  content: {
    gap: space.md,
  },
  periodBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  arrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.card,
  },
  arrowOff: {
    opacity: 0.35,
  },
  periodLabel: {
    ...type.title,
    color: c.text,
  },
  skeleton: {
    gap: space.md,
  },
  // The card is always the app icon's teal, so a shared recap looks the same from light and dark mode.
  card: {
    padding: space.xl,
    gap: space.xl,
    borderRadius: radii.xl,
    backgroundColor: brand.teal,
    overflow: 'hidden',
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  cardBrand: {
    fontFamily: fonts.heavy,
    fontSize: 18,
    letterSpacing: -0.8,
    color: ON,
  },
  cardDot: {
    color: brand.tealDot,
  },
  cardPeriod: {
    ...type.label,
    color: ON_SOFT,
  },
  bigNumber: {
    fontFamily: fonts.heavy,
    fontSize: 72,
    lineHeight: 76,
    letterSpacing: -3,
    color: ON,
  },
  bigLabel: {
    fontFamily: fonts.semibold,
    fontSize: 17,
    color: ON_SOFT,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  stat: {
    flexBasis: '47%',
    flexGrow: 1,
    padding: space.md,
    borderRadius: radii.md,
    backgroundColor: ON_FAINT,
    gap: 2,
  },
  statValue: {
    fontFamily: fonts.bold,
    fontSize: 24,
    letterSpacing: -0.8,
    color: ON,
  },
  statLabel: {
    ...type.meta,
    color: ON_SOFT,
  },
  lines: {
    gap: space.sm,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.md,
    paddingBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: brand.onTealRule,
  },
  lineLabel: {
    ...type.meta,
    color: ON_SOFT,
  },
  lineValue: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: ON,
    flexShrink: 1,
    textAlign: 'right',
  },
  loved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  lovedPhoto: {
    width: 64,
    height: 64,
    borderRadius: radii.md,
    backgroundColor: ON_FAINT,
  },
  lovedText: {
    flex: 1,
    gap: 2,
  },
}));
