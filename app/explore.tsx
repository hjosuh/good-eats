import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MapFocus } from '@/components/PlaceMap.types';
import { ExploreMap } from '@/components/recs/ExploreMap';
import { hasPill, type MapSpot } from '@/components/recs/ExploreMap.types';
import {
  Card,
  Chip,
  EmptyNote,
  ErrorLine,
  IconButton,
  PlaceRow,
  PlaceRowsSkeleton,
  ScoreBadge,
  StackHeader,
  distanceLabel,
  leadScore,
  shortAddress,
} from '@/components/recs/kit';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { canShowMap } from '@/lib/mapsSupport';
import { nearbySpots } from '@/lib/geocode';
import { openInMaps, openPlaceDetails } from '@/lib/openMaps';
import {
  boxWidth,
  distanceMeters,
  SPOTS_MAX_WIDTH,
  telLink,
  untracked,
  websiteHost,
  type Point,
  type Spot,
  type SpotDetails,
} from '@/lib/places';
import {
  ensurePlace,
  explorePlaces,
  scoresByRef,
  setWant,
  type ExploreFilters,
  type PlaceStats,
  type ScoredPlace,
} from '@/lib/recs';
import { CUISINES, boxAround, formatScore, priceLabel, toScore, type Box } from '@/lib/scores';
import { spotKind } from '@/lib/spotKind';
import { userPoint } from '@/lib/userLocation';
import { vibeLabel, VIBES } from '@/lib/vibes';

const NEAR_SPAN = 0.06;
const DEFAULT_FOCUS: MapFocus = { lat: 39.5, lng: -98.35, span: 38 };
const WORLD: Box = { south: -85, west: -180, north: 85, east: 180 };
const LIST_SPAN = 0.6;
const FIRST_FIX_MS = 1500;
const DEBOUNCE_MS = 320;
/** Without a map, "explore" covers about this far around the person, which an area search handles well. */
const LIST_SPOTS_SPAN = 0.04;

type Mode = 'circle' | 'all';
const MODES: { value: Mode; label: string }[] = [
  { value: 'circle', label: 'rated by circle' },
  { value: 'all', label: 'explore' },
];

/** Spots your circle rated, plus the ones you rated or saved yourself. */
function byCircle(place: ScoredPlace) {
  return (place.circle_count ?? 0) > 0 || place.my_score != null || !!place.want;
}

function centerOf(box: Box): Point {
  const lngSpan = box.east >= box.west ? box.east - box.west : box.east - box.west + 360;
  const lng = box.west + lngSpan / 2;
  return { lat: (box.north + box.south) / 2, lng: lng > 180 ? lng - 360 : lng };
}

/** The map moved enough since an area search that its results may not cover what's in view. */
function drifted(now: Box, then: Box) {
  const width = boxWidth(then);
  return (
    distanceMeters(centerOf(now), centerOf(then)) / 111_000 > width * 0.25 || Math.abs(boxWidth(now) / width - 1) > 0.3
  );
}

function detailsOf(spot: SpotDetails): SpotDetails {
  const { category, cuisines, phone, website } = spot;
  return { category, cuisines, phone, website };
}

function asMapSpot(spot: Spot, stats?: PlaceStats & { place_id: string }): MapSpot & { ref: string } {
  const base = {
    name: spot.name,
    address: spot.address,
    lat: spot.lat,
    lng: spot.lng,
    cuisine: null,
    price: null,
    ...detailsOf(spot),
  };
  if (!stats) return { ...base, id: `spot:${spot.ref}`, ref: spot.ref, untracked: true };
  const { place_id, ...scores } = stats;
  return { ...base, ...scores, id: place_id, ref: spot.ref };
}

/**
 * Every place to eat in an area, rated or not, from an area search. Searches only run when asked: the maps
 * behind them limit how often they can be asked.
 */
function useSpots() {
  const [spots, setSpots] = useState<(MapSpot & { ref: string })[] | null>(null);
  const [searched, setSearched] = useState<Box | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const job = useRef<AbortController | null>(null);

  const search = useCallback(async (box: Box) => {
    job.current?.abort();
    const ctrl = new AbortController();
    job.current = ctrl;
    setSearching(true);
    setError(null);
    try {
      const found = await nearbySpots(box, ctrl.signal);
      const known = await scoresByRef(found.map((spot) => spot.ref)).catch(
        () => new Map<string, PlaceStats & { place_id: string }>()
      );
      if (ctrl.signal.aborted) return;
      setSpots(found.map((spot) => asMapSpot(spot, known.get(spot.ref))));
      setSearched(box);
    } catch {
      if (ctrl.signal.aborted) return;
      setError('could not search this area. try again in a moment.');
    } finally {
      if (job.current === ctrl) setSearching(false);
    }
  }, []);

  useEffect(() => () => job.current?.abort(), []);

  return { spots, setSpots, searched, searching, error, search };
}

/** What a screen shows for a mode: the rated spots it asked for, plus any searched spots in "explore". */
function useShown(
  mode: Mode,
  places: ScoredPlace[] | null,
  spots: (MapSpot & { ref: string })[] | null,
  filtering: boolean,
  me: Point | null
): MapSpot[] | null {
  return useMemo(() => {
    if (!places) return null;
    const rated: MapSpot[] = mode === 'circle' ? places.filter(byCircle) : places;
    if (!spots) return withDistance(rated, me);
    // A rated spot the area search also found gets what the map knows about it (what it is, phone, website).
    const found = new Map(spots.filter((spot) => !spot.untracked).map((spot) => [spot.id, spot]));
    const known = rated.map((place) => {
      const spot = found.get(place.id);
      return spot ? { ...detailsOf(spot), ref: spot.ref, ...place } : place;
    });
    // Filters describe rated spots (cuisine, price, scores), which spots nobody rated can't match.
    if (mode === 'circle' || filtering) return withDistance(known, me);
    const ids = new Set(rated.map((place) => place.id));
    const extra = untracked(
      spots.filter((spot) => !ids.has(spot.id)),
      rated
    );
    return withDistance([...known, ...extra], me);
  }, [mode, places, spots, filtering, me]);
}

/**
 * Opening or saving a spot nobody tracks yet adds it to good eats first. `onTracked` hears the spot's real id
 * once it has one.
 */
function useTrack(
  setSpots: (update: (prev: (MapSpot & { ref: string })[] | null) => (MapSpot & { ref: string })[] | null) => void,
  onTracked?: (from: string, to: string) => void
) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const track = useCallback(
    async (place: MapSpot): Promise<string | null> => {
      if (!place.untracked) return place.id;
      if (!place.ref) return null;
      setBusy(place.id);
      setError(null);
      try {
        const id = await ensurePlace({ ...place, ref: place.ref });
        setSpots(
          (prev) => prev?.map((spot) => (spot.id === place.id ? { ...spot, id, untracked: false } : spot)) ?? prev
        );
        onTracked?.(place.id, id);
        return id;
      } catch (err) {
        buzz.error();
        setError(errorText(err, 'could not open that spot.'));
        return null;
      } finally {
        setBusy(null);
      }
    },
    [setSpots, onTracked]
  );

  const open = useCallback(
    async (place: MapSpot) => {
      buzz.tick();
      const id = await track(place);
      if (id) router.push({ pathname: '/place/[id]', params: { id } });
    },
    [track]
  );

  const openReviews = useCallback(
    async (place: MapSpot) => {
      const placeId = await track(place);
      if (placeId) router.push({ pathname: '/reviews/[placeId]', params: { placeId } });
    },
    [track]
  );

  return { track, open, openReviews, busy, error };
}

export default function ExploreScreen() {
  const [start, setStart] = useState<{
    focus: MapFocus;
    me: Point | null;
  } | null>(null);

  // Wait briefly for a location so the map opens on the person; otherwise start wide and fly in once it arrives.
  useEffect(() => {
    let live = true;
    const fix = userPoint('open');
    const timer = setTimeout(() => live && setStart((s) => s ?? { focus: DEFAULT_FOCUS, me: null }), FIRST_FIX_MS);
    fix.then((r) => {
      if (!live) return;
      clearTimeout(timer);
      const me = r.ok ? r.point : null;
      setStart((s) => {
        if (!s) return { focus: me ? { ...me, span: NEAR_SPAN } : DEFAULT_FOCUS, me };
        return me ? { focus: { ...me, span: NEAR_SPAN }, me } : s;
      });
    });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  if (!canShowMap) return <ExploreList me={start?.me ?? null} ready={!!start} />;
  return <ExploreMapScreen start={start} />;
}

function useExplore(initialBox: Box | null) {
  const [filters, setFilters] = useState<ExploreFilters>({});
  const [places, setPlaces] = useState<ScoredPlace[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<Box | null>(initialBox);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const run = useCallback(async () => {
    if (!box.current) return;
    const n = ++seq.current;
    setLoading(true);
    try {
      const rows = await explorePlaces(box.current, filtersRef.current);
      if (n !== seq.current) return;
      setPlaces(rows);
      setError(null);
    } catch (err) {
      if (n !== seq.current) return;
      setPlaces((prev) => prev ?? []);
      setError(errorText(err, 'could not load spots here.'));
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, []);

  const move = useCallback(
    (next: Box) => {
      box.current = next;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(run, DEBOUNCE_MS);
    },
    [run]
  );

  useEffect(() => {
    run();
  }, [filters, run]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  return { filters, setFilters, places, setPlaces, loading, error, move };
}

function FilterChips({
  filters,
  onChange,
  onCuisine,
}: {
  filters: ExploreFilters;
  onChange: (next: ExploreFilters) => void;
  onCuisine: () => void;
}) {
  const styles = useStyles();
  const [vibeOpen, setVibeOpen] = useState(false);
  return (
    <>
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.chips}
    >
      <Chip
        label={filters.cuisine ?? 'cuisine'}
        ios="fork.knife"
        md="restaurant"
        active={!!filters.cuisine}
        onPress={onCuisine}
      />
      <Chip
        label="circle 4+"
        ios="person.2.fill"
        md="group"
        active={!!filters.circle}
        onPress={() => onChange({ ...filters, circle: !filters.circle })}
      />
      <Chip
        label="has reviews"
        ios="star.bubble"
        md="reviews"
        active={!!filters.reviewed}
        onPress={() => onChange({ ...filters, reviewed: !filters.reviewed })}
      />
      <Chip
        label="want to try"
        ios="bookmark.fill"
        md="bookmark"
        active={!!filters.want}
        onPress={() => onChange({ ...filters, want: !filters.want })}
      />
      <Chip
        label={filters.vibe ? vibeLabel(filters.vibe) ?? 'good for' : '✨ good for'}
        active={!!filters.vibe}
        onPress={() => setVibeOpen(true)}
      />
      <Chip
        label="🌙 late night"
        active={!!filters.lateNight}
        onPress={() => onChange({ ...filters, lateNight: !filters.lateNight })}
      />
      {[1, 2, 3, 4].map((p) => (
        <Chip
          key={p}
          label={priceLabel(p)}
          active={filters.price === p}
          onPress={() => onChange({ ...filters, price: filters.price === p ? null : p })}
        />
      ))}
    </ScrollView>
    <Sheet open={vibeOpen} onClose={() => setVibeOpen(false)}>
      <Text style={styles.sheetTitle}>good for</Text>
      <View style={styles.cuisines}>
        <Chip
          label="anything"
          active={!filters.vibe}
          onPress={() => {
            onChange({ ...filters, vibe: null });
            setVibeOpen(false);
          }}
        />
        {VIBES.map((v) => (
          <Chip
            key={v.value}
            label={`${v.emoji} ${v.label}`}
            active={filters.vibe === v.value}
            onPress={() => {
              onChange({ ...filters, vibe: filters.vibe === v.value ? null : v.value });
              setVibeOpen(false);
            }}
          />
        ))}
      </View>
    </Sheet>
    </>
  );
}

function CuisineSheet({
  open,
  value,
  onClose,
  onPick,
}: {
  open: boolean;
  value: string | null | undefined;
  onClose: () => void;
  onPick: (cuisine: string | null) => void;
}) {
  const styles = useStyles();
  return (
    <Sheet open={open} onClose={onClose}>
      <Text style={styles.sheetTitle}>cuisine</Text>
      <View style={styles.cuisines}>
        <Chip label="any" active={!value} onPress={() => onPick(null)} />
        {CUISINES.map((c) => (
          <Chip key={c} label={c} active={value === c} onPress={() => onPick(c)} />
        ))}
      </View>
    </Sheet>
  );
}

function withDistance<T extends ScoredPlace>(places: T[], me: Point | null): T[] {
  if (!me) return places;
  return places.map((p) => ({ ...p, km: distanceMeters(me, p) / 1000 }));
}

/** Best rated first for your circle's spots; nearest first when looking at every spot. */
function ordered(places: MapSpot[], mode: Mode, from: Point | null): MapSpot[] {
  const far = (place: MapSpot) => (from ? distanceMeters(from, place) : 0);
  const score = (place: MapSpot) => leadScore(place).score ?? 0;
  return [...places].sort((a, b) => (mode === 'circle' ? score(b) - score(a) : 0) || far(a) - far(b));
}

function ModeSwitch({ mode, flat, onChange }: { mode: Mode; flat?: boolean; onChange: (next: Mode) => void }) {
  const styles = useStyles();
  return (
    <View style={[styles.modes, flat && styles.modesFlat]}>
      <Segmented options={MODES} value={mode} onChange={onChange} />
    </View>
  );
}

function ExploreMapScreen({ start }: { start: { focus: MapFocus; me: Point | null } | null }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { filters, setFilters, places, setPlaces, loading, error, move } = useExplore(null);
  const { spots, setSpots, searched, searching, error: spotsError, search } = useSpots();
  const [mode, setMode] = useState<Mode>('circle');
  const [view, setView] = useState<'map' | 'list'>('map');
  const [box, setBox] = useState<Box | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(start?.focus ?? null);
  const [me, setMe] = useState<Point | null>(start?.me ?? null);
  const [selected, setSelected] = useState<string | null>(null);
  // A tapped pin that stood for several crowded spots: the spots, to pick one from.
  const [group, setGroup] = useState<string[] | null>(null);
  const [cuisineOpen, setCuisineOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [topHeight, setTopHeight] = useState(0);
  const [bottomHeight, setBottomHeight] = useState(0);
  const onTracked = useCallback((from: string, to: string) => {
    setSelected((id) => (id === from ? to : id));
    setGroup((ids) => ids?.map((id) => (id === from ? to : id)) ?? ids);
  }, []);
  const select = useCallback((id: string | null) => {
    setGroup(null);
    setSelected(id);
  }, []);
  const showGroup = useCallback((ids: string[]) => {
    setSelected(null);
    setGroup(ids);
  }, []);
  const { track, open, openReviews, busy, error: trackError } = useTrack(setSpots, onTracked);

  useEffect(() => {
    if (!start) return;
    setFocus(start.focus);
    if (start.me) setMe(start.me);
  }, [start]);

  const onMove = useCallback(
    (next: Box) => {
      setBox(next);
      move(next);
    },
    [move]
  );

  const filtering = Object.values(filters).some(Boolean);
  const shown = useShown(mode, places, spots, filtering, me);
  const current = shown?.find((p) => p.id === selected) ?? null;
  const grouped = useMemo(() => {
    const ids = new Set(group);
    const found = shown?.filter((p) => ids.has(p.id)) ?? [];
    return found.length > 1 ? found : null;
  }, [group, shown]);
  const list = useMemo(
    () => (shown ? ordered(shown, mode, me ?? (box ? centerOf(box) : null)) : null),
    [shown, mode, me, box]
  );
  const count = shown?.length ?? 0;

  const tooWide = !!box && boxWidth(box) > SPOTS_MAX_WIDTH;
  const canSearch = mode === 'all' && !filtering && !!box;
  const showSearch = canSearch && (searching || !searched || drifted(box, searched));

  function searchHere() {
    if (!box || searching) return;
    if (tooWide) {
      buzz.error();
      return;
    }
    buzz.tick();
    select(null);
    search(box);
  }

  function changeMode(next: Mode) {
    setMode(next);
    select(null);
    setNote(null);
    // The first look at every spot searches right away; after that, only when asked.
    if (next === 'all' && !spots && !searching && box && !filtering && boxWidth(box) <= SPOTS_MAX_WIDTH) search(box);
  }

  async function locate() {
    buzz.tick();
    setLocating(true);
    setNote(null);
    const r = await userPoint('locate');
    setLocating(false);
    if (r.ok) {
      setMe(r.point);
      setFocus({ ...r.point, span: NEAR_SPAN });
    } else {
      setNote(r.reason === 'blocked' ? 'turn on location for good eats in settings.' : 'could not find you right now.');
    }
  }

  async function toggleWant(place: MapSpot) {
    const want = !place.want;
    buzz.tick();
    const id = await track(place);
    if (!id) return;
    const patch = (value: boolean) => {
      setPlaces((prev) => prev?.map((p) => (p.id === id ? { ...p, want: value } : p)) ?? prev);
      setSpots((prev) => prev?.map((p) => (p.id === id ? { ...p, want: value } : p)) ?? prev);
    };
    patch(want);
    try {
      await setWant(id, want);
    } catch {
      patch(!want);
      buzz.error();
    }
  }

  const notice = error ?? spotsError ?? trackError ?? note;
  const busyLoading = loading || searching;
  const empty =
    shown && !shown.length && !busyLoading && (mode === 'circle' || filtering || spots !== null)
      ? mode === 'circle'
        ? {
            title: filters.reviewed ? 'no reviewed circle spots in view' : 'no circle spots in view',
            body: filters.reviewed
              ? 'zoom out, or see reviews from everyone.'
              : filtering
                ? 'try fewer filters, or zoom out.'
                : 'zoom out, or see every spot around here.',
            action: filtering && !filters.reviewed ? undefined : 'explore',
          }
        : {
            title: filters.reviewed ? 'no reviewed spots in view' : 'nothing here yet',
            body: filters.reviewed ? 'zoom out to find some.' : filtering ? 'try fewer filters.' : 'move the map and search this area.',
            action: undefined,
          }
      : null;

  return (
    <View style={styles.fill}>
      {focus ? (
        <ExploreMap
          places={shown ?? []}
          focus={focus}
          selected={selected}
          onSelect={select}
          onCluster={showGroup}
          onMove={onMove}
          showsUserLocation={!!me}
          bottomInset={bottomHeight}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.mapWait]}>
          <ActivityIndicator color={colors.textMuted} />
        </View>
      )}

      {view === 'list' ? (
        <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={styles.listLayer}>
          <FlatList
            data={list ?? []}
            keyExtractor={(p) => p.id}
            contentContainerStyle={[
              styles.listRows,
              { paddingTop: topHeight + space.xs, paddingBottom: insets.bottom + 96 },
            ]}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item, index }) => (
              <PlaceRow
                place={item}
                first={index === 0}
                onPress={filters.reviewed ? () => openReviews(item) : item.untracked ? () => open(item) : undefined}
                right={busy === item.id ? <ActivityIndicator size="small" color={colors.textMuted} /> : undefined}
              />
            )}
            ListEmptyComponent={
              list === null ? (
                <PlaceRowsSkeleton count={8} />
              ) : empty ? (
                <EmptyNote
                  ios="map"
                  md="map"
                  title={empty.title}
                  body={empty.body}
                  action={empty.action}
                  onAction={empty.action ? () => changeMode('all') : undefined}
                />
              ) : busyLoading ? (
                <PlaceRowsSkeleton count={6} />
              ) : undefined
            }
            ListFooterComponent={searching && list?.length ? <PlaceRowsSkeleton count={3} /> : undefined}
          />
        </Animated.View>
      ) : null}

      <View
        style={[styles.top, { paddingTop: insets.top + space.sm }, view === 'list' && styles.topSolid]}
        pointerEvents={view === 'list' ? 'auto' : 'box-none'}
        onLayout={(e) => setTopHeight(e.nativeEvent.layout.height)}
      >
        <View style={styles.topBar} pointerEvents="box-none">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="back"
            pressedScale={0.9}
            hitSlop={8}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/recs'))}
            style={[styles.round, view === 'list' && styles.flat]}
          >
            <Icon ios="chevron.left" md="arrow_back" size={19} color={colors.text} />
          </PressableScale>
          <ModeSwitch mode={mode} flat={view === 'list'} onChange={changeMode} />
        </View>
        <FilterChips filters={filters} onChange={setFilters} onCuisine={() => setCuisineOpen(true)} />
        {showSearch ? (
          <Animated.View entering={FadeInDown.duration(200)} exiting={FadeOut.duration(150)} style={styles.center}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={tooWide ? 'zoom in to search this area' : 'search this area'}
              accessibilityState={{ disabled: tooWide || searching, busy: searching }}
              pressedScale={0.95}
              onPress={searchHere}
              style={[styles.searchPill, tooWide && !searching && styles.searchPillMuted]}
            >
              {searching ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <Icon
                  ios={tooWide ? 'plus.magnifyingglass' : 'arrow.clockwise'}
                  md={tooWide ? 'zoom_in' : 'refresh'}
                  size={14}
                  color={tooWide ? colors.textMuted : colors.text}
                />
              )}
              <Text style={[styles.searchText, tooWide && !searching && styles.searchTextMuted]}>
                {searching ? 'searching this area' : tooWide ? 'zoom in to search' : 'search this area'}
              </Text>
            </PressableScale>
          </Animated.View>
        ) : null}
        {notice ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
      </View>

      <View
        style={[styles.bottom, { paddingBottom: insets.bottom + space.md }]}
        pointerEvents="box-none"
        onLayout={(e) => setBottomHeight(Math.round(e.nativeEvent.layout.height))}
      >
        <View style={styles.bottomRow} pointerEvents="box-none">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={view === 'map' ? `show ${count} spots as a list` : 'show the map'}
            pressedScale={0.95}
            onPress={() => {
              buzz.tick();
              setView((v) => (v === 'map' ? 'list' : 'map'));
            }}
            style={styles.listPill}
          >
            <Icon
              ios={view === 'map' ? 'list.bullet' : 'map'}
              md={view === 'map' ? 'list' : 'map'}
              size={15}
              color={colors.onAccent}
            />
            <Text style={styles.listPillText}>{view === 'map' ? 'list' : 'map'}</Text>
            {view === 'map' ? (
              busyLoading ? (
                <ActivityIndicator size="small" color={colors.onAccent} style={styles.pillSpinner} />
              ) : shown ? (
                <Text style={styles.listPillCount}>{count}</Text>
              ) : null
            ) : null}
          </PressableScale>
          {view === 'map' ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="center on me"
              pressedScale={0.9}
              onPress={locate}
              style={styles.round}
            >
              {locating ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <Icon ios="location.fill" md="my_location" size={17} color={colors.accent} />
              )}
            </PressableScale>
          ) : null}
        </View>
        {view === 'list' ? null : current ? (
          <Animated.View key={current.id} entering={FadeInDown.duration(220)} exiting={FadeOut.duration(150)}>
            <SpotCard
              place={current}
              busy={busy === current.id}
              onOpen={() => open(current)}
              onReviews={() => openReviews(current)}
              onWant={() => toggleWant(current)}
            />
          </Animated.View>
        ) : grouped ? (
          <Animated.View key="group" entering={FadeInDown.duration(220)} exiting={FadeOut.duration(150)}>
            <GroupCard places={grouped} onPick={select} />
          </Animated.View>
        ) : empty ? (
          <Animated.View entering={FadeIn.duration(200)} style={styles.emptyCard}>
            <View style={styles.flex}>
              <Text style={styles.emptyTitle}>{empty.title}</Text>
              <Text style={styles.emptyBody}>{empty.body}</Text>
            </View>
            {empty.action ? <Chip label={empty.action} ios="map" md="map" onPress={() => changeMode('all')} /> : null}
          </Animated.View>
        ) : null}
      </View>

      <CuisineSheet
        open={cuisineOpen}
        value={filters.cuisine}
        onClose={() => setCuisineOpen(false)}
        onPick={(cuisine) => {
          setFilters({ ...filters, cuisine });
          setCuisineOpen(false);
        }}
      />
    </View>
  );
}

/** "🍣 sushi · $$ · 12 main st · 0.4 km": what a spot is, then whatever else is known about it. */
function spotMeta(place: MapSpot): string {
  const kind = spotKind(place);
  return [`${kind.emoji} ${kind.label}`, priceLabel(place.price), shortAddress(place.address), distanceLabel(place.km)]
    .filter(Boolean)
    .join(' · ');
}

/** A small pill under a spot card that opens something outside the card. */
function SpotAction({
  label,
  ios,
  md,
  busy,
  onPress,
}: {
  label: string;
  ios: SFSymbol;
  md: AndroidSymbol;
  busy?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: !!busy }}
      pressedScale={0.95}
      disabled={busy}
      onPress={() => {
        buzz.tick();
        onPress();
      }}
      style={styles.action}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.textMuted} style={styles.actionBusy} />
      ) : (
        <Icon ios={ios} md={md} size={13} color={colors.textMuted} />
      )}
      <Text style={styles.actionText} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

/**
 * The tapped pin: name, what it is, its three scores (or that nobody rated it yet) and a bookmark, then its
 * reviews, what the maps know about it (hours, phone, address), directions, and a call or the website when the map knows them. Tap through.
 */
function SpotCard({
  place,
  busy,
  onOpen,
  onReviews,
  onWant,
}: {
  place: MapSpot;
  busy: boolean;
  onOpen: () => void;
  onReviews: () => void;
  onWant: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [opening, setOpening] = useState(false);
  const rated = hasPill(place);
  const meta = spotMeta(place);
  const phone = place.phone;
  const website = place.website;
  const outside = (go: () => Promise<unknown>) => {
    go().catch(() => buzz.error());
  };
  const details = async () => {
    setOpening(true);
    try {
      await openPlaceDetails(place);
    } finally {
      setOpening(false);
    }
  };
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`open ${place.name}`}
      pressedScale={0.985}
      onPress={onOpen}
      style={styles.spot}
    >
      <View style={styles.spotHead}>
        <View style={styles.flex}>
          <Text style={styles.spotName} numberOfLines={1}>
            {place.name.toLowerCase()}
          </Text>
          <Text style={styles.spotMeta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
        {busy ? (
          <ActivityIndicator size="small" color={colors.textMuted} style={styles.spotBusy} />
        ) : (
          <IconButton
            ios={place.want ? 'bookmark.fill' : 'bookmark'}
            md="bookmark"
            label={place.want ? 'remove from want to try' : 'want to try'}
            active={!!place.want}
            onPress={onWant}
          />
        )}
      </View>
      {rated ? (
        <View style={styles.spotScores}>
          <ScoreBadge score={toScore(place.my_score)} caption="you" />
          <ScoreBadge score={toScore(place.circle_score)} caption="circle" />
          <ScoreBadge score={toScore(place.avg_score)} caption="avg" />
          <View style={styles.flex} />
          <Text style={styles.spotCount}>
            {place.rating_count ?? 0} {(place.rating_count ?? 0) === 1 ? 'rating' : 'ratings'}
          </Text>
        </View>
      ) : (
        <View style={styles.spotFresh}>
          <Text style={styles.spotFreshText}>no ratings yet · be the first</Text>
          <Icon ios="chevron.right" md="chevron_right" size={13} color={colors.textFaint} />
        </View>
      )}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.actionsScroll}
        contentContainerStyle={styles.actions}
      >
        <SpotAction
          label={place.review_count ? `reviews · ${place.review_count}` : 'reviews'}
          ios="star.bubble"
          md="reviews"
          onPress={onReviews}
        />
        <SpotAction label="information" ios="info.circle" md="info" busy={opening} onPress={() => outside(details)} />
        <SpotAction
          label="directions"
          ios="arrow.triangle.turn.up.right.diamond"
          md="directions"
          onPress={() => outside(() => openInMaps(place))}
        />
        {phone ? (
          <SpotAction
            label="call"
            ios="phone"
            md="call"
            onPress={() => outside(() => Linking.openURL(telLink(phone)))}
          />
        ) : null}
        {website ? (
          <SpotAction
            label={websiteHost(website) || 'website'}
            ios="safari"
            md="language"
            onPress={() => outside(() => Linking.openURL(website))}
          />
        ) : null}
      </ScrollView>
    </PressableScale>
  );
}

/** A pin that stood for several spots too close to name them all: each of them, with its score, to pick one. */
function GroupCard({ places, onPick }: { places: MapSpot[]; onPick: (id: string) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[styles.spot, styles.group]}>
      <Text style={styles.groupTitle}>{places.length} spots here</Text>
      <ScrollView style={styles.groupScroll} showsVerticalScrollIndicator={false} bounces={false}>
        {places.map((place, index) => {
          const kind = spotKind(place);
          const { score } = leadScore(place);
          const meta = [kind.label, shortAddress(place.address)].filter(Boolean).join(' · ');
          return (
            <PressableScale
              key={place.id}
              accessibilityRole="button"
              accessibilityLabel={`show ${place.name}`}
              pressedScale={0.98}
              onPress={() => {
                buzz.tick();
                onPick(place.id);
              }}
              style={[styles.groupRow, index > 0 && styles.groupRowLine]}
            >
              <Text style={styles.groupEmoji} allowFontScaling={false}>
                {kind.emoji}
              </Text>
              <View style={styles.flex}>
                <Text style={styles.groupName} numberOfLines={1}>
                  {place.name.toLowerCase()}
                </Text>
                <Text style={styles.groupMeta} numberOfLines={1}>
                  {meta}
                </Text>
              </View>
              {hasPill(place) && score !== null ? <Text style={styles.groupScore}>{formatScore(score)}</Text> : null}
              <Icon ios="chevron.right" md="chevron_right" size={13} color={colors.textFaint} />
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Without a map (web, or Android builds with no maps key): the same spots and filters as a list near you. */
function ExploreList({ me, ready }: { me: Point | null; ready: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const initial = me ? boxAround(me, LIST_SPAN) : WORLD;
  const { filters, setFilters, places, loading, error, move } = useExplore(ready ? initial : null);
  const { spots, setSpots, searching, error: spotsError, search } = useSpots();
  const { open, openReviews, busy, error: trackError } = useTrack(setSpots);
  const [mode, setMode] = useState<Mode>('circle');
  const [cuisineOpen, setCuisineOpen] = useState(false);

  useEffect(() => {
    if (ready) move(me ? boxAround(me, LIST_SPAN) : WORLD);
  }, [ready, me, move]);

  const filtering = Object.values(filters).some(Boolean);
  const spotsBox = useMemo(() => (me ? boxAround(me, LIST_SPOTS_SPAN) : null), [me]);
  useEffect(() => {
    if (mode === 'all' && spotsBox && !spots) search(spotsBox);
    // Only the first look at every spot searches; the list stays put after that.
  }, [mode, spotsBox, spots, search]);

  const shown = useShown(mode, places, spots, filtering, me);
  const rows = useMemo(() => (shown ? ordered(shown, mode, me) : null), [shown, mode, me]);
  const subtitle =
    mode === 'circle'
      ? me
        ? 'your circle’s spots near you'
        : 'your circle’s spots everywhere'
      : me
        ? 'every spot near you'
        : 'rated spots everywhere. turn on location to see every spot near you.';

  return (
    <Screen scroll contentStyle={styles.listContent}>
      <StackHeader title="explore" subtitle={subtitle} />
      <Segmented options={MODES} value={mode} onChange={setMode} />
      <FilterChips filters={filters} onChange={setFilters} onCuisine={() => setCuisineOpen(true)} />
      <ErrorLine text={error ?? spotsError ?? trackError} />
      {rows === null || (loading && !rows.length) || (searching && !rows.length) ? (
        <Card>
          <PlaceRowsSkeleton count={6} />
        </Card>
      ) : rows.length ? (
        <Card>
          {rows.map((p, i) => (
            <PlaceRow
              key={p.id}
              place={p}
              first={i === 0}
              onPress={filters.reviewed ? () => openReviews(p) : p.untracked ? () => open(p) : undefined}
              right={busy === p.id ? <ActivityIndicator size="small" color={colors.textMuted} /> : undefined}
            />
          ))}
          {searching ? <PlaceRowsSkeleton count={3} /> : null}
        </Card>
      ) : (
        <EmptyNote
          ios="map"
          md="map"
          title={mode === 'circle' ? 'no circle spots yet' : 'no spots found'}
          body={
            filtering
              ? 'try fewer filters.'
              : mode === 'circle'
                ? 'rate a spot you love, or explore every spot around.'
                : 'try again in a moment.'
          }
          action={!filtering && mode === 'circle' ? 'explore' : undefined}
          onAction={() => setMode('all')}
        />
      )}
      <CuisineSheet
        open={cuisineOpen}
        value={filters.cuisine}
        onClose={() => setCuisineOpen(false)}
        onPick={(cuisine) => {
          setFilters({ ...filters, cuisine });
          setCuisineOpen(false);
        }}
      />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  fill: {
    flex: 1,
    backgroundColor: c.bg,
  },
  mapWait: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.fill,
  },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    gap: space.sm,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  round: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  modes: {
    flex: 1,
    borderRadius: radii.md,
    backgroundColor: c.fill,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  modesFlat: {
    shadowOpacity: 0,
    elevation: 0,
  },
  flat: {
    backgroundColor: c.fill,
    shadowOpacity: 0,
    elevation: 0,
  },
  topSolid: {
    backgroundColor: c.bg,
    paddingBottom: space.sm,
  },
  center: {
    alignItems: 'center',
  },
  searchPill: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md + 2,
    borderRadius: radii.pill,
    backgroundColor: c.surface,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  searchPillMuted: {
    shadowOpacity: 0.06,
  },
  searchText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.text,
  },
  searchTextMuted: {
    color: c.textMuted,
  },
  chips: {
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  notice: {
    alignSelf: 'center',
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: c.surface,
  },
  noticeText: {
    ...type.meta,
    color: c.textMuted,
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    gap: space.md,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  listPill: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.lg,
    borderRadius: 21,
    backgroundColor: c.accent,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  listPillText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.onAccent,
  },
  listPillCount: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.onAccent,
    opacity: 0.7,
  },
  pillSpinner: {
    transform: [{ scale: 0.8 }],
  },
  listLayer: {
    ...StyleSheet.absoluteFill,
    backgroundColor: c.bg,
  },
  listRows: {
    paddingHorizontal: space.lg,
  },
  spot: {
    padding: space.lg,
    borderRadius: radii.xl,
    backgroundColor: c.surface,
    gap: space.md,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  spotHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  flex: {
    flex: 1,
  },
  spotName: {
    ...type.title,
    fontSize: 19,
    color: c.text,
  },
  spotMeta: {
    ...type.meta,
    color: c.textMuted,
    marginTop: 2,
  },
  spotScores: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
  },
  spotCount: {
    ...type.meta,
    fontSize: 12,
    color: c.textFaint,
  },
  spotBusy: {
    width: 40,
  },
  spotFresh: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  spotFreshText: {
    ...type.meta,
    color: c.textFaint,
  },
  actionsScroll: {
    marginHorizontal: -space.lg,
  },
  actions: {
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 30,
    maxWidth: 170,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    backgroundColor: c.fill,
  },
  actionBusy: {
    width: 13,
    height: 13,
    transform: [{ scale: 0.6 }],
  },
  actionText: {
    ...type.label,
    fontSize: 13,
    color: c.textMuted,
    flexShrink: 1,
  },
  group: {
    gap: space.xs,
    paddingBottom: space.sm,
  },
  groupTitle: {
    ...type.meta,
    color: c.textMuted,
  },
  groupScroll: {
    maxHeight: 216,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  groupRowLine: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  groupEmoji: {
    width: 22,
    fontSize: 17,
    textAlign: 'center',
  },
  groupName: {
    ...type.name,
    color: c.text,
  },
  groupMeta: {
    ...type.meta,
    fontSize: 12,
    color: c.textMuted,
  },
  groupScore: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: c.text,
    fontVariant: ['tabular-nums'],
  },
  emptyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radii.xl,
    backgroundColor: c.surface,
  },
  emptyTitle: {
    ...type.name,
    color: c.text,
  },
  emptyBody: {
    ...type.meta,
    color: c.textMuted,
  },
  sheetTitle: {
    ...type.title,
    color: c.text,
  },
  cuisines: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    marginTop: space.md,
  },
  listContent: {
    paddingTop: space.sm,
    gap: space.lg,
  },
}));
