import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import {
  Card,
  EmptyNote,
  ErrorLine,
  ListShelf,
  PlaceRow,
  PlaceRowsSkeleton,
  Section,
  SectionTitle,
  StackHeader,
  Stat,
  StatRow,
  StatRowSkeleton,
} from '@/components/recs/kit';
import { ReviewCard, type ReviewCardData } from '@/components/recs/ReviewCard';
import { useSafetySheet } from '@/components/SafetySheet';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Button } from '@/components/ui/Button';
import { Screen, ScreenList } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { motion, space, type } from '@/constants/theme';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import {
  acceptFoodie,
  browseLists,
  declineFoodie,
  foodieLink,
  loadProfile,
  personName,
  ratedPlaces,
  removeFoodie,
  requestFoodie,
  helpfulLine,
  reviewerStats,
  reviewsBy,
  tasteMatches,
  type AuthoredReview,
  type ReviewerStats,
  type FoodieLink,
  type MiniProfile,
  type PlaceList,
  type Rated,
  type TasteMatch,
} from '@/lib/recs';
import { isBlocked, unblockFoodie } from '@/lib/safety';
import { matchLabel } from '@/lib/scores';

const TOP = 5;
const REVIEWS_SHOWN = 3;

export default function FoodieScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  if (user && id === user.id) return <Redirect href="/(tabs)/profile" />;
  return <Foodie id={String(id)} />;
}

type State = {
  profile: MiniProfile | null;
  link: FoodieLink;
  match: TasteMatch | null;
  rated: Rated[] | null;
  lists: PlaceList[] | null;
  reviews: AuthoredReview[] | null;
  reviewTotal: number;
  helpful: ReviewerStats | null;
  blocked: boolean;
};

function Foodie({ id }: { id: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [state, setState] = useState<State | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [allReviews, setAllReviews] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [profile, link, blocked] = await Promise.all([
        loadProfile(id),
        foodieLink(user.id, id),
        isBlocked(user.id, id),
      ]);
      if (!profile) {
        setMissing(true);
        return;
      }
      const close = link.state === 'foodies';
      const [matches, rated, lists, reviews, helpful] = await Promise.all([
        close ? tasteMatches().catch(() => [] as TasteMatch[]) : Promise.resolve([] as TasteMatch[]),
        ratedPlaces(id).catch(() => [] as Rated[]),
        browseLists('user', { owner: id }).catch(() => [] as PlaceList[]),
        reviewsBy(id).catch(() => ({ reviews: [] as AuthoredReview[], total: 0 })),
        reviewerStats(id).catch(() => null),
      ]);
      setMissing(false);
      setState({
        profile,
        link,
        match: matches.find((m) => m.user_id === id) ?? null,
        rated,
        lists,
        reviews: reviews.reviews,
        reviewTotal: reviews.total,
        helpful,
        blocked,
      });
    } catch (err) {
      setError(errorText(err, 'could not load this foodie.'));
    }
  }, [id, user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const safety = useSafetySheet(() => load());

  async function unblock() {
    if (!user || busy) return;
    setBusy(true);
    setError(null);
    try {
      await unblockFoodie(user.id, id);
      buzz.success();
      await load();
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not unblock them.'));
    } finally {
      setBusy(false);
    }
  }

  async function connect() {
    if (!user || !state || busy) return;
    const { link } = state;
    setBusy(true);
    setError(null);
    try {
      if (link.state === 'none') {
        const rowId = await requestFoodie(user.id, id);
        setState((s) => (s ? { ...s, link: { state: 'sent', id: rowId } } : s));
        buzz.success();
      } else if (link.state === 'incoming') {
        await acceptFoodie(link.id);
        buzz.success();
        await load();
      }
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not send that.'));
    } finally {
      setBusy(false);
    }
  }

  /** Turns down their request, or takes back yours. */
  async function decline() {
    if (!state || (state.link.state !== 'incoming' && state.link.state !== 'sent') || busy) return;
    const { link } = state;
    setBusy(true);
    setError(null);
    try {
      await declineFoodie(link.id);
      setState((s) => (s ? { ...s, link: { state: 'none' } } : s));
      buzz.tick();
    } catch (err) {
      buzz.error();
      setError(errorText(err, link.state === 'sent' ? 'could not cancel that.' : 'could not decline that.'));
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (!state || state.link.state !== 'foodies' || busy) return;
    const { link } = state;
    buzz.tick();
    confirmDestructive(
      `remove ${name}?`,
      "you'll stop seeing each other's plates. they won't be told.",
      'remove',
      async () => {
        setBusy(true);
        setError(null);
        try {
          await removeFoodie(link.id);
          buzz.success();
          await load();
        } catch (err) {
          buzz.error();
          setError(errorText(err, 'could not remove them.'));
        } finally {
          setBusy(false);
        }
      }
    );
  }

  const reviews = useMemo(() => {
    if (!state || state.blocked) return [];
    const scores = new Map((state.rated ?? []).map((r) => [r.place_id, r.score]));
    return (state.reviews ?? []).flatMap((r): ReviewCardData[] => {
      const score = scores.get(r.place_id);
      if (!r.place || score === undefined) return [];
      return [
        {
          id: r.id,
          userId: id,
          username: state.profile?.username ?? '',
          displayName: state.profile?.display_name ?? null,
          avatarUrl: state.profile?.avatar_url ?? null,
          score,
          body: r.body ?? '',
          photos: r.photos,
          dishes: r.dishes,
          createdAt: r.created_at,
          place: r.place,
        },
      ];
    });
  }, [state, id]);

  if (missing) {
    return (
      <Screen scroll contentStyle={styles.content}>
        <StackHeader />
        <EmptyNote ios="person.crop.circle.badge.questionmark" md="person_off" title="foodie not found" />
      </Screen>
    );
  }

  const profile = state?.profile;
  const name = personName(profile);
  const close = state?.link.state === 'foodies';
  const rated = state?.rated ?? null;
  const blocked = !!state?.blocked;
  const shownReviews = allReviews ? reviews : reviews.slice(0, REVIEWS_SHOWN);
  // only the newest 30 are fetched, so count from the server total
  const reviewCount = reviews.length ? Math.max(state?.reviewTotal ?? 0, reviews.length) : 0;

  return (
    <ScreenList
      data={shownReviews}
      keyExtractor={(r) => r.id}
      initialNumToRender={REVIEWS_SHOWN}
      renderItem={({ item, index }) => (
        <ReviewCard review={item} first={index === 0} linkAuthor={false} onHidden={load} />
      )}
      contentStyle={styles.page}
      gap={space.xl}
      header={
        <>
          <StackHeader
            right={
              state && !blocked ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={`report or block ${name}`}
                  hitSlop={10}
                  pressedScale={0.9}
                  onPress={() => safety.open({ type: 'profile', id, userId: id, name })}
                >
                  <Icon ios="ellipsis" md="more_horiz" size={20} color={colors.text} />
                </PressableScale>
              ) : null
            }
          />
          {!state ? (
            <HeroSkeleton />
          ) : (
            <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.hero}>
              <Avatar name={name} path={profile?.avatar_url} size={84} />
              <View style={styles.heroText}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.handle} numberOfLines={1}>
                  @{profile?.username}
                </Text>
              </View>
              <StatRow>
                <Stat value={rated?.length ?? 0} label={rated?.length === 1 ? 'spot' : 'spots'} />
                {reviewCount ? <Stat value={reviewCount} label={reviewCount === 1 ? 'review' : 'reviews'} /> : null}
                {state.lists?.length ? (
                  <Stat value={state.lists.length} label={state.lists.length === 1 ? 'list' : 'lists'} />
                ) : null}
              </StatRow>
            </Animated.View>
          )}

          {state && blocked ? (
            <View style={styles.blockedBox}>
              <Text style={styles.blockedText}>
                you blocked {name}. you won't see each other's plates, comments, reactions or reviews.
              </Text>
              <Button label="unblock" variant="secondary" loading={busy} onPress={unblock} />
            </View>
          ) : state && !close ? (
            state.link.state === 'incoming' ? (
              <View style={styles.actions}>
                <Button label="decline" variant="secondary" disabled={busy} onPress={decline} style={styles.action} />
                <Button label="accept foodie" loading={busy} onPress={connect} style={styles.action} />
              </View>
            ) : state.link.state === 'sent' ? (
              <Button label="cancel request" variant="secondary" loading={busy} onPress={decline} />
            ) : (
              <Button label="add foodie" loading={busy} onPress={connect} />
            )
          ) : state && close ? (
            <Button
              label="foodies"
              variant="secondary"
              icon={<Icon ios="checkmark" md="check" size={15} color={colors.text} />}
              accessibilityLabel={`foodies with ${name}`}
              accessibilityHint="removes this foodie"
              loading={busy}
              onPress={remove}
            />
          ) : null}
          <ErrorLine text={error} />

          {close && state ? <MatchCard match={state.match} name={name} /> : null}

          {!state ? (
            <Card>
              <PlaceRowsSkeleton count={3} />
            </Card>
          ) : (
            <Section
              label="top spots"
              action={rated && rated.length > TOP ? 'see all' : undefined}
              onAction={() =>
                router.push({
                  pathname: '/list/[id]',
                  params: { id: 'been', user: id },
                })
              }
            >
              {rated?.length ? (
                <Card>
                  {rated.slice(0, TOP).map((r, i) => (
                    <PlaceRow key={r.place_id} place={r.place} rank={i + 1} first={i === 0} score={r.score} />
                  ))}
                </Card>
              ) : (
                <EmptyNote ios="star" md="star" title={`${name} hasn't rated a spot yet`} />
              )}
            </Section>
          )}

          {reviews.length ? (
            <View>
              <SectionTitle
                label={`reviews · ${reviewCount}`}
                action={reviews.length > REVIEWS_SHOWN ? (allReviews ? 'show less' : 'see all') : undefined}
                onAction={() => setAllReviews((v) => !v)}
              />
              {helpfulLine(state?.helpful ?? null) ? (
                <Text style={styles.helpful}>{helpfulLine(state?.helpful ?? null)}</Text>
              ) : null}
            </View>
          ) : null}
        </>
      }
      footer={
        state?.lists?.length ? (
          <Section label="lists" style={styles.lists}>
            <ListShelf lists={state.lists} />
          </Section>
        ) : null
      }
    >
      {safety.sheet}
    </ScreenList>
  );
}

function MatchCard({ match, name }: { match: TasteMatch | null; name: string }) {
  const styles = useStyles();
  if (!match) {
    return (
      <View style={styles.match}>
        <Text style={styles.matchTitle}>taste match</Text>
        <Text style={styles.matchBody}>rate 3 of the same spots as {name} to see how your tastes line up.</Text>
      </View>
    );
  }
  return (
    <View style={styles.match}>
      <View style={styles.matchRow}>
        <Text style={styles.matchPct}>{Math.round(match.match)}%</Text>
        <View style={styles.flex}>
          <Text style={styles.matchTitle}>{matchLabel(match.match)}</Text>
          <Text style={styles.matchBody}>
            from {match.overlap} {match.overlap === 1 ? 'spot' : 'spots'} you've both rated
          </Text>
        </View>
      </View>
    </View>
  );
}

function HeroSkeleton() {
  const styles = useStyles();
  return (
    <View style={styles.hero}>
      <Skeleton style={styles.hero}>
        <Bone w={84} h={84} r={42} />
        <View style={styles.heroText}>
          <Bone w={140} h={22} />
          <Bone w={90} h={11} />
        </View>
      </Skeleton>
      <StatRowSkeleton />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  helpful: {
    ...type.meta,
    color: c.textMuted,
    paddingBottom: space.sm,
  },
  page: {
    paddingTop: space.sm,
  },
  lists: {
    marginTop: space.xl,
  },
  content: {
    paddingTop: space.sm,
    gap: space.xl,
  },
  hero: {
    alignItems: 'center',
    gap: space.lg,
  },
  heroText: {
    alignItems: 'center',
    gap: 2,
  },
  name: {
    ...type.title,
    fontSize: 28,
    lineHeight: 33,
    color: c.text,
  },
  handle: {
    ...type.meta,
    color: c.textMuted,
  },
  match: {
    paddingVertical: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    gap: 2,
  },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
  },
  matchPct: {
    ...type.display,
    color: c.accent,
    fontVariant: ['tabular-nums'],
  },
  matchTitle: {
    ...type.name,
    color: c.text,
  },
  matchBody: {
    ...type.meta,
    color: c.textMuted,
  },
  blockedBox: {
    gap: space.md,
  },
  blockedText: {
    ...type.meta,
    color: c.textMuted,
    textAlign: 'center',
  },
  flex: {
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
  },
  action: {
    flex: 1,
  },
}));
