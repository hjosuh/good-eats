import { Text, View } from 'react-native';
import { MealPhoto } from '@/components/MealPhoto';
import { Avatar } from '@/components/ui/Avatar';
import { makeStyles } from '@/contexts/ThemeContext';
import { gutter, space, type } from '@/constants/theme';
import { mealLabel, timeAgo } from '@/lib/meals';
import type { Post } from '@/lib/types';

export type FeedPost = Post & { foodUrl: string | null; selfieUrl: string | null };

export function PostItem({ post, onOpenPhoto }: { post: FeedPost; onOpenPhoto?: (post: FeedPost) => void }) {
  const styles = useStyles();
  const name = post.profiles?.display_name || post.profiles?.username || 'friend';

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Avatar name={name} size={34} />
        <Text style={styles.name} numberOfLines={1}>
          {name.toLowerCase()}
        </Text>
        <Text style={styles.meta}>
          {mealLabel(post.created_at)} · {timeAgo(post.created_at)}
        </Text>
      </View>
      <MealPhoto
        food={post.foodUrl}
        selfie={post.selfieUrl}
        onPress={post.foodUrl && onOpenPhoto ? () => onOpenPhoto(post) : undefined}
      />
      {post.caption ? <Text style={styles.caption}>{post.caption}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    paddingHorizontal: gutter,
    gap: space.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  name: {
    ...type.name,
    color: c.text,
    flexShrink: 1,
  },
  meta: {
    ...type.meta,
    color: c.textMuted,
    marginLeft: 'auto',
  },
  caption: {
    ...type.body,
    color: c.text,
    paddingHorizontal: 2,
  },
}));
