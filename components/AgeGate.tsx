import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { MIN_AGE, checkAge } from '@/lib/ageCheck';
import { loadAgeSource } from '@/lib/ageSource';
import { AuthCancelled, deleteAccount } from '@/lib/auth';
import { confirmDestructive } from '@/lib/confirm';
import { SUPPORT_EMAIL, errorText } from '@/lib/copy';

// Only "too young" is kept, and only on the phone, so going offline doesn't get around it. The age itself never is.
const KEY = 'good-eats:too-young:v1';

/** Asks the phone for an age range each time the app starts, once `ready`, and closes the app to anyone under 13. */
export function AgeGate({ ready, children }: { ready: boolean; children: ReactNode }) {
  const styles = useStyles();
  const [tooYoung, setTooYoung] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    (async () => {
      const source = loadAgeSource();
      if (!source) return;
      const before = (await AsyncStorage.getItem(KEY).catch(() => null)) === '1';
      if (alive && before) setTooYoung(true);
      const verdict = await checkAge(source, Platform.OS);
      if (verdict === 'unknown') return;
      const now = verdict === 'too_young';
      if (alive) setTooYoung(now);
      await (now ? AsyncStorage.setItem(KEY, '1') : AsyncStorage.removeItem(KEY)).catch(() => undefined);
    })();
    return () => {
      alive = false;
    };
  }, [ready]);

  // The app stays mounted underneath: navigation breaks if its screens disappear while it redirects.
  return (
    <>
      {children}
      {tooYoung ? (
        <View accessibilityViewIsModal style={styles.cover}>
          <TooYoung />
        </View>
      ) : null}
    </>
  );
}

function TooYoung() {
  const styles = useStyles();
  const { user, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function remove() {
    if (!user) return;
    confirmDestructive('delete your account?', 'everything you posted is deleted for good.', 'delete', async () => {
      setBusy(true);
      setError(null);
      try {
        await deleteAccount(user);
        await signOut();
      } catch (err) {
        if (!(err instanceof AuthCancelled)) setError(errorText(err, 'could not delete your account.'));
      } finally {
        setBusy(false);
      }
    });
  }

  return (
    <Screen contentStyle={styles.content}>
      <View style={styles.words}>
        <Text style={styles.title}>good eats is for people {MIN_AGE} and up</Text>
        <Text style={styles.body}>
          your phone says you’re younger than that, so you can’t use good eats yet. if that’s wrong, fix your age in your
          phone’s account settings and open the app again.
        </Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <View style={styles.actions}>
        {user ? <Button label="delete my account" variant="danger" loading={busy} onPress={remove} /> : null}
        <Button
          label="contact support"
          variant="secondary"
          onPress={() =>
            Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => setError(`email us at ${SUPPORT_EMAIL}`))
          }
        />
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  cover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: c.bg,
  },
  content: {
    justifyContent: 'space-between',
  },
  words: {
    flex: 1,
    justifyContent: 'center',
    gap: space.md,
  },
  title: {
    ...type.display,
    color: c.text,
  },
  body: {
    ...type.body,
    color: c.textMuted,
  },
  error: {
    ...type.meta,
    color: c.danger,
  },
  actions: {
    gap: space.sm,
  },
}));
