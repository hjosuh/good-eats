import { useCallback, useRef, useState } from 'react';
import { RefreshControl } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { EmptyNote, ErrorLine, IconButton, StackHeader } from '@/components/recs/kit';
import { ReviewCard, type ReviewCardData } from '@/components/recs/ReviewCard';
import { ReviewSortRow, useReviewList } from '@/components/recs/ReviewList';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen, ScreenList } from '@/components/ui/Screen';
import { Bone, Skeleton } from '@/components/ui/Skeleton';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { radii, space } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { openGoogleReviews } from '@/lib/openMaps';
import { placeDetail, type PlaceDetail } from '@/lib/recs';
import { UUID, formatScore, toScore } from '@/lib/scores';

/** Just a spot's reviews: what people on good eats wrote, then a way to the ones on Google Maps. */
export default function PlaceReviewsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ placeId: string }>();
  const id = typeof params.placeId === 'string' && UUID.test(params.placeId) ? params.placeId : null;
  // undefined while loading, null when the spot doesn't exist or couldn't load.
  const [detail, setDetail] = useState<PlaceDetail | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);
  const { cards, sort, setSort } = useReviewList(detail?.reviews);

  const load = useCallback(async () => {
    if (!id) {
      setDetail(null);
      return;
    }
    const n = ++seq.current;
    try {
      const next = await placeDetail(id);
      if (n !== seq.current) return;
      setDetail(next);
      setError(null);
    } catch (err) {
      if (n !== seq.current) return;
      setDetail((current) => current ?? null);
      setError(errorText(err, 'could not load these reviews.'));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const myScore = toScore(detail?.stats.my_score);
  const write = useCallback(() => {
    if (!id) return;
    buzz.tick();
    router.push({
      pathname: '/review/[placeId]',
      params: myScore === null ? { placeId: id } : { placeId: id, score: String(myScore) },
    });
  }, [id, myScore]);

  if (detail === undefined) {
    return (
      <Screen contentStyle={styles.content}>
        <StackHeader />
        <Skeleton style={styles.skeleton}>
          <Bone w={220} h={28} />
          <Bone w={120} h={12} />
          <Bone w="100%" h={220} r={radii.md} />
          <Bone w="100%" h={220} r={radii.md} />
        </Skeleton>
      </Screen>
    );
  }

  if (!detail) {
    return (
      <Screen scroll contentStyle={styles.content}>
        <StackHeader title="reviews" />
        <EmptyNote
          ios="mappin.slash"
          md="location_off"
          title={error ? 'could not load reviews' : "this spot isn't here anymore"}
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

  const { place, stats } = detail;
  const average = toScore(stats.avg_score);
  const count = cards.length;
  const subtitle = [
    count ? `${count} ${count === 1 ? 'review' : 'reviews'}` : 'no reviews yet',
    average === null ? null : `${formatScore(average)} average`,
  ]
    .filter(Boolean)
    .join(' · ');
  const reviewed = detail.reviews.some((r) => r.mine);

  return (
    <ScreenList<ReviewCardData>
      data={cards}
      keyExtractor={(r) => r.id}
      initialNumToRender={4}
      renderItem={({ item, index }) => (
        <ReviewCard review={item} first={index === 0} onEdit={write} onHidden={load} />
      )}
      contentStyle={styles.page}
      gap={space.md}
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
              <IconButton
                ios="fork.knife"
                md="restaurant"
                label="open this spot's page"
                onPress={() => router.push({ pathname: '/place/[id]', params: { id: place.id } })}
              />
            }
          />
          <ErrorLine text={error} />
          {count > 1 ? <ReviewSortRow sort={sort} onChange={setSort} /> : null}
          {count ? null : (
            <EmptyNote
              ios="text.bubble"
              md="rate_review"
              title="no reviews on good eats yet"
              body="be the first, or see what people say on google."
            />
          )}
        </>
      }
      footer={
        <>
          {reviewed ? null : (
            <Button
              label="write a review"
              icon={<Icon ios="square.and.pencil" md="edit" size={16} color={colors.onAccent} />}
              onPress={write}
            />
          )}
          <Button
            label="see google reviews"
            variant="secondary"
            icon={<Icon ios="arrow.up.right" md="north_east" size={14} color={colors.text} />}
            onPress={() => {
              buzz.tick();
              openGoogleReviews(place).catch(() => setError('could not open google maps.'));
            }}
          />
        </>
      }
    />
  );
}

const useStyles = makeStyles(() => ({
  page: {
    paddingTop: space.sm,
  },
  content: {
    paddingTop: space.sm,
    gap: space.xl,
  },
  skeleton: {
    gap: space.lg,
  },
}));
