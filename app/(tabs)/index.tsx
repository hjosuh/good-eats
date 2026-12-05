import { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { PostItem, type FeedPost } from '@/components/PostItem';
import { BrandMark } from '@/components/ui/BrandMark';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { gutter, imageFade, motion, radii, space, type } from '@/constants/theme';
import { localDate } from '@/lib/meals';
import { signPaths } from '@/lib/photos';
import { supabase } from '@/lib/supabase';
import type { Post } from '@/lib/types';

type Mine = { id: string; food_path: string; created_at: string; url: string | null };

export default function FeedScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const [loaded, setLoaded] = useState(false);
  const [mine, setMine] = useState<Mine[]>([]);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [circlePosted, setCirclePosted] = useState(0);
  const [friendCount, setFriendCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const today = localDate();
    try {
      const [mineRes, friendsRes] = await Promise.all([
        supabase
          .from('posts')
          .select('id, food_path, created_at')
          .eq('user_id', user.id)
          .eq('eaten_on', today)
          .order('created_at', { ascending: false }),
        supabase
          .from('friendships')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'accepted')
          .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`),
      ]);
      if (mineRes.error) throw mineRes.error;
      const myPosts = mineRes.data ?? [];
      setFriendCount(friendsRes.count ?? 0);

      let feed: Post[] = [];
      if (myPosts.length) {
        const { data, error: feedError } = await supabase
          .from('posts')
          .select('*, profiles:profiles!posts_user_id_fkey(*)')
          .eq('eaten_on', today)
          .neq('user_id', user.id)
          .order('created_at', { ascending: false });
        if (feedError) throw feedError;
        feed = (data as Post[]) ?? [];
      } else {
        const { data } = await supabase.rpc('circle_posted_today', { d: today });
        setCirclePosted(typeof data === 'number' ? data : 0);
      }

      const urls = await signPaths([
        ...myPosts.map((p) => p.food_path),
        ...feed.flatMap((p) => [p.food_path, p.selfie_path]),
      ]);
      setMine(myPosts.map((p) => ({ ...p, url: urls.get(p.food_path) ?? null })));
      setPosts(
        feed.map((p) => ({
          ...p,
          foodUrl: urls.get(p.food_path) ?? null,
          selfieUrl: p.selfie_path ? urls.get(p.selfie_path) ?? null : null,
        }))
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the feed.');
    } finally {
      setLoaded(true);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const unlocked = mine.length > 0;
  const openCamera = () => router.push('/capture');

  return (
    <Screen
      scroll
      tabbed
      flush
      contentStyle={styles.content}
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
    >
      <View style={styles.header}>
        <BrandMark size={24} />
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Post a meal"
          pressedScale={0.92}
          onPress={openCamera}
          style={styles.camera}
        >
          <Icon ios="camera.fill" md="photo_camera" color={colors.onAccent} size={18} />
        </PressableScale>
      </View>

      {!loaded ? (
        <ActivityIndicator color={colors.textMuted} style={styles.loading} />
      ) : (
        <>
          {unlocked ? (
            <Animated.View entering={FadeIn.duration(motion.enter)}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
                {mine.map((p) => (
                  <Image key={p.id} source={p.url ? { uri: p.url } : null} style={styles.thumb} transition={imageFade(150)} />
                ))}
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="Post another meal"
                  onPress={openCamera}
                  style={[styles.thumb, styles.addThumb]}
                >
                  <Icon ios="plus" md="add" color={colors.textMuted} size={20} />
                </PressableScale>
              </ScrollView>
              <View style={styles.rule} />
            </Animated.View>
          ) : (
            <Animated.View exiting={FadeOut.duration(motion.exit)} style={styles.lockedWrap}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Post to unlock today's feed"
                pressedScale={0.985}
                onPress={openCamera}
                style={styles.locked}
              >
                <Icon ios="lock.fill" md="lock" color={colors.textMuted} size={22} />
                <Text style={styles.lockedTitle}>post to see today’s feed</Text>
                <Text style={styles.lockedMeta}>
                  {circlePosted > 0
                    ? `${circlePosted} ${circlePosted === 1 ? 'friend has' : 'friends have'} posted`
                    : 'your circle sees it when you do'}
                </Text>
                <Button label="Open camera" onPress={openCamera} style={styles.lockedButton} />
              </PressableScale>
            </Animated.View>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {unlocked && posts.length === 0 ? (
            <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.empty}>
              <Text style={styles.emptyText}>
                {friendCount === 0 ? 'no one in your circle yet' : 'no one else has posted yet'}
              </Text>
              <Button
                variant="plain"
                size="sm"
                label={friendCount === 0 ? 'Add friends' : 'Nudge someone'}
                onPress={() => router.push('/(tabs)/manage')}
              />
            </Animated.View>
          ) : null}

          {unlocked
            ? posts.map((post, i) => (
                <Animated.View
                  key={post.id}
                  entering={FadeInDown.duration(motion.enter).delay(Math.min(i, 6) * 45)}
                >
                  <PostItem post={post} />
                </Animated.View>
              ))
            : null}
        </>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    gap: space.xl + 8,
  },
  header: {
    paddingHorizontal: gutter,
    paddingTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: -space.md,
  },
  camera: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loading: {
    marginTop: 80,
  },
  strip: {
    paddingHorizontal: gutter,
    gap: space.sm,
  },
  thumb: {
    width: 52,
    height: 65,
    borderRadius: radii.sm,
    backgroundColor: c.fill,
  },
  addThumb: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.hairline,
    backgroundColor: 'transparent',
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: c.hairline,
    marginTop: space.xl,
  },
  lockedWrap: {
    paddingHorizontal: gutter,
  },
  locked: {
    aspectRatio: 4 / 5,
    borderRadius: radii.lg,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.xl,
  },
  lockedTitle: {
    ...type.title,
    color: c.text,
    textAlign: 'center',
    marginTop: space.sm,
  },
  lockedMeta: {
    ...type.meta,
    color: c.textMuted,
    textAlign: 'center',
  },
  lockedButton: {
    marginTop: space.lg,
    alignSelf: 'stretch',
  },
  empty: {
    alignItems: 'center',
    gap: space.xs,
    paddingTop: space.xl,
  },
  emptyText: {
    ...type.body,
    color: c.textMuted,
  },
  error: {
    ...type.meta,
    color: c.danger,
    paddingHorizontal: gutter,
  },
}));

