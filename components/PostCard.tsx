import { useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { Avatar } from '@/components/ui/Avatar';
import { makeStyles } from '@/contexts/ThemeContext';
import { fonts, radii, spacing } from '@/constants/theme';
import { mealLabel, timeAgo } from '@/lib/meals';
import { signedFoodUrl } from '@/lib/supabase';
import type { Post } from '@/lib/types';

export function PostCard({ post, index = 0 }: { post: Post; index?: number }) {
  const styles = useStyles();
  const [foodUrl, setFoodUrl] = useState<string | null>(null);
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([signedFoodUrl(post.food_path), signedFoodUrl(post.selfie_path)]).then(
      ([food, selfie]) => {
        if (!alive) return;
        setFoodUrl(food);
        setSelfieUrl(selfie);
      }
    );
    return () => {
      alive = false;
    };
  }, [post.food_path, post.selfie_path]);

  const name = post.profiles?.display_name || post.profiles?.username || 'friend';

  return (
    <Animated.View entering={FadeInUp.delay(index * 70).springify()} style={styles.card}>
      <View style={styles.header}>
        <Avatar name={name} seed={post.user_id} size={38} />
        <View style={styles.headerText}>
          <Text style={styles.name} numberOfLines={1}>
            {name.toLowerCase()}
          </Text>
          <Text style={styles.meta}>
            ate {mealLabel(post.created_at)} · {timeAgo(post.created_at)}
          </Text>
        </View>
      </View>
      <View style={styles.media}>
        {foodUrl ? <Image source={{ uri: foodUrl }} style={styles.food} /> : <View style={styles.food} />}
        {selfieUrl ? <Image source={{ uri: selfieUrl }} style={styles.selfie} /> : null}
      </View>
      {post.caption ? <Text style={styles.caption}>{post.caption}</Text> : null}
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    backgroundColor: c.surface,
    borderRadius: radii.xl,
    padding: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: c.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
    paddingTop: 2,
  },
  headerText: {
    flex: 1,
    gap: 1,
  },
  name: {
    fontFamily: fonts.bold,
    color: c.text,
    fontSize: 16,
    letterSpacing: -0.2,
  },
  meta: {
    fontFamily: fonts.medium,
    color: c.textMuted,
    fontSize: 13,
  },
  media: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: c.surfaceAlt,
  },
  food: {
    width: '100%',
    aspectRatio: 4 / 5,
  },
  selfie: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 86,
    height: 112,
    borderRadius: radii.sm,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
  },
  caption: {
    fontFamily: fonts.medium,
    color: c.text,
    fontSize: 15,
    lineHeight: 21,
    paddingHorizontal: 4,
    paddingBottom: spacing.xs,
  },
}));
