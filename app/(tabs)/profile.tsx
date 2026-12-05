import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { BrandMark } from '@/components/ui/BrandMark';
import { useAuth } from '@/contexts/AuthContext';
import { colors, fonts, radii, spacing } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { signedFoodUrl, supabase } from '@/lib/supabase';
import type { Post } from '@/lib/types';

export default function ProfileScreen() {
  const { profile, refreshProfile, signOut, user } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [recent, setRecent] = useState<(Post & { preview?: string | null })[]>([]);

  useEffect(() => {
    setDisplayName(profile?.display_name ?? '');
  }, [profile?.display_name]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase
        .from('posts')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(6);
      const withUrls = await Promise.all(
        ((data as Post[]) ?? []).map(async (p) => ({
          ...p,
          preview: await signedFoodUrl(p.food_path),
        }))
      );
      setRecent(withUrls);
    })();
  }, [user]);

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
      setMessage('Saved.');
    } catch (err) {
      buzz.error();
      setMessage(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen scroll contentStyle={styles.content}>
      <BrandMark size="compact" />
      <Text style={styles.title}>You</Text>
      <Text style={styles.handle}>@{profile?.username ?? '…'}</Text>

      <TextField label="Display name" value={displayName} onChangeText={setDisplayName} />
      <Button label="Save profile" onPress={save} loading={saving} />
      {message ? <Text style={styles.message}>{message}</Text> : null}

      <Text style={styles.section}>Recent meals</Text>
      <View style={styles.grid}>
        {recent.map((p) =>
          p.preview ? (
            <Image key={p.id} source={{ uri: p.preview }} style={styles.thumb} />
          ) : (
            <View key={p.id} style={[styles.thumb, styles.thumbEmpty]} />
          )
        )}
        {recent.length === 0 ? <Text style={styles.empty}>No posts yet.</Text> : null}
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

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.lg,
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.displaySoft,
    color: colors.cream,
    fontSize: 34,
    marginTop: spacing.sm,
  },
  handle: {
    fontFamily: fonts.bodyMedium,
    color: colors.creamMuted,
    fontSize: 15,
    marginBottom: spacing.sm,
  },
  message: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
  },
  section: {
    fontFamily: fonts.bodyBold,
    color: colors.amber,
    textTransform: 'uppercase',
    letterSpacing: 1,
    fontSize: 12,
    marginTop: spacing.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  thumb: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: radii.sm,
  },
  thumbEmpty: {
    backgroundColor: colors.charcoalSoft,
  },
  empty: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
  },
});
