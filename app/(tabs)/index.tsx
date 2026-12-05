import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, RefreshControl, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Avatar } from '@/components/ui/Avatar';
import { BrandMark } from '@/components/ui/BrandMark';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, spacing, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { clockTime, dayStreak, greeting, localDate, mealLabel } from '@/lib/meals';
import { signedFoodUrl, supabase } from '@/lib/supabase';
import type { Post } from '@/lib/types';

type MyPost = Pick<Post, 'id' | 'eaten_on' | 'created_at' | 'food_path' | 'caption'>;

export default function HomeScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const [posts, setPosts] = useState<MyPost[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    const since = new Date();
    since.setDate(since.getDate() - 60);
    const { data } = await supabase
      .from('posts')
      .select('id, eaten_on, created_at, food_path, caption')
      .eq('user_id', user.id)
      .gte('eaten_on', localDate(since))
      .order('created_at', { ascending: false })
      .limit(200);
    setPosts((data as MyPost[]) ?? []);
    setLoaded(true);
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const today = localDate();
  const todays = posts.filter((p) => p.eaten_on === today);
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 6);
  const thisWeek = posts.filter((p) => p.eaten_on >= localDate(weekStart)).length;
  const streak = dayStreak(posts.map((p) => p.eaten_on), today);
  const name = (profile?.display_name || profile?.username || '').split(' ')[0].toLowerCase();

  function capture() {
    buzz.shutter();
    router.push('/capture');
  }

  return (
    <Screen
      scroll
      tabbed
      contentStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.accent}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      <View style={styles.topRow}>
        <BrandMark size="nav" />
        <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => router.push('/(tabs)/profile')}>
          <Avatar name={name || '?'} seed={user?.id} size={36} />
        </Pressable>
      </View>

      <Animated.View entering={FadeInDown.duration(500)}>
        <Text style={styles.greeting}>
          {greeting()}
          {name ? `,\n${name}` : ''}
        </Text>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(80).duration(500)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Post what you're eating"
          onPress={capture}
          style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
        >
          <View style={styles.ctaText}>
            <Text style={styles.ctaKicker}>{mealLabel()} o’clock</Text>
            <Text style={styles.ctaTitle}>what are you eating?</Text>
            <Text style={styles.ctaSub}>snap it. your circle gets a ping.</Text>
          </View>
          <View style={styles.ctaIcon}>
            <Icon ios="camera.fill" md="photo_camera" color={colors.accent} size={26} />
          </View>
        </Pressable>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(140).duration(500)} style={styles.stats}>
        <Stat value={todays.length} label="today" />
        <Stat value={streak} label="day streak" accent={streak >= 3} />
        <Stat value={thisWeek} label="this week" />
      </Animated.View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>today’s plates</Text>
        {loaded && todays.length === 0 ? (
          <Pressable onPress={capture} style={styles.emptyCard}>
            <Text style={styles.emptyEmoji}>🍽️</Text>
            <Text style={styles.emptyText}>nothing yet. what’s for {mealLabel()}?</Text>
          </Pressable>
        ) : null}
        {todays.map((p) => (
          <MealRow key={p.id} post={p} />
        ))}
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => (todays.length ? router.push('/(tabs)/friends') : capture())}
        style={styles.feedCard}
      >
        <Icon
          ios={todays.length ? 'lock.open.fill' : 'lock.fill'}
          md={todays.length ? 'lock_open' : 'lock'}
          color={todays.length ? colors.accent : colors.textMuted}
          size={20}
        />
        <Text style={styles.feedText}>
          {todays.length
            ? 'feed unlocked. see what everyone’s eating →'
            : 'post once today to unlock your circle’s feed'}
        </Text>
      </Pressable>
    </Screen>
  );
}

function Stat({ value, label, accent }: { value: number; label: string; accent?: boolean }) {
  const styles = useStyles();
  return (
    <View style={[styles.stat, accent && styles.statAccent]}>
      <Text style={[styles.statValue, accent && styles.statValueAccent]}>
        {value}
        {accent ? ' 🔥' : ''}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function MealRow({ post }: { post: MyPost }) {
  const styles = useStyles();
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    signedFoodUrl(post.food_path).then(setUri);
  }, [post.food_path]);
  return (
    <View style={styles.mealRow}>
      {uri ? <Image source={{ uri }} style={styles.mealThumb} /> : <View style={styles.mealThumb} />}
      <View style={styles.mealText}>
        <Text style={styles.mealLabel}>{mealLabel(post.created_at)}</Text>
        <Text style={styles.mealMeta} numberOfLines={1}>
          {clockTime(post.created_at)}
          {post.caption ? ` · ${post.caption}` : ''}
        </Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: spacing.sm,
    gap: spacing.lg,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  greeting: {
    ...type.hero,
    color: c.text,
  },
  cta: {
    backgroundColor: c.accent,
    borderRadius: radii.xl,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    shadowColor: c.accent,
    shadowOpacity: c.scheme === 'dark' ? 0.25 : 0.3,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  ctaPressed: {
    transform: [{ scale: 0.985 }],
    backgroundColor: c.accentPressed,
  },
  ctaText: {
    flex: 1,
    gap: 4,
  },
  ctaKicker: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: c.onAccent,
    opacity: 0.75,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  ctaTitle: {
    fontFamily: fonts.heavy,
    fontSize: 24,
    letterSpacing: -0.6,
    color: c.onAccent,
  },
  ctaSub: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.onAccent,
    opacity: 0.85,
  },
  ctaIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stats: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  stat: {
    flex: 1,
    backgroundColor: c.surface,
    borderRadius: radii.lg,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: c.border,
    gap: 2,
  },
  statAccent: {
    backgroundColor: c.accentSoft,
    borderColor: 'transparent',
  },
  statValue: {
    fontFamily: fonts.heavy,
    fontSize: 24,
    letterSpacing: -0.6,
    color: c.text,
  },
  statValueAccent: {
    color: c.accent,
  },
  statLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.textMuted,
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    ...type.heading,
    color: c.text,
  },
  emptyCard: {
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: c.border,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 6,
  },
  emptyEmoji: {
    fontSize: 28,
  },
  emptyText: {
    fontFamily: fonts.medium,
    color: c.textMuted,
    fontSize: 15,
  },
  mealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: radii.lg,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  mealThumb: {
    width: 56,
    height: 56,
    borderRadius: radii.sm,
    backgroundColor: c.surfaceAlt,
  },
  mealText: {
    flex: 1,
    gap: 2,
  },
  mealLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.text,
  },
  mealMeta: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.textMuted,
  },
  feedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: c.surfaceAlt,
  },
  feedText: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.text,
  },
}));
