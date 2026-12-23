import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles } from '@/contexts/ThemeContext';
import { fonts, motion, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { errorText } from '@/lib/copy';
import { homeRoute, setWelcoming } from '@/lib/invite';
import { supabase } from '@/lib/supabase';

function normalizeUsername(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24);
}

export default function OnboardingScreen() {
  const styles = useStyles();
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
  if (!loading && profile && !profile.username.startsWith('eater_')) return <Redirect href={homeRoute()} />;

  async function save() {
    if (!user) return;
    setError(null);
    const clean = normalizeUsername(username);
    if (clean.length < 3 || clean.startsWith('eater_')) {
      setError('at least 3 letters or numbers.');
      return;
    }
    setSaving(true);
    const { error: upsertError } = await supabase
      .from('profiles')
      .upsert({ id: user.id, username: clean, display_name: displayName.trim() || clean });
    if (upsertError) {
      buzz.error();
      setError(upsertError.code === '23505' ? 'that username is taken.' : errorText(upsertError, 'could not save.'));
      setSaving(false);
      return;
    }
    // Contacts can only be checked on a phone.
    setWelcoming(Platform.OS !== 'web');
    await refreshProfile();
    buzz.success();
    router.replace(homeRoute());
  }

  return (
    <Screen contentStyle={styles.content}>
      <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.form}>
        <Text style={styles.title}>pick a username</Text>
        <Text style={styles.copy}>it’s how foodies find you.</Text>
        <TextField
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          value={username}
          onChangeText={(t) => setUsername(normalizeUsername(t))}
          placeholder="username"
          leading={<Text style={styles.at}>@</Text>}
        />
        <TextField value={displayName} onChangeText={setDisplayName} placeholder="name (optional)" />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Animated.View>
      <View style={styles.spacer} />
      <Button label="continue" onPress={save} loading={saving} disabled={username.length < 3} />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.xxl,
  },
  form: {
    gap: space.md,
  },
  title: {
    ...type.display,
    color: c.text,
  },
  copy: {
    ...type.body,
    color: c.textMuted,
    marginBottom: space.lg,
  },
  at: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: c.textMuted,
  },
  spacer: {
    flex: 1,
  },
  error: {
    ...type.meta,
    color: c.danger,
  },
}));
