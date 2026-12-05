import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { BrandMark } from '@/components/ui/BrandMark';
import { Screen } from '@/components/ui/Screen';
import { colors, fonts, radii, spacing } from '@/constants/theme';
import { AuthCancelled, isNativeAppleAvailable, signInWithApple, signInWithGoogle } from '@/lib/auth';
import { buzz } from '@/lib/haptics';

type Provider = 'apple' | 'google';

export default function LoginScreen() {
  const [nativeApple, setNativeApple] = useState(false);
  const [busy, setBusy] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    isNativeAppleAvailable().then(setNativeApple);
  }, []);

  async function run(provider: Provider) {
    setError(null);
    setBusy(provider);
    try {
      await (provider === 'apple' ? signInWithApple() : signInWithGoogle());
      buzz.success();
    } catch (err) {
      if (err instanceof AuthCancelled) return;
      buzz.error();
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen contentStyle={styles.content}>
      <Animated.View entering={FadeInDown.duration(700)} style={styles.hero}>
        <BrandMark size="hero" />
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(150).duration(650)} style={styles.actions}>
        {nativeApple ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={radii.md}
            style={styles.appleButton}
            onPress={() => run('apple')}
          />
        ) : (
          <ProviderButton
            label="Continue with Apple"
            loading={busy === 'apple'}
            disabled={busy !== null}
            onPress={() => run('apple')}
          />
        )}

        <ProviderButton
          label="Continue with Google"
          glyph="G"
          loading={busy === 'google'}
          disabled={busy !== null}
          onPress={() => run('google')}
        />

        <ProviderButton
          label="Continue with phone"
          glyph="#"
          variant="outline"
          disabled={busy !== null}
          onPress={() => router.push('/(auth)/phone')}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Animated.View>

      <Text style={styles.footer}>
        Post your meal in a short daily window to unlock what your friends are eating.
      </Text>
    </Screen>
  );
}

function ProviderButton({
  label,
  glyph,
  onPress,
  loading,
  disabled,
  variant = 'solid',
}: {
  label: string;
  glyph?: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'solid' | 'outline';
}) {
  const outline = variant === 'outline';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        buzz.select();
        onPress();
      }}
      style={({ pressed }) => [
        styles.provider,
        outline ? styles.providerOutline : styles.providerSolid,
        disabled && !loading && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={outline ? colors.cream : colors.charcoal} />
      ) : (
        <View style={styles.providerInner}>
          {glyph ? <Text style={[styles.glyph, outline && styles.textOutline]}>{glyph}</Text> : null}
          <Text style={[styles.providerLabel, outline && styles.textOutline]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: {
    justifyContent: 'space-between',
    paddingTop: spacing.xxl * 1.5,
  },
  hero: {
    paddingTop: spacing.xl,
  },
  actions: {
    gap: spacing.sm,
  },
  appleButton: {
    height: 54,
    width: '100%',
  },
  provider: {
    height: 54,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerSolid: {
    backgroundColor: colors.cream,
  },
  providerOutline: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.charcoalElevated,
  },
  providerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  glyph: {
    fontFamily: fonts.bodyBold,
    fontSize: 18,
    color: colors.charcoal,
  },
  providerLabel: {
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    color: colors.charcoal,
  },
  textOutline: {
    color: colors.cream,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.danger,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  footer: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    paddingBottom: spacing.lg,
  },
});
