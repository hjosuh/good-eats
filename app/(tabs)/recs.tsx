import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { ReviewCard, type ReviewCardData } from '@/components/recs/ReviewCard';
import {
  Card,
  EmptyNote,
  ErrorLine,
  IconButton,
  ListShelf,
  PersonRow,
  PlaceRow,
  PlaceRowsSkeleton,
  Section,
  SectionTitle,
  Tile,
  TileRow,
} from '@/components/recs/kit';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { ScreenList } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { radii, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { searchPlaces } from '@/lib/geocode';
import { buzz } from '@/lib/haptics';
import { distanceMeters, type PlaceHit, type Point } from '@/lib/places';
import {
  browseLists,
  circleFavorites,
  dismissRec,
  ensurePlace,
  markRecsSeen,
  personName,
  ratedCount,
  recentReviews,
  recsInbox,
  scoresByRef,
  tasteMatches,
  trendingPlaces,
  type PlaceList,
  type PlaceRec,
  type RecentReview,
  type ScoredPlace,
  type TasteMatch,
} from '@/lib/recs';
import { matchLabel } from '@/lib/scores';
import { userPoint } from '@/lib/userLocation';

const HUB_STALE_MS = 60_000;

const SEARCH_DEBOUNCE_MS = 300;
const PEEK = 5;
const NO_REVIEWS: ReviewCardData[] = [];

type Hub = {
  inbox: PlaceRec[] | null;
  loves: ScoredPlace[] | null;
  trending: ScoredPlace[] | null;
  featured: PlaceList[] | null;
  twins: TasteMatch[] | null;
  fresh: RecentReview[] | null;
  been: number | null;
  want: PlaceList | null;
};

const EMPTY: Hub = {
  inbox: null,
  loves: null,
  trending: null,
  featured: null,
  twins: null,
  fresh: null,
  been: null,
  want: null,
};

export default function RecsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [hub, setHub] = useState<Hub>(EMPTY);
  const [near, setNear] = useState<Point | null>(null);
  const [nearKnown, setNearKnown] = useState(false);
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadSeq = useRef(0);

  useEffect(() => {
    let live = true;
    userPoint('open').then((r) => {
      if (!live) return;
      if (r.ok) setNear(r.point);
      setNearKnown(true);
    });
    return () => {
      live = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!user) return;
    const n = ++loadSeq.current;
    const put = <K extends keyof Hub>(key: K, value: Hub[K]) => {
      if (n === loadSeq.current) setHub((h) => ({ ...h, [key]: value }));
    };
    let failed: unknown = null;
    const each = <T,>(promise: Promise<T>, fallback: T, apply: (value: T) => void) =>
      promise
        .catch((err) => {
          failed ??= err;
          return fallback;
        })
        .then(apply);

    await Promise.all([
      each(recsInbox(user.id), [] as PlaceRec[], (inbox) => {
        put('inbox', inbox);
        if (inbox.some((r) => !r.seen_at)) markRecsSeen();
      }),
      each(circleFavorites(8), [] as ScoredPlace[], (v) => put('loves', v)),
      each(browseLists('featured'), [] as PlaceList[], (v) => put('featured', v)),
      each(tasteMatches(), [] as TasteMatch[], (v) => put('twins', v.slice(0, PEEK))),
      each(recentReviews(8), [] as RecentReview[], (v) => put('fresh', v)),
      each(ratedCount(user.id), null as number | null, (v) => put('been', v)),
      each(browseLists('mine'), [] as PlaceList[], (v) => put('want', v.find((l) => l.kind === 'want') ?? null)),
    ]);
    if (n === loadSeq.current) setError(failed ? errorText(failed, 'some recs could not load.') : null);
  }, [user]);

  const loadTrending = useCallback(async () => {
    if (!nearKnown) return;
    try {
      const rows = await trendingPlaces(near, 8);
      setHub((h) => ({ ...h, trending: rows }));
    } catch {
      setHub((h) => ({ ...h, trending: h.trending ?? [] }));
    }
  }, [near, nearKnown]);

  // Switching back to the tab only refetches once the hub is a minute old (pull to refresh any time). The hub is
  // eight requests, so refetching on every tab switch was a steady source of egress.
  const loadedAt = useRef(0);
  const trendingAt = useRef(0);
  useFocusEffect(
    useCallback(() => {
      if (Date.now() - loadedAt.current < HUB_STALE_MS) return;
      loadedAt.current = Date.now();
      load();
    }, [load])
  );
  useFocusEffect(
    useCallback(() => {
      if (!nearKnown || Date.now() - trendingAt.current < HUB_STALE_MS) return;
      trendingAt.current = Date.now();
      loadTrending();
    }, [loadTrending, nearKnown])
  );

  async function dismiss(rec: PlaceRec) {
    buzz.tick();
    setHub((h) => ({ ...h, inbox: h.inbox?.filter((r) => r.id !== rec.id) ?? null }));
    try {
      await dismissRec(rec.id);
    } catch {
      buzz.error();
      setHub((h) => ({ ...h, inbox: h.inbox ? [rec, ...h.inbox] : [rec] }));
    }
  }

  const searching = query.trim().length >= 2;
  const nothingYet =
    hub.loves?.length === 0 &&
    hub.trending?.length === 0 &&
    hub.fresh?.length === 0 &&
    hub.inbox?.length === 0 &&
    hub.been === 0;
  const wantCount = hub.want?.item_count ?? 0;
  const fresh = useMemo(
    () =>
      hub.fresh?.map(
        (r): ReviewCardData => ({
          id: r.id,
          userId: r.user_id,
          username: r.username,
          displayName: r.display_name,
          avatarUrl: r.avatar_url,
          score: r.score,
          body: r.body,
          photos: r.photos,
          dishes: r.dishes,
          createdAt: r.created_at,
          place: { id: r.place_id, name: r.place_name },
          mine: r.user_id === user?.id,
          foodie: r.foodie,
        })
      ) ?? NO_REVIEWS,
    [hub.fresh, user?.id]
  );

  return (
    <ScreenList
      tabbed
      data={searching ? NO_REVIEWS : fresh}
      keyExtractor={(r) => r.id}
      initialNumToRender={2}
      renderItem={({ item, index }) => <ReviewCard review={item} first={index === 0} onHidden={load} />}
      contentStyle={styles.page}
      gap={space.xl + 4}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.textMuted}
          onRefresh={async () => {
            setRefreshing(true);
            loadedAt.current = trendingAt.current = Date.now();
            await Promise.all([load(), loadTrending()]);
            setRefreshing(false);
          }}
        />
      }
      header={
        <>
          <View style={styles.topBar}>
            <Text style={styles.title}>recs</Text>
            <IconButton ios="map" md="map" label="explore the map" onPress={() => router.push('/explore')} />
          </View>

          <TextField
            autoCapitalize="none"
            autoCorrect={false}
            value={query}
            onChangeText={setQuery}
            placeholder="search spots"
            returnKeyType="search"
            clearButtonMode="while-editing"
            leading={<Icon ios="magnifyingglass" md="search" color={colors.textMuted} size={16} />}
          />

          {searching ? (
            <SpotSearch query={query} near={near} />
          ) : (
            <>
              <ExploreCard />

              {hub.been === null && hub.want === null ? (
                <Skeleton style={styles.tilesSkeleton}>
                  <Bone w="28%" h={40} r={radii.sm} />
                  <Bone w="28%" h={40} r={radii.sm} />
                  <Bone w="28%" h={40} r={radii.sm} />
                </Skeleton>
              ) : (
                <TileRow>
                  <Tile
                    first
                    ios="checkmark.seal.fill"
                    md="verified"
                    title="been"
                    meta={hub.been === null ? 'your ranking' : `${hub.been} ${hub.been === 1 ? 'spot' : 'spots'}`}
                    onPress={() => router.push({ pathname: '/list/[id]', params: { id: 'been' } })}
                  />
                  <Tile
                    ios="bookmark.fill"
                    md="bookmark"
                    title="want"
                    meta={`${wantCount} ${wantCount === 1 ? 'spot' : 'spots'}`}
                    onPress={() => router.push({ pathname: '/list/[id]', params: { id: hub.want?.id ?? 'want' } })}
                  />
                  <Tile ios="list.star" md="list" title="lists" meta="all lists" onPress={() => router.push('/lists')} />
                </TileRow>
              )}
              <ErrorLine text={error} />

              {nothingYet ? (
                <EmptyNote
                  ios="star.bubble"
                  md="reviews"
                  title="your recs start here"
                  body="search a spot you love and rate it, or post a plate at a named spot. your circle’s picks fill in as they rate too."
                />
              ) : null}

              {hub.inbox?.length ? (
                <Section label="sent to you">
                  <Card>
                    {hub.inbox.map((rec, i) => (
                      <Animated.View key={rec.id} entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)}>
                        <InboxRow rec={rec} first={i === 0} onDismiss={() => dismiss(rec)} />
                      </Animated.View>
                    ))}
                  </Card>
                </Section>
              ) : null}

              {hub.loves === null || hub.loves.length ? (
                <Section label="your circle loves">
                  <Card>
                    {hub.loves === null ? (
                      <PlaceRowsSkeleton count={3} />
                    ) : (
                      hub.loves.map((p, i) => (
                        <PlaceRow key={p.id} place={p} first={i === 0} score={p.circle_score} caption="circle" />
                      ))
                    )}
                  </Card>
                </Section>
              ) : null}

              {hub.trending === null || hub.trending.length ? (
                <Section label={near ? 'trending near you' : 'trending'}>
                  <Card>
                    {hub.trending === null ? (
                      <PlaceRowsSkeleton count={3} />
                    ) : (
                      hub.trending.map((p, i) => <PlaceRow key={p.id} place={p} first={i === 0} />)
                    )}
                  </Card>
                </Section>
              ) : null}

              {hub.featured === null || hub.featured.length ? (
                <Section label="featured lists" action="all lists" onAction={() => router.push('/lists')}>
                  <ListShelf lists={hub.featured} />
                </Section>
              ) : null}

              {hub.twins?.length ? (
                <Section label="taste twins">
                  <Card>
                    {hub.twins.map((m, i) => (
                      <PersonRow
                        key={m.user_id}
                        first={i === 0}
                        profile={{
                          id: m.user_id,
                          username: m.username,
                          display_name: m.display_name,
                          avatar_url: m.avatar_url,
                        }}
                        meta={`${matchLabel(m.match)} · ${m.overlap} spots in common`}
                        right={<Text style={styles.match}>{Math.round(m.match)}%</Text>}
                      />
                    ))}
                  </Card>
                </Section>
              ) : null}

              {hub.fresh === null ? (
                <Section label="fresh reviews">
                  <ReviewsSkeleton />
                </Section>
              ) : hub.fresh.length ? (
                <SectionTitle label="fresh reviews" />
              ) : null}
            </>
          )}
        </>
      }
    />
  );
}

function ExploreCard() {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel="explore the map"
      pressedScale={0.985}
      onPress={() => {
        buzz.tick();
        router.push('/explore');
      }}
      style={styles.explore}
    >
      <View style={styles.exploreIcon}>
        <Icon ios="map.fill" md="map" size={18} color={colors.accent} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.exploreTitle}>explore the map</Text>
        <Text style={styles.exploreBody}>every rated spot around you, scored by your circle</Text>
      </View>
      <Icon ios="chevron.right" md="chevron_right" size={14} color={colors.textFaint} />
    </PressableScale>
  );
}

function InboxRow({ rec, first, onDismiss }: { rec: PlaceRec; first: boolean; onDismiss: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const from = personName(rec.sender);
  if (!rec.place) return null;
  const place = rec.place;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${from} sent you ${place.name}`}
      pressedScale={0.985}
      onPress={() => {
        buzz.tick();
        router.push({ pathname: '/place/[id]', params: { id: place.id } });
      }}
      style={[styles.inbox, !first && styles.divider]}
    >
      <Avatar name={from} path={rec.sender?.avatar_url} size={34} />
      <View style={styles.flex}>
        <Text style={styles.inboxName} numberOfLines={1}>
          {place.name.toLowerCase()}
        </Text>
        <Text style={styles.inboxMeta} numberOfLines={2}>
          from {from}
          {rec.note ? ` · “${rec.note}”` : ''}
        </Text>
      </View>
      {!rec.seen_at ? <View style={styles.newDot} /> : null}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="dismiss"
        hitSlop={10}
        pressedScale={0.85}
        onPress={onDismiss}
        style={styles.dismiss}
      >
        <Icon ios="xmark" md="close" size={12} color={colors.textMuted} />
      </PressableScale>
    </PressableScale>
  );
}

type SearchHit = PlaceHit & { ref: string; stats?: ScoredPlace; km?: number };

/** Map search for named spots, closest first, with any scores the spot already has. */
function SpotSearch({ query, near }: { query: string; near: Point | null }) {
  const styles = useStyles();
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    const timer = setTimeout(async () => {
      try {
        const found = (await searchPlaces(query, near, controller.signal)).filter(
          (h): h is PlaceHit & { ref: string } => !!h.ref
        );
        const withKm = found.map((h) => ({ ...h, km: near ? distanceMeters(near, h) / 1000 : undefined }));
        if (controller.signal.aborted) return;
        setHits(withKm);
        const scores = await scoresByRef(withKm.map((h) => h.ref)).catch(() => null);
        if (controller.signal.aborted || !scores) return;
        setHits(
          withKm.map((h) => {
            const s = scores.get(h.ref);
            return s
              ? {
                  ...h,
                  stats: {
                    id: s.place_id,
                    name: h.name,
                    address: h.address,
                    lat: h.lat,
                    lng: h.lng,
                    cuisine: null,
                    price: null,
                    ...s,
                  },
                }
              : h;
          })
        );
      } catch (err) {
        if (controller.signal.aborted) return;
        setHits((prev) => prev ?? []);
        setError(errorText(err, 'search is unavailable right now.'));
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, near]);

  async function open(hit: SearchHit) {
    if (opening) return;
    if (hit.stats) {
      router.push({ pathname: '/place/[id]', params: { id: hit.stats.id } });
      return;
    }
    setOpening(hit.ref);
    setError(null);
    try {
      const id = await ensurePlace(hit);
      router.push({ pathname: '/place/[id]', params: { id } });
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not open that spot.'));
    } finally {
      setOpening(null);
    }
  }

  return (
    <Section label="spots">
      <ErrorLine text={error} />
      <Card>
        {hits === null ? (
          <PlaceRowsSkeleton count={4} />
        ) : hits.length ? (
          hits.map((h, i) => (
            <PlaceRow
              key={h.ref}
              first={i === 0}
              place={{ ...(h.stats ?? {}), id: h.stats?.id ?? h.ref, name: h.name, address: h.address, category: h.category, km: h.km }}
              onPress={() => open(h)}
              right={opening === h.ref ? <Text style={styles.opening}>opening…</Text> : undefined}
            />
          ))
        ) : (
          <Text style={styles.noHits}>no spots by that name nearby</Text>
        )}
      </Card>
    </Section>
  );
}

function ReviewsSkeleton() {
  const styles = useStyles();
  return (
    <Skeleton>
      {[0, 1].map((i) => (
        <View key={i} style={[styles.reviewBone, i > 0 && styles.divider]}>
          <View style={styles.reviewBoneHead}>
            <Bone w={[150, 118][i]} h={16} />
            <Bone w={42} h={28} r={14} />
          </View>
          <Bone aspect={4 / 3} r={radii.photo} />
          <View style={styles.reviewBoneAuthor}>
            <Bone w={24} h={24} r={12} />
            <Bone w={110} h={10} />
          </View>
          <Bone w="92%" h={10} />
          <Bone w="70%" h={10} />
        </View>
      ))}
    </Skeleton>
  );
}

const useStyles = makeStyles((c) => ({
  page: {
    paddingTop: space.sm,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    ...type.display,
    color: c.text,
    paddingTop: space.xs,
  },
  explore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xs,
  },
  exploreIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exploreTitle: {
    ...type.place,
    fontSize: 19,
    lineHeight: 24,
    color: c.text,
  },
  exploreBody: {
    ...type.meta,
    color: c.textMuted,
  },
  flex: {
    flex: 1,
  },
  tilesSkeleton: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: space.md,
  },
  inbox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md + 2,
  },
  divider: {
    borderTopWidth: 0.5,
    borderTopColor: c.hairline,
  },
  inboxName: {
    ...type.place,
    color: c.text,
  },
  inboxMeta: {
    ...type.meta,
    color: c.textMuted,
  },
  newDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: c.accent,
  },
  dismiss: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  match: {
    ...type.figure,
    fontSize: 20,
    color: c.accent,
  },
  opening: {
    ...type.meta,
    color: c.textMuted,
  },
  noHits: {
    ...type.meta,
    color: c.textMuted,
    paddingVertical: space.lg,
  },
  reviewBone: {
    paddingVertical: space.xl,
    gap: space.md,
  },
  reviewBoneHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reviewBoneAuthor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
}));
