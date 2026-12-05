import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { colors, fonts, radii, spacing } from '@/constants/theme';
import { signedFoodUrl } from '@/lib/supabase';
import type { Post } from '@/lib/types';

type Props = {
  post: Post;
  index?: number;
};

export function PostCard({ post, index = 0 }: Props) {
  const [foodUrl, setFoodUrl] = useState<string | null>(null);
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [food, selfie] = await Promise.all([
        signedFoodUrl(post.food_path),
        signedFoodUrl(post.selfie_path),
      ]);
      if (!alive) return;
      setFoodUrl(food);
      setSelfieUrl(selfie);
    })();
    return () => {
      alive = false;
    };
  }, [post.food_path, post.selfie_path]);

  const name = post.profiles?.display_name || post.profiles?.username || 'Friend';
  const handle = post.profiles?.username ? `@${post.profiles.username}` : '';

  return (
    <Animated.View entering={FadeInUp.delay(index * 80).springify()} style={styles.card}>
      <View style={styles.meta}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.handle}>{handle}</Text>
      </View>
      <View style={styles.media}>
        {foodUrl ? (
          <Image source={{ uri: foodUrl }} style={styles.food} />
        ) : (
          <View style={[styles.food, styles.placeholder]} />
        )}
        {selfieUrl ? <Image source={{ uri: selfieUrl }} style={styles.selfie} /> : null}
      </View>
      {post.caption ? <Text style={styles.caption}>{post.caption}</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  meta: {
    gap: 2,
  },
  name: {
    fontFamily: fonts.bodyBold,
    color: colors.cream,
    fontSize: 17,
  },
  handle: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 13,
  },
  media: {
    position: 'relative',
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.charcoalSoft,
  },
  food: {
    width: '100%',
    aspectRatio: 4 / 5,
  },
  placeholder: {
    backgroundColor: colors.charcoalElevated,
  },
  selfie: {
    position: 'absolute',
    top: 14,
    left: 14,
    width: 92,
    height: 118,
    borderRadius: radii.sm,
    borderWidth: 2,
    borderColor: colors.cream,
  },
  caption: {
    fontFamily: fonts.body,
    color: colors.cream,
    fontSize: 15,
    lineHeight: 22,
  },
});
