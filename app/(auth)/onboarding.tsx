import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Redirect, router } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { BrandMark } from '@/components/ui/BrandMark';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { colors, fonts, spacing } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';

function normalizeUsername(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24);
}

export default function OnboardingScreen() {
  const { user, profile, refreshProfile, loading } = useAuth();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const providedName = profile?.display_name;
  useEffect(() => {
    if (providedName && providedName !== 'New Eater') setDisplayName((d) => d || providedName);
  }, [providedName]);

  if (!loading && !user) return <Redirect href="/(auth)/login" />;
  if (!loading && profile && !profile.username.startsWith('eater_')) {
    return <Redirect href="/(tabs)" />;
  }

  async function save() {
    if (!user) return;
    setError(null);
    setSaving(true);
    try {
      const clean = normalizeUsername(username);
      if (clean.length < 3) throw new Error('Username needs at least 3 characters.');
      const { error: upsertError } = await supabase.from('profiles').upsert({
        id: user.id,
        username: clean,
        display_name: displayName.trim() || clean,
      });
      if (upsertError) throw upsertError;
      await refreshProfile();
      buzz.success();
      router.replace('/(tabs)');
    } catch (err) {
      buzz.error();
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen scroll contentStyle={styles.content}>
      <Animated.View entering={FadeIn.duration(500)} style={styles.block}>
        <BrandMark size="nav" />
        <Text style={styles.title}>Claim your seat</Text>
        <Text style={styles.copy}>Pick a username friends can find. You can change the display name later.</Text>
      </Animated.View>

      <Animated.View entering={FadeIn.delay(120)} style={styles.form}>
        <TextField
          label="Username"
          autoCapitalize="none"
          autoCorrect={false}
          value={username}
          onChangeText={(t) => setUsername(normalizeUsername(t))}
          placeholder="ramen_runner"
          hint="lowercase letters, numbers, underscore"
        />
        <TextField
          label="Display name"
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Alex"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label="Continue" onPress={save} loading={saving} />
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.xxl,
    gap: spacing.xl,
  },
  block: {
    gap: spacing.sm,
  },
  title: {
    fontFamily: fonts.displaySoft,
    color: colors.cream,
    fontSize: 34,
    marginTop: spacing.md,
  },
  copy: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 15,
    lineHeight: 22,
  },
  form: {
    gap: spacing.md,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.danger,
  },
});
