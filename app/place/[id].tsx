import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { PhotoViewer, type ViewerPhoto } from '@/components/PhotoViewer';
import { PlaceMap } from '@/components/PlaceMap';
import { AddToListSheet } from '@/components/recs/AddToListSheet';
import {
  AvatarStack,
  Card,
  EmptyNote,
  ErrorLine,
  IconButton,
  PersonRow,
  ScoreBadge,
  Section,
  SectionTitle,
  StackHeader,
  shortAddress,
} from '@/components/recs/kit';
import { RateSheet } from '@/components/recs/RateSheet';
import { ReviewCard, type ReviewCardData } from '@/components/recs/ReviewCard';
import { SendRecSheet } from '@/components/recs/SendRecSheet';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen, ScreenList } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, imageFade, motion, radii, space, type } from '@/constants/theme';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { canShowMap } from '@/lib/mapsSupport';
import { shortDate } from '@/lib/meals';
import { openInMaps } from '@/lib/openMaps';
import { signPaths } from '@/lib/photos';
import {
  personName,
  placeDetail,
  placeRatings,
  ratePlace,
  setWant,
  unratePlace,
  type PlaceDetail,
  type SpotRating,
} from '@/lib/recs';
import { UUID, formatScore, placeTags, scoreTier, toScore } from '@/lib/scores';
import { supabase } from '@/lib/supabase';
import { signedSource, thumbPath } from '@/lib/imageSource';
import { vibeLabel } from '@/lib/vibes';

const PREVIEW_SPAN = 0.008;
const PLATE = 92;
const RATINGS_SHOWN = 8;

export default function PlaceScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const params = useLocalSearchParams<{ id: string; review?: string }>();
  const id = typeof params.id === 'string' && UUID.test(params.id) ? params.id : null;
  // Opened from a review elsewhere: that review leads the list and the page scrolls to it.
  const focusReview = typeof params.review === 'string' && UUID.test(params.review) ? params.review : null;
  // undefined while loading, null when the spot doesn't exist.
  const [detail, setDetail] = useState<PlaceDetail | null | undefined>(undefined);
  const [plates, setPlates] = useState<Map<string, string>>(new Map());
  const [visitExtras, setVisitExtras] = useState<Map<string, { selfieUrl: string | null; caption: string | null }>>(
    new Map()
  );
  const [viewing, setViewing] = useState<ViewerPhoto | null>(null);
  const listRef = useRef<FlatList<ReviewCardData>>(null);
  const reviewsY = useRef<number | null>(null);
  const scrolledTo = useRef<string | null>(null);
  const [ratings, setRatings] = useState<SpotRating[]>([]);
  const [allRatings, setAllRatings] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    if (!id) {
      setDetail(null);
      return;
    }
    const seq = ++loadSeq.current;
    try {
      const [next, everyone] = await Promise.all([placeDetail(id), placeRatings(id).catch(() => null)]);
      if (seq !== loadSeq.current) return;
      setDetail(next);
      if (everyone) setRatings(everyone);
      setError(null);
      if (next?.my_visits.length) {
        signPaths(next.my_visits.flatMap((v) => [v.food_path, thumbPath(v.food_path)]))
          .then((urls) => {
            if (seq === loadSeq.current) setPlates(urls);
          })
          .catch(() => {});
        loadVisitExtras(next.my_visits.map((v) => v.id))
          .then((extras) => {
            if (seq === loadSeq.current) setVisitExtras(extras);
          })
          .catch(() => {});
      }
    } catch (err) {
      if (seq !== loadSeq.current) return;
      setDetail((current) => (current === undefined ? null : current));
      setError(errorText(err, 'could not load this spot.'));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // "top" is the server's order: yours, then most helpful, then foodies, then newest.
  const [reviewSort, setReviewSort] = useState<'top' | 'new'>('top');
  const reviews = useMemo(() => {
    const all =
      reviewSort === 'new'
        ? [...(detail?.reviews ?? [])].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        : detail?.reviews ?? [];
    const lead = focusReview ? all.find((r) => r.id === focusReview) : undefined;
    return (lead ? [lead, ...all.filter((r) => r !== lead)] : all).map(
      (r): ReviewCardData => ({
        id: r.id,
        userId: r.user_id,
        username: r.profile.username,
        displayName: r.profile.display_name,
        avatarUrl: r.profile.avatar_url,
        score: r.score,
        body: r.body,
        photos: r.photos,
        dishes: r.dishes,
        vibes: r.vibes,
        createdAt: r.created_at,
        mine: r.mine,
        foodie: r.foodie,
      })
    );
  }, [detail, focusReview, reviewSort]);

  const jumpToReview = useCallback(() => {
    if (!focusReview || scrolledTo.current === focusReview || reviewsY.current === null) return;
    if (!detail?.reviews.some((r) => r.id === focusReview)) return;
    scrolledTo.current = focusReview;
    listRef.current?.scrollToOffset({ offset: Math.max(0, reviewsY.current - space.md), animated: true });
  }, [detail, focusReview]);

  useEffect(() => {
    jumpToReview();
  }, [jumpToReview]);

  function openVisit(visit: PlaceDetail['my_visits'][number]) {
    const foodUrl = plates.get(visit.food_path);
    if (!foodUrl) return;
    buzz.tick();
    const extra = visitExtras.get(visit.id);
    setViewing({
      foodUrl,
      selfieUrl: extra?.selfieUrl ?? null,
      authorName: profile?.display_name || profile?.username || 'you',
      authorAvatar: profile?.avatar_url,
      meta: shortDate(visit.eaten_on),
      caption: extra?.caption ?? null,
    });
  }

  const place = detail?.place;
  const stats = detail?.stats;
  const myScore = toScore(stats?.my_score);
  const myReview = detail?.reviews.find((r) => r.mine) ?? null;
  // Everyone's scores but yours (it has its own card), your foodies first.
  const othersRated = useMemo(() => {
    const circle = new Set(detail?.foodies.map((f) => f.id));
    return ratings
      .filter((r) => r.user.id !== user?.id)
      .map((r) => ({ ...r, foodie: circle.has(r.user.id) }))
      .sort((a, b) => Number(b.foodie) - Number(a.foodie));
  }, [ratings, detail, user]);
  const focus = useMemo(() => (place ? { lat: place.lat, lng: place.lng, span: PREVIEW_SPAN } : null), [place]);

  function patchStats(patch: Partial<PlaceDetail['stats']>) {
    setDetail((d) => (d ? { ...d, stats: { ...d.stats, ...patch } } : d));
  }

  async function saveScore(score: number) {
    if (!user || !detail || !id) return;
    const before = detail;
    buzz.success();
    setError(null);
    setDetail({
      ...detail,
      stats: { ...detail.stats, my_score: score },
      my_history: [...detail.my_history, { score, rated_at: new Date().toISOString() }],
      reviews: detail.reviews.map((r) => (r.mine ? { ...r, score } : r)),
    });
    try {
      await ratePlace(user.id, id, score);
      load();
    } catch (err) {
      setDetail(before);
      buzz.error();
      setError(errorText(err, 'could not save your score.'));
    }
  }

  function removeScore() {
    if (!user || !detail || !id) return;
    const go = async () => {
      const before = detail;
      setError(null);
      setDetail({
        ...detail,
        stats: { ...detail.stats, my_score: null },
        reviews: detail.reviews.filter((r) => !r.mine),
      });
      try {
        await unratePlace(user.id, id);
        load();
      } catch (err) {
        setDetail(before);
        buzz.error();
        setError(errorText(err, 'could not remove your score.'));
      }
    };
    if (myReview) confirmDestructive('remove your rating?', 'your review of this spot goes with it.', 'remove', go);
    else go();
  }

  async function toggleWant() {
    if (!detail || !id) return;
    const want = !detail.stats.want;
    buzz.tick();
    patchStats({ want });
    try {
      await setWant(id, want);
    } catch (err) {
      patchStats({ want: !want });
      buzz.error();
      setError(errorText(err, 'could not update want to try.'));
    }
  }

  const writeReview = useCallback(
    (score?: number | null) => {
      if (!id) return;
      buzz.tick();
      router.push({
        pathname: '/review/[placeId]',
        params: typeof score === 'number' ? { placeId: id, score: String(score) } : { placeId: id },
      });
    },
    [id]
  );
  const editReview = useCallback(() => writeReview(), [writeReview]);

  if (detail === undefined) return <PlaceSkeleton />;

  if (!detail || !place || !stats) {
    return (
      <Screen scroll contentStyle={styles.content}>
        <StackHeader title="spot not found" />
        <EmptyNote
          ios="mappin.slash"
          md="location_off"
          title="this spot isn't here anymore"
          body={error ?? 'it may have been removed.'}
          action="try again"
          onAction={() => {
            setDetail(undefined);
            load();
          }}
        />
      </Screen>
    );
  }

  const subtitle = [placeTags(place.cuisine, place.price), shortAddress(place.address)].filter(Boolean).join(' · ');
  const circleScore = toScore(stats.circle_score);
  const avgScore = toScore(stats.avg_score);
  const history = detail.my_history.slice(-6);
  const openMaps = () => {
    buzz.tick();
    openInMaps(place).catch(() => setError('could not open maps.'));
  };

  return (
    <ScreenList
      listRef={listRef}
      data={reviews}
      keyExtractor={(r) => r.id}
      initialNumToRender={4}
      renderItem={({ item, index }) => (
        <ReviewCard review={item} first={index === 0} onEdit={editReview} onHidden={load} />
      )}
      contentStyle={styles.page}
      gap={space.xl}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.textMuted}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
      header={
        <>
          <StackHeader
            title={place.name.toLowerCase()}
            subtitle={subtitle}
            right={
              <>
                <IconButton ios="paperplane" md="send" label="send to foodies" onPress={() => setSendOpen(true)} />
                <IconButton
                  ios={stats.want ? 'bookmark.fill' : 'bookmark'}
                  md="bookmark"
                  label={stats.want ? 'remove from want to try' : 'want to try'}
                  active={stats.want}
                  onPress={toggleWant}
                />
              </>
            }
          />

          <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.scores}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={myScore === null ? 'rate this spot' : `your score ${formatScore(myScore)}, change it`}
              pressedScale={0.96}
              onPress={() => {
                buzz.tick();
                setRateOpen(true);
              }}
              style={styles.scoreCol}
            >
              {myScore === null ? (
                <View style={styles.rateCircle}>
                  <Icon ios="plus" md="add" size={22} color={colors.accent} />
                </View>
              ) : (
                <ScoreBadge score={myScore} size="lg" />
              )}
              <Text style={styles.scoreLabel}>{myScore === null ? 'rate it' : 'you'}</Text>
              <Text style={styles.scoreSub}>{myScore === null ? 'tap to score' : scoreTier(myScore)}</Text>
            </PressableScale>
            <View style={styles.scoreCol}>
              <ScoreBadge score={circleScore} size="lg" />
              <Text style={styles.scoreLabel}>circle</Text>
              <Text style={styles.scoreSub}>
                {stats.circle_count
                  ? `${stats.circle_count} ${stats.circle_count === 1 ? 'foodie' : 'foodies'}`
                  : 'no foodies yet'}
              </Text>
            </View>
            <View style={styles.scoreCol}>
              <ScoreBadge score={avgScore} size="lg" />
              <Text style={styles.scoreLabel}>everyone</Text>
              <Text style={styles.scoreSub}>
                {stats.rating_count
                  ? `${stats.rating_count} ${stats.rating_count === 1 ? 'rating' : 'ratings'}`
                  : 'not rated yet'}
              </Text>
            </View>
          </Animated.View>

          {detail.visit_count > 0 || detail.plate_count > 0 || stats.late_night ? (
            <View style={styles.statLine}>
              {detail.visit_count > 0 ? (
                <Text style={styles.statText}>
                  you&apos;ve been <Text style={styles.statNum}>{detail.visit_count}</Text>{' '}
                  {detail.visit_count === 1 ? 'time' : 'times'}
                </Text>
              ) : null}
              {detail.plate_count > 0 ? (
                <Text style={styles.statText}>
                  <Text style={styles.statNum}>{detail.plate_count}</Text> {detail.plate_count === 1 ? 'plate' : 'plates'}{' '}
                  posted here
                </Text>
              ) : null}
              {stats.late_night ? (
                <View style={styles.lateTag}>
                  <Text style={styles.lateText}>🌙 late night grubby</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {place.vibes?.length ? (
            <View style={styles.statLine} accessibilityLabel={`good for: ${place.vibes.map(vibeLabel).filter(Boolean).join(', ')}`}>
              {place.vibes.map((v) => {
                const label = vibeLabel(v);
                return label ? (
                  <View key={v} style={styles.lateTag}>
                    <Text style={styles.lateText}>{label}</Text>
                  </View>
                ) : null;
              })}
            </View>
          ) : null}

          <View style={styles.actions}>
            <Button
              label={myReview ? 'edit review' : 'write a review'}
              icon={<Icon ios="square.and.pencil" md="edit" size={16} color={colors.onAccent} />}
              onPress={() => writeReview(myScore)}
              style={styles.flex}
            />
            <Button
              label="save"
              variant="secondary"
              icon={<Icon ios="text.badge.plus" md="playlist_add" size={16} color={colors.text} />}
              onPress={() => {
                buzz.tick();
                setListOpen(true);
              }}
              style={styles.flex}
            />
          </View>
          <View style={styles.together}>
            <Button
              label="start a poll"
              variant="plain"
              size="sm"
              icon={<Text>🗳️</Text>}
              onPress={() => router.push({ pathname: '/poll/new', params: { place: id } })}
            />
            <Button
              label="make a plan"
              variant="plain"
              size="sm"
              icon={<Text>📅</Text>}
              onPress={() => router.push({ pathname: '/plan/new', params: { place: id } })}
            />
          </View>
          <ErrorLine text={error} />

          {focus && canShowMap ? (
            <View style={styles.map}>
              <PlaceMap focus={focus} pin={{ lat: place.lat, lng: place.lng }} preview style={StyleSheet.absoluteFill} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`open ${place.name} in maps`}
                onPress={openMaps}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.mapTag} pointerEvents="none">
                <Icon ios="arrow.up.right" md="north_east" size={12} color={colors.text} />
                <Text style={styles.mapTagText}>open in maps</Text>
              </View>
            </View>
          ) : (
            <Button
              label="open in maps"
              variant="secondary"
              icon={<Icon ios="map" md="map" size={16} color={colors.text} />}
              onPress={openMaps}
            />
          )}

          {detail.dishes.length ? (
            <Section label="what to order">
              <View style={styles.dishes}>
                {detail.dishes.map((dish, i) => (
                  <View key={dish.name} style={[styles.dish, i === 0 && styles.dishTop]}>
                    <Text style={[styles.dishText, i === 0 && styles.dishTextTop]}>{dish.name}</Text>
                    {dish.count > 1 ? (
                      <Text style={[styles.dishCount, i === 0 && styles.dishTextTop]}>×{dish.count}</Text>
                    ) : null}
                  </View>
                ))}
              </View>
            </Section>
          ) : null}

          {detail.want_foodies.length ? (
            <Section label="your circle">
              <Card>
                <View style={styles.wantRow}>
                  <AvatarStack people={detail.want_foodies} />
                  <Text style={styles.wantText} numberOfLines={2}>
                    {wantLine(detail.want_foodies)}
                  </Text>
                </View>
              </Card>
            </Section>
          ) : null}

          {othersRated.length ? (
            <Section
              label={`ratings · ${othersRated.length}`}
              action={othersRated.length > RATINGS_SHOWN ? (allRatings ? 'show less' : 'see all') : undefined}
              onAction={() => setAllRatings((v) => !v)}
            >
              <Card>
                {(allRatings ? othersRated : othersRated.slice(0, RATINGS_SHOWN)).map((r, i) => (
                  <PersonRow
                    key={r.user.id}
                    profile={r.user}
                    first={i === 0}
                    meta={r.foodie ? `foodie · ${scoreTier(r.score)}` : scoreTier(r.score)}
                    right={<ScoreBadge score={r.score} size="sm" />}
                  />
                ))}
              </Card>
            </Section>
          ) : null}

          {detail.my_visits.length || history.length > 1 ? (
            <Section label="your visits">
              {history.length > 1 ? (
                <View style={styles.history} accessibilityLabel="your score over time">
                  {history.map((h, i) => (
                    <View key={`${h.rated_at}-${i}`} style={styles.historyItem}>
                      {i > 0 ? <Icon ios="arrow.right" md="arrow_forward" size={11} color={colors.textFaint} /> : null}
                      <View style={styles.historyPill}>
                        <Text style={styles.historyScore}>{formatScore(h.score)}</Text>
                        <Text style={styles.historyDate}>{shortDate(h.rated_at)}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
              {detail.my_visits.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.plates}>
                  {detail.my_visits.map((v) => {
                    const uri = plates.get(v.food_path);
                    const small = plates.get(thumbPath(v.food_path)) ?? uri;
                    return (
                      <PressableScale
                        key={v.id}
                        accessibilityRole="imagebutton"
                        accessibilityLabel={`open your plate from ${shortDate(v.eaten_on)}`}
                        disabled={!uri}
                        pressedScale={0.96}
                        onPress={() => openVisit(v)}
                        style={styles.plateWrap}
                      >
                        <Image
                          source={small ? signedSource(small) : undefined}
                          style={styles.plate}
                          contentFit="cover"
                          transition={imageFade(160)}
                          recyclingKey={v.id}
                        />
                        <Text style={styles.plateDate}>{shortDate(v.eaten_on)}</Text>
                      </PressableScale>
                    );
                  })}
                </ScrollView>
              ) : null}
            </Section>
          ) : null}

          <View
            style={styles.reviewsHead}
            onLayout={(e) => {
              reviewsY.current = e.nativeEvent.layout.y;
              jumpToReview();
            }}
          >
            <SectionTitle
              label={`reviews${reviews.length ? ` · ${reviews.length}` : ''}`}
              action={myReview ? undefined : 'write one'}
              onAction={() => writeReview(myScore)}
            />
            {reviews.length > 1 ? (
              <View style={styles.sortRow}>
                {(['top', 'new'] as const).map((s) => (
                  <PressableScale
                    key={s}
                    accessibilityRole="button"
                    accessibilityState={{ selected: reviewSort === s }}
                    accessibilityLabel={s === 'top' ? 'most helpful first' : 'newest first'}
                    hitSlop={8}
                    onPress={() => {
                      buzz.tick();
                      setReviewSort(s);
                    }}
                  >
                    <Text style={[styles.sortText, reviewSort === s && styles.sortOn]}>
                      {s === 'top' ? 'most helpful' : 'newest'}
                    </Text>
                  </PressableScale>
                ))}
              </View>
            ) : null}
            {!reviews.length ? (
              <EmptyNote
                ios="text.bubble"
                md="rate_review"
                title="no reviews yet"
                body="be the first. a review needs a score and at least two photos."
              />
            ) : null}
          </View>
        </>
      }
    >
      <RateSheet
        open={rateOpen}
        name={place.name}
        current={myScore}
        hasReview={!!myReview}
        onClose={() => setRateOpen(false)}
        onSave={saveScore}
        onRemove={removeScore}
        onReview={(score) => writeReview(score)}
      />
      {id ? (
        <>
          <AddToListSheet
            open={listOpen}
            placeId={id}
            name={place.name}
            onClose={() => setListOpen(false)}
            onWantChange={(want) => patchStats({ want })}
          />
          <SendRecSheet open={sendOpen} placeId={id} name={place.name} onClose={() => setSendOpen(false)} />
        </>
      ) : null}
      <PhotoViewer photo={viewing} onClose={() => setViewing(null)} />
    </ScreenList>
  );
}

/** Selfies and captions for your own plates here (always readable to you), for the full-screen viewer. */
async function loadVisitExtras(ids: string[]) {
  const { data, error } = await supabase.from('posts').select('id, selfie_path, caption').in('id', ids);
  if (error) throw error;
  const selfies = await signPaths(data.map((row) => row.selfie_path)).catch(() => new Map<string, string>());
  return new Map(
    data.map((row) => [
      row.id as string,
      {
        selfieUrl: row.selfie_path ? (selfies.get(row.selfie_path) ?? null) : null,
        caption: (row.caption as string | null) || null,
      },
    ])
  );
}

function wantLine(people: { display_name: string | null; username: string }[]) {
  const names = people.slice(0, 2).map((p) => personName(p));
  const rest = people.length - names.length;
  const who = rest > 0 ? `${names.join(', ')} +${rest}` : names.join(' and ');
  return `${who} ${people.length === 1 ? 'wants' : 'want'} to try this`;
}

function PlaceSkeleton() {
  const styles = useStyles();
  return (
    <Screen contentStyle={styles.content}>
      <StackHeader />
      <Skeleton style={styles.skeleton}>
        <Bone w={220} h={28} />
        <Bone w={160} h={12} />
        <View style={styles.scores}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.scoreCol}>
              <Bone w={82} h={56} r={28} />
              <Bone w={44} h={10} />
            </View>
          ))}
        </View>
        <View style={styles.actions}>
          <Bone w="48%" h={50} r={radii.md} />
          <Bone w="48%" h={50} r={radii.md} />
        </View>
        <Bone w="100%" h={150} r={radii.md} />
        <Bone w={90} h={11} />
        <Bone w="100%" h={120} r={radii.md} />
      </Skeleton>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  page: {
    paddingTop: space.sm,
  },
  reviewsHead: {
    gap: space.xs,
  },
  content: {
    paddingTop: space.sm,
    gap: space.xl,
  },
  skeleton: {
    gap: space.lg,
  },
  scores: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-start',
  },
  scoreCol: {
    alignItems: 'center',
    gap: 4,
    minWidth: 84,
  },
  // Same footprint as a large `ScoreBadge`.
  rateCircle: {
    minWidth: 82,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreLabel: {
    ...type.label,
    color: c.text,
    marginTop: 2,
  },
  scoreSub: {
    ...type.meta,
    fontSize: 11.5,
    color: c.textFaint,
  },
  together: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.md,
    marginTop: -space.sm,
  },
  sortRow: {
    flexDirection: 'row',
    gap: space.md,
    paddingBottom: space.sm,
  },
  sortText: {
    ...type.label,
    color: c.textFaint,
  },
  sortOn: {
    color: c.accent,
  },
  statLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: space.md,
    rowGap: space.xs,
    marginTop: -space.sm,
  },
  statText: {
    ...type.meta,
    color: c.textMuted,
  },
  statNum: {
    fontFamily: fonts.bold,
    color: c.text,
  },
  lateTag: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: c.fill,
  },
  lateText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.textMuted,
  },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'space-between',
  },
  flex: {
    flex: 1,
  },
  map: {
    height: 150,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: c.fill,
  },
  mapTag: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: c.surface,
  },
  mapTagText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.text,
  },
  dishes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  dish: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: c.fill,
  },
  dishTop: {
    backgroundColor: c.accent,
  },
  dishText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.text,
  },
  dishCount: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.textMuted,
  },
  dishTextTop: {
    color: c.onAccent,
  },
  wantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  wantText: {
    ...type.meta,
    color: c.textMuted,
    flex: 1,
  },
  history: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  historyPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.sm,
    backgroundColor: c.fill,
    alignItems: 'center',
  },
  historyScore: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: c.text,
    fontVariant: ['tabular-nums'],
  },
  historyDate: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: c.textFaint,
  },
  plates: {
    gap: space.sm,
  },
  plateWrap: {
    gap: 4,
    alignItems: 'center',
  },
  plate: {
    width: PLATE,
    height: PLATE,
    borderRadius: radii.md,
    backgroundColor: c.skeleton,
  },
  plateDate: {
    ...type.meta,
    fontSize: 11,
    color: c.textFaint,
  },
}));
