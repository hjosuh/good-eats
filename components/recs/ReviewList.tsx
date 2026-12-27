import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import type { ReviewCardData } from '@/components/recs/ReviewCard';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import type { Review } from '@/lib/recs';

export type ReviewSort = 'top' | 'new';

function toCard(r: Review): ReviewCardData {
  return {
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
  };
}

/**
 * A spot's reviews ready for ReviewCard, with the sort to show. "top" is the server's order: yours, then most
 * helpful, then foodies, then newest. `leadId` keeps one review first whatever the sort.
 */
export function useReviewList(reviews: Review[] | undefined, leadId: string | null = null) {
  const [sort, setSort] = useState<ReviewSort>('top');
  const cards = useMemo(() => {
    const all =
      sort === 'new' ? [...(reviews ?? [])].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)) : (reviews ?? []);
    const lead = leadId ? all.find((r) => r.id === leadId) : undefined;
    return (lead ? [lead, ...all.filter((r) => r !== lead)] : all).map(toCard);
  }, [reviews, leadId, sort]);
  return { cards, sort, setSort };
}

export function ReviewSortRow({ sort, onChange }: { sort: ReviewSort; onChange: (next: ReviewSort) => void }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      {(['top', 'new'] as const).map((s) => (
        <PressableScale
          key={s}
          accessibilityRole="button"
          accessibilityState={{ selected: sort === s }}
          accessibilityLabel={s === 'top' ? 'most helpful first' : 'newest first'}
          hitSlop={8}
          onPress={() => {
            buzz.tick();
            onChange(s);
          }}
        >
          <Text style={[styles.text, sort === s && styles.on]}>{s === 'top' ? 'most helpful' : 'newest'}</Text>
        </PressableScale>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: 'row',
    gap: space.md,
    paddingBottom: space.sm,
  },
  text: {
    ...type.label,
    color: c.textFaint,
  },
  on: {
    color: c.accent,
  },
}));
