import { useCallback, useEffect, useState } from 'react';
import { Image, Platform, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme, type ThemePreference } from '@/contexts/ThemeContext';
import { fonts, radii, spacing, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { registerForPush, type PushStatus } from '@/lib/push';
import { signedFoodUrl, supabase } from '@/lib/supabase';
import type { Post } from '@/lib/types';

const APPEARANCE: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function ProfileScreen() {
  const styles = useStyles();
  const { colors, preference, setPreference } = useTheme();
  const { profile, refreshProfile, signOut, user } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [recent, setRecent] = useState<(Post & { preview?: string | null })[]>([]);
  const [total, setTotal] = useState(0);
  const [friendCount, setFriendCount] = useState(0);
  const [push, setPush] = useState<PushStatus | null>(null);

  useEffect(() => {
    setDisplayName(profile?.display_name ?? '');
  }, [profile?.display_name]);

  useEffect(() => {
    registerForPush(false).then(setPush);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      (async () => {
        const [posts, friends] = await Promise.all([
          supabase
            .from('posts')
            .select('*', { count: 'exact' })
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(9),
          supabase
            .from('friendships')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'accepted')
            .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`),
        ]);
        setTotal(posts.count ?? 0);
        setFriendCount(friends.count ?? 0);
        const withUrls = await Promise.all(
          ((posts.data as Post[]) ?? []).map(async (p) => ({ ...p, preview: await signedFoodUrl(p.food_path) }))
        );
        setRecent(withUrls);
      })();
    }, [user])
  );

  async function save() {
    if (!user) return;
    setSaving(true);
    setMessage(null);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ display_name: displayName.trim() || profile?.username })
        .eq('id', user.id);
      if (error) throw error;
      await refreshProfile();
      buzz.success();
      setMessage('saved');
    } catch (err) {
      buzz.error();
      setMessage(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  const name = profile?.display_name || profile?.username || '';
  const dirty = displayName.trim() !== (profile?.display_name ?? '');

  return (
    <Screen scroll tabbed contentStyle={styles.content}>
      <View style={styles.hero}>
        <Avatar name={name || '?'} seed={user?.id} size={84} />
        <Text style={styles.name}>{name.toLowerCase()}</Text>
        <Text style={styles.handle}>@{profile?.username ?? '…'}</Text>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{total}</Text>
            <Text style={styles.statLabel}>meals</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statValue}>{friendCount}</Text>
            <Text style={styles.statLabel}>circle</Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>recent meals</Text>
        {recent.length === 0 ? (
          <Text style={styles.muted}>no posts yet. your plates show up here.</Text>
        ) : (
          <View style={styles.grid}>
            {recent.map((p) =>
              p.preview ? (
                <Image key={p.id} source={{ uri: p.preview }} style={styles.thumb} />
              ) : (
                <View key={p.id} style={styles.thumb} />
              )
            )}
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>appearance</Text>
        <View style={styles.segment}>
          {APPEARANCE.map((opt) => {
            const active = preference === opt.value;
            return (
              <Pressable
                key={opt.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  buzz.select();
                  setPreference(opt.value);
                }}
                style={[styles.segmentItem, active && styles.segmentActive]}
              >
                <Text style={[styles.segmentLabel, active && styles.segmentLabelActive]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {Platform.OS !== 'web' ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>notifications</Text>
          <View style={styles.card}>
            <Icon
              ios={push === 'enabled' ? 'bell.badge.fill' : 'bell.slash'}
              md={push === 'enabled' ? 'notifications_active' : 'notifications_off'}
              color={push === 'enabled' ? colors.accent : colors.textMuted}
            />
            <Text style={styles.cardText}>
              {push === 'enabled'
                ? 'on. you’ll hear when your circle eats or nudges you.'
                : push === 'denied'
                  ? 'off. turn them on in settings so you don’t miss a plate.'
                  : 'not available on this build yet.'}
            </Text>
            {push === 'denied' ? (
              <Button
                label="Enable"
                size="sm"
                onPress={async () => setPush(await registerForPush(true))}
              />
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>display name</Text>
        <TextField value={displayName} onChangeText={setDisplayName} placeholder="your name" />
        {dirty ? <Button label="Save" onPress={save} loading={saving} /> : null}
        {message ? <Text style={styles.muted}>{message}</Text> : null}
      </View>

      <Button
        variant="danger"
        label="Sign out"
        onPress={async () => {
          buzz.soft();
          await signOut();
        }}
      />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: spacing.md,
    gap: spacing.lg,
  },
  hero: {
    alignItems: 'center',
    gap: 4,
  },
  name: {
    ...type.title,
    color: c.text,
    marginTop: spacing.sm,
  },
  handle: {
    fontFamily: fonts.medium,
    color: c.textMuted,
    fontSize: 15,
  },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    gap: spacing.lg,
  },
  stat: {
    alignItems: 'center',
    minWidth: 64,
  },
  statValue: {
    fontFamily: fonts.heavy,
    fontSize: 22,
    color: c.text,
  },
  statLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.textMuted,
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: c.border,
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    ...type.heading,
    color: c.text,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  thumb: {
    width: '32.4%',
    aspectRatio: 1,
    borderRadius: radii.sm,
    backgroundColor: c.surfaceAlt,
  },
  segment: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radii.pill,
    backgroundColor: c.surfaceAlt,
  },
  segmentItem: {
    flex: 1,
    height: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: {
    backgroundColor: c.surface,
    shadowColor: c.shadow,
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  segmentLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.textMuted,
  },
  segmentLabelActive: {
    color: c.text,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  cardText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.text,
  },
  muted: {
    fontFamily: fonts.medium,
    color: c.textMuted,
    fontSize: 14,
  },
}));
