import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { FoodHeatMap } from '@/components/FoodHeatMap';
import { EmptyNote, ErrorLine, StackHeader } from '@/components/recs/kit';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { foodSpots, MAP_RANGES, mapFocus, rangeStart, type FoodSpot, type MapPlate, type MapRange } from '@/lib/foodMap';
import { buzz } from '@/lib/haptics';
import { canShowMap } from '@/lib/mapsSupport';
import { localDate, shortDay } from '@/lib/meals';
import { UNNAMED_PIN } from '@/lib/places';
import { supabase } from '@/lib/supabase';

const PAGE = 1000;
const MAX_PLATES = 10000;

async function loadMapPlates(userId: string, since: string | null) {
  const plates: MapPlate[] = [];
  let missing = 0;
  for (let offset = 0; offset < MAX_PLATES; offset += PAGE) {
    let query = supabase
      .from('posts')
      .select('id, eaten_on, place_id, location_name, location_address, location_lat, location_lng')
      .eq('user_id', userId)
      .order('eaten_on', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + PAGE - 1);
    if (since) query = query.gte('eaten_on', since);
    const { data, error } = await query;
    if (error) throw error;
    for (const row of data as MapPlate[]) {
      if (row.location_lat == null || row.location_lng == null) missing += 1;
      else plates.push(row);
    }
    if (data.length < PAGE) break;
  }
  return { plates, missing };
}

/**
 * Your food map: a heat map of where you eat most, and the spots ranked by how many plates you've posted there.
 * Only your own plates, so nobody else's habits get mapped.
 */
export default function FoodMapScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [range, setRange] = useState<MapRange>('all');
  const [data, setData] = useState<{ range: MapRange; plates: MapPlate[]; missing: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!user) return;
    const version = ++request.current;
    setError(null);
    try {
      const result = await loadMapPlates(user.id, rangeStart(range, localDate()));
      if (version === request.current) setData({ range, ...result });
    } catch (err) {
      if (version === request.current) setError(errorText(err, 'could not load your food map.'));
    }
  }, [user, range]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => setSelected(null), [range]);

  const spots = useMemo(() => foodSpots(data?.plates ?? [], UNNAMED_PIN), [data]);
  const focus = useMemo(() => mapFocus(spots), [spots]);
  const plateCount = spots.reduce((sum, spot) => sum + spot.count, 0);
  const loading = !data && !error;
  const stale = data && data.range !== range;
  const today = localDate();
  const rangeLabel = MAP_RANGES.find((r) => r.value === range)?.label ?? '';

  function pick(spot: FoodSpot) {
    buzz.tick();
    setSelected(spot.key);
  }

  return (
    <Screen contentStyle={styles.content}>
      <StackHeader title="food map" subtitle="where you eat most" />
      <Segmented options={MAP_RANGES} value={range} onChange={setRange} />
      <ErrorLine text={error} />

      {loading ? (
        <Skeleton style={styles.skeleton}>
          {canShowMap ? <Bone h={300} r={radii.md} /> : null}
          {[170, 130, 150].map((w, i) => (
            <Bone key={i} w={w} h={14} />
          ))}
        </Skeleton>
      ) : !spots.length ? (
        <EmptyNote
          ios="map"
          md="map"
          title={range === 'all' ? 'no spots on your map yet' : `no spots ${rangeLabel}`}
          body={
            data?.missing
              ? 'add where you ate when you post a plate, and it lands here.'
              : 'post a plate with where you ate, and it lands here.'
          }
          action="post a meal"
          onAction={() => router.push('/capture')}
        />
      ) : (
        <>
          {canShowMap && focus ? (
            <View style={[styles.mapCard, stale && styles.stale]}>
              <FoodHeatMap
                spots={spots}
                focus={focus}
                selected={selected}
                onSelect={(key) => {
                  buzz.tick();
                  setSelected(key);
                }}
                style={StyleSheet.absoluteFill}
              />
            </View>
          ) : null}

          <View style={styles.summary}>
            <Text style={styles.summaryText}>
              <Text style={styles.summaryNum}>{plateCount}</Text> {plateCount === 1 ? 'plate' : 'plates'} at{' '}
              <Text style={styles.summaryNum}>{spots.length}</Text> {spots.length === 1 ? 'spot' : 'spots'}
            </Text>
            {data?.missing ? (
              <Text style={styles.hint}>
                {data.missing} without a location {data.missing === 1 ? "isn't" : "aren't"} shown
              </Text>
            ) : null}
          </View>

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
            {spots.map((spot, index) => {
              const active = spot.key === selected;
              return (
                <PressableScale
                  key={spot.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${index + 1}. ${spot.name}, ${spot.count} ${spot.count === 1 ? 'plate' : 'plates'}, last ${shortDay(spot.lastOn, today)}`}
                  accessibilityState={{ selected: active }}
                  pressedScale={0.98}
                  onPress={() => pick(spot)}
                  style={[styles.row, index > 0 && styles.rowDivider]}
                >
                  <Text style={[styles.rank, index < 3 && styles.rankTop]}>{index + 1}</Text>
                  <View style={styles.rowText}>
                    <Text style={[styles.name, active && styles.nameActive]} numberOfLines={1}>
                      {spot.name.toLowerCase()}
                    </Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {spot.count} {spot.count === 1 ? 'plate' : 'plates'} · last {shortDay(spot.lastOn, today)}
                    </Text>
                  </View>
                  {spot.placeId ? (
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={`open ${spot.name}`}
                      hitSlop={8}
                      pressedScale={0.9}
                      onPress={() => {
                        buzz.tick();
                        router.push({ pathname: '/place/[id]', params: { id: spot.placeId! } });
                      }}
                      style={styles.open}
                    >
                      <Icon ios="chevron.right" md="chevron_right" size={16} color={colors.textMuted} />
                    </PressableScale>
                  ) : null}
                </PressableScale>
              );
            })}
          </ScrollView>
        </>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    flex: 1,
    gap: space.md,
  },
  skeleton: {
    gap: space.md,
  },
  mapCard: {
    height: 300,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: c.card,
  },
  stale: {
    opacity: 0.6,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingHorizontal: 2,
  },
  summaryText: {
    ...type.meta,
    color: c.textMuted,
  },
  summaryNum: {
    ...type.figure,
    fontSize: 17,
    color: c.text,
  },
  hint: {
    ...type.meta,
    color: c.textFaint,
    flexShrink: 1,
    textAlign: 'right',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: space.xl,
  },
  row: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  rank: {
    ...type.figure,
    fontSize: 19,
    width: 26,
    color: c.textFaint,
    fontVariant: ['tabular-nums'],
  },
  rankTop: {
    color: c.accent,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...type.place,
    fontSize: 19,
    lineHeight: 24,
    color: c.text,
  },
  nameActive: {
    color: c.accent,
  },
  meta: {
    ...type.meta,
    color: c.textMuted,
  },
  open: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
