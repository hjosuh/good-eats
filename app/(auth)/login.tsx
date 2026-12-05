import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { BrandMark } from '@/components/ui/BrandMark';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { colors, fonts, spacing } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';

export default function LoginScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit() {
    setMessage(null);
    setLoading(true);
    try {
      if (!email.trim() || password.length < 6) {
        throw new Error('Use a valid email and a password with at least 6 characters.');
      }
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        buzz.success();
      } else {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        buzz.success();
        setMessage('Account created. If email confirmation is on, check your inbox.');
      }
    } catch (err) {
      buzz.error();
      setMessage(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen scroll contentStyle={styles.content}>
      <Animated.View entering={FadeInDown.duration(700)} style={styles.hero}>
        <BrandMark size="hero" />
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(120).duration(650)} style={styles.form}>
        <Text style={styles.kicker}>{mode === 'signin' ? 'Welcome back' : 'Join the table'}</Text>
        <TextField
          label="Email"
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@email.com"
        />
        <TextField
          label="Password"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          placeholder="••••••••"
        />
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <Button
          label={mode === 'signin' ? 'Sign in' : 'Create account'}
          onPress={submit}
          loading={loading}
        />
        <Button
          variant="ghost"
          label={mode === 'signin' ? 'Need an account? Sign up' : 'Have an account? Sign in'}
          onPress={() => {
            setMode(mode === 'signin' ? 'signup' : 'signin');
            setMessage(null);
          }}
        />
      </Animated.View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>Post your meal in a short daily window to unlock friends.</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    justifyContent: 'space-between',
    paddingTop: spacing.xxl,
    gap: spacing.xl,
  },
  hero: {
    paddingTop: spacing.xl,
  },
  form: {
    gap: spacing.md,
  },
  kicker: {
    fontFamily: fonts.displaySoft,
    color: colors.amber,
    fontSize: 28,
    marginBottom: 4,
  },
  message: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 14,
  },
  footer: {
    paddingBottom: spacing.lg,
  },
  footerText: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 13,
    lineHeight: 18,
  },
});
