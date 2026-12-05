import { useCallback, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { PostCard } from '@/components/PostCard';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, spacing, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { localDate } from '@/lib/meals';
import { supabase } from '@/lib/supabase';
import type { Post } from '@/lib/types';

export default function FeedScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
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
      const today = localDate();
      const { count } = await supabase
        .from('posts')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('eaten_on', today);

      const hasPosted = (count ?? 0) > 0;
      setPosted(hasPosted);
      if (!hasPosted) {
        setPosts([]);
        return;
      }

      const { data, error } = await supabase
        .from('posts')
        .select('*, profiles:profiles!posts_user_id_fkey(*)')
        .eq('eaten_on', today)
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

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function onRefresh() {
    setRefreshing(true);
    buzz.soft();
    await load();
    setRefreshing(false);
  }

  return (
    <Screen
      scroll
      tabbed
      contentStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
    >
      <Animated.View entering={FadeIn} style={styles.header}>
        <Text style={styles.title}>feed</Text>
        <Text style={styles.subtitle}>what your circle ate today</Text>
      </Animated.View>

      {message ? <Text style={styles.error}>{message}</Text> : null}

      {!posted && !loading ? (
        <View style={styles.gate}>
          <Text style={styles.gateEmoji}>🔒</Text>
          <Text style={styles.gateTitle}>no peeking yet</Text>
          <Text style={styles.gateCopy}>post what you’re eating and today’s feed opens up.</Text>
          <Button label="Snap my food" onPress={() => router.push('/capture')} style={styles.gateBtn} />
        </View>
      ) : null}

      {posted && posts.length === 0 && !loading ? (
        <View style={styles.gate}>
          <Text style={styles.gateEmoji}>🦗</Text>
          <Text style={styles.gateTitle}>quiet table</Text>
          <Text style={styles.gateCopy}>nobody in your circle has posted today. give them a nudge.</Text>
          <Button
            variant="secondary"
            label="Go to circle"
            onPress={() => router.push('/(tabs)/manage')}
            style={styles.gateBtn}
          />
        </View>
      ) : null}

      {posts.map((post, index) => (
        <PostCard key={post.id} post={post} index={index} />
      ))}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  header: {
    gap: 2,
    marginBottom: spacing.xs,
  },
  title: {
    ...type.hero,
    color: c.text,
  },
  subtitle: {
    fontFamily: fonts.medium,
    color: c.textMuted,
    fontSize: 15,
  },
  gate: {
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
    marginTop: spacing.lg,
    borderRadius: radii.xl,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  gateEmoji: {
    fontSize: 40,
  },
  gateTitle: {
    ...type.title,
    fontSize: 24,
    color: c.text,
  },
  gateCopy: {
    ...type.body,
    color: c.textMuted,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  gateBtn: {
    alignSelf: 'stretch',
  },
  error: {
    fontFamily: fonts.medium,
    color: c.danger,
  },
}));
