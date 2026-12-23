import { memo, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { ScoreBadge } from '@/components/recs/kit';
import { ReviewVotes } from '@/components/recs/ReviewVotes';
import { useSafetySheet } from '@/components/SafetySheet';
import { useContentWidth } from '@/components/ui/Screen';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, gutter, imageFade, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { timeAgo } from '@/lib/meals';
import { personName, reviewPhotoUrl } from '@/lib/recs';
import { vibeLabel } from '@/lib/vibes';

export type ReviewCardData = {
  id: string;
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  score: number;
  body: string;
  photos: string[];
  dishes: string[];
  vibes?: string[];
  createdAt: string;
  /** Shown as a link above the review when it's listed away from its spot. */
  place?: { id: string; name: string } | null;
  mine?: boolean;
  foodie?: boolean;
};

const PHOTO_GAP = 3;

type ReviewCardProps = {
  review: ReviewCardData;
  first?: boolean;
  onEdit?: () => void;
  /** Shows a report / block menu on others' reviews; called once one is sent. */
  onHidden?: () => void;
  /** Off on the author's own profile, where their name would just open the same page again. */
  linkAuthor?: boolean;
};

/** Skips redrawing when nothing in the review changed. Reloads build new objects, so the contents are compared. */
export const ReviewCard = memo(
  ReviewCardView,
  (a, b) =>
    a.first === b.first &&
    a.onEdit === b.onEdit &&
    a.onHidden === b.onHidden &&
    a.linkAuthor === b.linkAuthor &&
    (a.review === b.review || JSON.stringify(a.review) === JSON.stringify(b.review))
);

function ReviewCardView({
  review,
  first,
  onEdit,
  onHidden,
  linkAuthor = true,
}: ReviewCardProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const column = useContentWidth() - gutter * 2;
  const [viewing, setViewing] = useState<number | null>(null);
  const name = personName({ display_name: review.displayName, username: review.username });
  const linked = !review.mine && linkAuthor;
  const safety = useSafetySheet(() => onHidden?.());
  const place = review.place;
  const count = review.photos.length;
  // Three or more photos: a big lead photo beside two stacked ones, all inside the column.
  const lead = Math.round(((column - PHOTO_GAP) * 2) / 3);
  const side = { width: column - lead - PHOTO_GAP, height: (lead - PHOTO_GAP) / 2 };

  const photo = (path: string, i: number, size: { width: number; height: number }, more = 0) => (
    <PressableScale
      key={path}
      accessibilityRole="imagebutton"
      accessibilityLabel={more ? `photo ${i + 1} of ${count}, ${more} more` : `photo ${i + 1} of ${count}`}
      pressedScale={0.98}
      onPress={() => {
        buzz.tick();
        setViewing(i);
      }}
    >
      <Image
        source={{ uri: reviewPhotoUrl(path) }}
        style={[styles.photo, size]}
        contentFit="cover"
        transition={imageFade(160)}
        recyclingKey={path}
      />
      {more ? (
        <View style={[styles.more, size]}>
          <Text style={styles.moreText}>+{more}</Text>
        </View>
      ) : null}
    </PressableScale>
  );

  // Away from its spot (recs, profiles), tapping the review opens it on the spot's page.
  const openReview = place
    ? () => {
        buzz.tick();
        router.push({ pathname: '/place/[id]', params: { id: place.id, review: review.id } });
      }
    : null;

  const author = (
    <PressableScale
      accessibilityRole={linked ? 'link' : undefined}
      accessibilityLabel={linked ? `open ${name}'s profile` : name}
      pressedScale={linked ? 0.97 : 1}
      disabled={!linked}
      onPress={() => {
        if (!linked) return;
        buzz.tick();
        router.push({ pathname: '/foodie/[id]', params: { id: review.userId } });
      }}
      style={styles.who}
    >
      <Avatar name={name} path={review.avatarUrl} size={place ? 24 : 30} />
      <Text style={styles.name} numberOfLines={1}>
        {review.mine ? 'you' : name}
        {review.foodie && !review.mine ? <Text style={styles.foodie}> · foodie</Text> : null}
        <Text style={styles.when}>{`  ·  ${timeAgo(review.createdAt)}`}</Text>
      </Text>
    </PressableScale>
  );

  const actions = (
    <>
      {review.mine && onEdit ? (
        <PressableScale accessibilityRole="button" accessibilityLabel="edit your review" hitSlop={8} onPress={onEdit}>
          <Text style={styles.edit}>edit</Text>
        </PressableScale>
      ) : null}
      {!place ? <ScoreBadge score={review.score} size="sm" /> : null}
      {!review.mine && onHidden ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`report or block ${name}`}
          hitSlop={10}
          pressedScale={0.9}
          onPress={() => safety.open({ type: 'review', id: review.id, userId: review.userId, name })}
        >
          <Icon ios="ellipsis" md="more_horiz" size={16} color={colors.textMuted} />
        </PressableScale>
      ) : null}
    </>
  );

  return (
    <View style={[styles.card, !first && styles.divider]}>
      {place ? (
        <View style={styles.placeHead}>
          <PressableScale
            accessibilityRole="link"
            accessibilityLabel={`open ${place.name}`}
            hitSlop={6}
            pressedScale={0.98}
            onPress={() => {
              buzz.tick();
              router.push({ pathname: '/place/[id]', params: { id: place.id } });
            }}
            style={styles.placeLink}
          >
            <Text style={styles.placeName} numberOfLines={2}>
              {place.name.toLowerCase()}
            </Text>
          </PressableScale>
          <ScoreBadge score={review.score} size="sm" />
        </View>
      ) : (
        <View style={styles.head}>
          {author}
          {actions}
        </View>
      )}

      {count === 1 ? (
        photo(review.photos[0], 0, { width: column, height: Math.round((column * 3) / 4) })
      ) : count === 2 ? (
        <View style={styles.pair}>
          {review.photos.map((path, i) => {
            const width = (column - PHOTO_GAP) / 2;
            return photo(path, i, { width, height: Math.round(width * 1.25) });
          })}
        </View>
      ) : count > 2 ? (
        <View style={styles.pair}>
          {photo(review.photos[0], 0, { width: lead, height: lead })}
          <View style={styles.stack}>
            {photo(review.photos[1], 1, side)}
            {photo(review.photos[2], 2, side, count - 3)}
          </View>
        </View>
      ) : null}

      {place ? (
        <View style={styles.head}>
          {author}
          {actions}
        </View>
      ) : null}

      {review.vibes?.length ? (
        <Text style={styles.vibes} numberOfLines={2}>
          {review.vibes.map(vibeLabel).filter(Boolean).join('   ')}
        </Text>
      ) : null}

      {review.body || review.dishes.length ? (
        <PressableScale
          accessibilityRole={openReview ? 'link' : undefined}
          accessibilityLabel={openReview && place ? `open this review at ${place.name}` : undefined}
          disabled={!openReview}
          pressedScale={openReview ? 0.99 : 1}
          onPress={() => openReview?.()}
          style={styles.text}
        >
          {review.body ? <Text style={styles.body}>{review.body}</Text> : null}
          {review.dishes.length ? (
            <View style={styles.dishes}>
              {review.dishes.map((dish) => (
                <View key={dish} style={styles.dish}>
                  <Text style={styles.dishText}>{dish}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </PressableScale>
      ) : null}

      <ReviewVotes reviewId={review.id} mine={review.mine} />

      <PhotoPager photos={review.photos} index={viewing} onClose={() => setViewing(null)} />
      {safety.sheet}
    </View>
  );
}

/** Full-screen, swipeable review photos. */
export function PhotoPager({
  photos,
  index,
  onClose,
}: {
  photos: string[];
  index: number | null;
  onClose: () => void;
}) {
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={index !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      supportedOrientations={['portrait']}
    >
      <View style={styles.pager}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: (index ?? 0) * width, y: 0 }}
          onScrollEndDrag={(event) => {
            // Swiping back past the first photo closes them. Android doesn't overscroll; its own back swipe does this.
            if (event.nativeEvent.contentOffset.x < -48) onClose();
          }}
        >
          {photos.map((path) => (
            <Image
              key={path}
              source={{ uri: reviewPhotoUrl(path) }}
              style={{ width, height }}
              contentFit="contain"
              transition={imageFade(160)}
            />
          ))}
        </ScrollView>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="close photos"
          pressedScale={0.9}
          hitSlop={10}
          onPress={onClose}
          style={[styles.pagerClose, { top: Math.max(insets.top, Platform.OS === 'android' ? 24 : 0) + 12 }]}
        >
          <Icon ios="xmark" md="close" size={18} color="#FFFFFF" />
        </PressableScale>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    paddingVertical: space.xl,
    gap: space.md,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  placeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  placeLink: {
    flex: 1,
  },
  placeName: {
    ...type.place,
    color: c.text,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  who: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  name: {
    ...type.name,
    fontSize: 14,
    color: c.text,
    flexShrink: 1,
  },
  foodie: {
    fontFamily: fonts.medium,
    color: c.accent,
  },
  when: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.textFaint,
  },
  edit: {
    ...type.label,
    color: c.accent,
  },
  body: {
    ...type.body,
    color: c.text,
  },
  pair: {
    flexDirection: 'row',
    gap: PHOTO_GAP,
  },
  stack: {
    gap: PHOTO_GAP,
  },
  photo: {
    borderRadius: radii.photo,
    backgroundColor: c.fill,
  },
  more: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderRadius: radii.photo,
    backgroundColor: 'rgba(0,0,0,0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: {
    fontFamily: fonts.serifMedium,
    fontSize: 24,
    color: '#FFFFFF',
  },
  text: {
    gap: space.md,
  },
  dishes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  dish: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: c.accentSoft,
  },
  vibes: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.textMuted,
  },
  dishText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.accent,
  },
  pager: {
    flex: 1,
    backgroundColor: '#000000',
  },
  pagerClose: {
    position: 'absolute',
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
