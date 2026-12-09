import { useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { ScoreBadge } from '@/components/recs/kit';
import { useSafetySheet } from '@/components/SafetySheet';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, imageFade, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { timeAgo } from '@/lib/meals';
import { personName, reviewPhotoUrl } from '@/lib/recs';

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
  createdAt: string;
  /** Shown as a link above the review when it's listed away from its spot. */
  place?: { id: string; name: string } | null;
  mine?: boolean;
  foodie?: boolean;
};

const PHOTO_W = 132;
const PHOTO_H = 168;

export function ReviewCard({
  review,
  first,
  onEdit,
  onHidden,
  linkAuthor = true,
}: {
  review: ReviewCardData;
  first?: boolean;
  onEdit?: () => void;
  /** Shows a report / block menu on others' reviews; called once one is sent. */
  onHidden?: () => void;
  /** Off on the author's own profile, where their name would just open the same page again. */
  linkAuthor?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [viewing, setViewing] = useState<number | null>(null);
  const name = personName({ display_name: review.displayName, username: review.username });
  const linked = !review.mine && linkAuthor;
  const safety = useSafetySheet(() => onHidden?.());

  return (
    <View style={[styles.card, !first && styles.divider]}>
      {review.place ? (
        <PressableScale
          accessibilityRole="link"
          accessibilityLabel={`open ${review.place.name}`}
          hitSlop={6}
          onPress={() => {
            buzz.tick();
            router.push({ pathname: '/place/[id]', params: { id: review.place!.id } });
          }}
          style={styles.placeLink}
        >
          <Icon ios="mappin" md="location_on" size={12} color={colors.accent} />
          <Text style={styles.placeName} numberOfLines={1}>
            {review.place.name.toLowerCase()}
          </Text>
        </PressableScale>
      ) : null}

      <View style={styles.head}>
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
          <Avatar name={name} path={review.avatarUrl} size={32} />
          <View style={styles.whoText}>
            <Text style={styles.name} numberOfLines={1}>
              {review.mine ? 'you' : name}
              {review.foodie && !review.mine ? <Text style={styles.foodie}> · foodie</Text> : null}
            </Text>
            <Text style={styles.when}>{timeAgo(review.createdAt)}</Text>
          </View>
        </PressableScale>
        {review.mine && onEdit ? (
          <PressableScale accessibilityRole="button" accessibilityLabel="edit your review" hitSlop={8} onPress={onEdit}>
            <Text style={styles.edit}>edit</Text>
          </PressableScale>
        ) : null}
        <ScoreBadge score={review.score} size="sm" />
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
      </View>

      {review.body ? <Text style={styles.body}>{review.body}</Text> : null}

      {review.photos.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.photos}
          style={styles.photoScroll}
        >
          {review.photos.map((path, i) => (
            <PressableScale
              key={path}
              accessibilityRole="imagebutton"
              accessibilityLabel={`photo ${i + 1} of ${review.photos.length}`}
              pressedScale={0.97}
              onPress={() => {
                buzz.tick();
                setViewing(i);
              }}
            >
              <Image
                source={{ uri: reviewPhotoUrl(path) }}
                style={styles.photo}
                contentFit="cover"
                transition={imageFade(160)}
                recyclingKey={path}
              />
            </PressableScale>
          ))}
        </ScrollView>
      ) : null}

      {review.dishes.length ? (
        <View style={styles.dishes}>
          {review.dishes.map((dish) => (
            <View key={dish} style={styles.dish}>
              <Text style={styles.dishText}>{dish}</Text>
            </View>
          ))}
        </View>
      ) : null}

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
    paddingVertical: space.lg,
    gap: space.sm,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  placeLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  placeName: {
    ...type.label,
    color: c.accent,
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
    gap: space.sm + 2,
  },
  whoText: {
    flex: 1,
  },
  name: {
    ...type.name,
    fontSize: 14,
    color: c.text,
  },
  foodie: {
    fontFamily: fonts.medium,
    color: c.accent,
  },
  when: {
    ...type.meta,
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
  photoScroll: {
    marginHorizontal: -space.lg,
  },
  photos: {
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  photo: {
    width: PHOTO_W,
    height: PHOTO_H,
    borderRadius: radii.md,
    backgroundColor: c.fill,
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
