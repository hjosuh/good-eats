import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { PostCard } from '@/components/PostCard';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { colors, fonts, spacing } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import type { Post } from '@/lib/types';
import { utcToday } from '@/lib/windows';

export default function FriendsFeedScreen() {
  const { user } = useAuth();
  const [posted, setPosted] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setMessage(null);
    try {
      const today = utcToday();
      const { data: mine } = await supabase
        .from('posts')
        .select('id')
        .eq('user_id', user.id)
        .eq('window_date', today)
        .maybeSingle();

      const hasPosted = !!mine;
      setPosted(hasPosted);

      if (!hasPosted) {
        setPosts([]);
        return;
      }

      const { data, error } = await supabase
        .from('posts')
        .select('*, profiles:profiles!posts_user_id_fkey(*)')
        .eq('window_date', today)
        .neq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setPosts((data as Post[]) ?? []);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not load feed.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    buzz.soft();
    await load();
    setRefreshing(false);
  }

  return (
    <Screen
      scroll
      contentStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.amber} />
      }
    >
      <Animated.View entering={FadeIn}>
        <Text style={styles.title}>Friends</Text>
        <Text style={styles.subtitle}>Today’s table — unlocked after you post.</Text>
      </Animated.View>

      {message ? <Text style={styles.error}>{message}</Text> : null}

      {!posted && !loading ? (
        <View style={styles.gate}>
          <Text style={styles.gateTitle}>Feed locked</Text>
          <Text style={styles.gateCopy}>
            Snap your meal first. Friends’ posts stay hidden until you’re on the table.
          </Text>
          <Button label="Go to Today" onPress={() => router.push('/(tabs)')} />
        </View>
      ) : null}

      {posted && posts.length === 0 && !loading ? (
        <View style={styles.gate}>
          <Text style={styles.gateTitle}>Quiet so far</Text>
          <Text style={styles.gateCopy}>
            No friend meals yet. Add people in Circle, or wait for them to post.
          </Text>
          <Button variant="ghost" label="Manage circle" onPress={() => router.push('/(tabs)/manage')} />
        </View>
      ) : null}

      {posts.map((post, index) => (
        <PostCard key={post.id} post={post} index={index} />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.lg,
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.displaySoft,
    color: colors.cream,
    fontSize: 34,
  },
  subtitle: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 14,
    marginBottom: spacing.sm,
  },
  gate: {
    gap: spacing.sm,
    paddingVertical: spacing.xl,
  },
  gateTitle: {
    fontFamily: fonts.displaySoft,
    color: colors.amber,
    fontSize: 26,
  },
  gateCopy: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 15,
    lineHeight: 22,
    marginBottom: spacing.sm,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.danger,
  },
});
