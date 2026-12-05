import { useCallback, useEffect, useState } from 'react';
import { Image, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { BrandMark } from '@/components/ui/BrandMark';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { colors, fonts, radii, spacing } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { scheduleWindowReminder } from '@/lib/notifications';
import { signedFoodUrl, supabase } from '@/lib/supabase';
import type { DailyWindow, Post } from '@/lib/types';
import { ensureTodayWindow, formatCountdown, phaseForWindow, utcToday } from '@/lib/windows';

export default function TodayScreen() {
  const { user } = useAuth();
  const [windowRow, setWindowRow] = useState<DailyWindow | null>(null);
  const [myPost, setMyPost] = useState<Post | null>(null);
  const [foodPreview, setFoodPreview] = useState<string | null>(null);
  const [now, setNow] = useState(new Date());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const win = await ensureTodayWindow();
      setWindowRow(win);
      await scheduleWindowReminder(win);

      const { data: post, error: postError } = await supabase
        .from('posts')
        .select('*')
        .eq('user_id', user.id)
        .eq('window_date', utcToday())
        .maybeSingle();
      if (postError) throw postError;
      setMyPost(post);
      if (post?.food_path) {
        setFoodPreview(await signedFoodUrl(post.food_path));
      } else {
        setFoodPreview(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load today’s window.');
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const phase = phaseForWindow(windowRow, now);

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
      <Animated.View entering={FadeIn.duration(450)} style={styles.header}>
        <BrandMark size="nav" />
        <Text style={styles.dateLabel}>{utcToday()}</Text>
      </Animated.View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {myPost ? (
        <Animated.View entering={FadeInDown.springify()} style={styles.posted}>
          <Text style={styles.phaseTitle}>You’re in</Text>
          <Text style={styles.phaseCopy}>Friends’ meals are unlocked for today. Keep the flavor going.</Text>
          {foodPreview ? (
            <Image source={{ uri: foodPreview }} style={styles.preview} />
          ) : null}
          {myPost.caption ? <Text style={styles.caption}>{myPost.caption}</Text> : null}
          <Button label="See friends" onPress={() => router.push('/(tabs)/friends')} />
        </Animated.View>
      ) : (
        <Animated.View
          key={phase}
          entering={phase === 'open' ? ZoomIn.springify() : FadeInDown.duration(500)}
          style={styles.panel}
        >
          {phase === 'before' && windowRow ? (
            <>
              <Text style={styles.eyebrow}>Window opens in</Text>
              <Text style={styles.countdown}>{formatCountdown(windowRow.opens_at, now)}</Text>
              <Text style={styles.phaseCopy}>
                When it hits, you’ll have 15 minutes to snap what you’re eating.
              </Text>
            </>
          ) : null}

          {phase === 'open' && windowRow ? (
            <>
              <Text style={styles.eyebrowOpen}>Window is open</Text>
              <Text style={styles.countdownOpen}>{formatCountdown(windowRow.closes_at, now)}</Text>
              <Text style={styles.phaseCopy}>Food photo required. Selfie optional. Caption optional.</Text>
              <Button
                label="Capture meal"
                onPress={() => {
                  buzz.shutter();
                  router.push('/capture');
                }}
              />
            </>
          ) : null}

          {phase === 'after' ? (
            <>
              <Text style={styles.phaseTitle}>Missed today’s window</Text>
              <Text style={styles.phaseCopy}>
                The table closed for today. Come back tomorrow — a new window will open.
              </Text>
              <Button
                variant="ghost"
                label="Late capture (dev)"
                onPress={() => router.push('/capture')}
              />
            </>
          ) : null}
        </Animated.View>
      )}

    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.lg,
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  dateLabel: {
    fontFamily: fonts.bodyMedium,
    color: colors.creamMuted,
    fontSize: 13,
  },
  panel: {
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.charcoalElevated,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  posted: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  eyebrow: {
    fontFamily: fonts.bodyMedium,
    color: colors.creamMuted,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    fontSize: 12,
  },
  eyebrowOpen: {
    fontFamily: fonts.bodyBold,
    color: colors.amber,
    textTransform: 'uppercase',
    letterSpacing: 1.4,
    fontSize: 12,
  },
  countdown: {
    fontFamily: fonts.display,
    color: colors.cream,
    fontSize: 48,
    letterSpacing: -1,
  },
  countdownOpen: {
    fontFamily: fonts.display,
    color: colors.amberHot,
    fontSize: 52,
    letterSpacing: -1,
  },
  phaseTitle: {
    fontFamily: fonts.displaySoft,
    color: colors.cream,
    fontSize: 32,
  },
  phaseCopy: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 15,
    lineHeight: 22,
    marginBottom: spacing.sm,
  },
  preview: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: radii.lg,
  },
  caption: {
    fontFamily: fonts.body,
    color: colors.cream,
    fontSize: 15,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.danger,
  },
});
