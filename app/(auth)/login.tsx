import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { BrandMark } from '@/components/ui/BrandMark';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, spacing } from '@/constants/theme';
import { AuthCancelled, isNativeAppleAvailable, signInWithApple, signInWithGoogle } from '@/lib/auth';
import { buzz } from '@/lib/haptics';

type Provider = 'apple' | 'google';

const PLATES = ['🍜', '🥯', '🌮', '🍣', '🥗', '🍕'];

export default function LoginScreen() {
  const styles = useStyles();
  const { colors, scheme } = useTheme();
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
      <Animated.View entering={FadeInDown.duration(600)} style={styles.hero}>
        <View style={styles.plates}>
          {PLATES.map((p, i) => (
            <View key={p} style={[styles.plate, i % 2 === 1 && styles.plateOffset]}>
              <Text style={styles.plateEmoji}>{p}</Text>
            </View>
          ))}
        </View>
        <BrandMark size="hero" />
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(150).duration(600)} style={styles.actions}>
        {nativeApple ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={
              scheme === 'dark'
                ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
            }
            cornerRadius={radii.pill}
            style={styles.appleButton}
            onPress={() => run('apple')}
          />
        ) : (
          <ProviderButton
            label="Continue with Apple"
            icon={<Icon ios="apple.logo" md="phone_iphone" color={colors.bg} size={18} />}
            variant="solid"
            loading={busy === 'apple'}
            disabled={busy !== null}
            onPress={() => run('apple')}
          />
        )}

        <ProviderButton
          label="Continue with Google"
          icon={<Text style={styles.googleG}>G</Text>}
          variant="soft"
          loading={busy === 'google'}
          disabled={busy !== null}
          onPress={() => run('google')}
        />

        <ProviderButton
          label="Continue with phone"
          icon={<Icon ios="phone.fill" md="call" color={colors.text} size={18} />}
          variant="soft"
          disabled={busy !== null}
          onPress={() => router.push('/(auth)/phone')}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Text style={styles.footer}>post whenever you eat. your circle gets a ping.</Text>
      </Animated.View>
    </Screen>
  );
}

function ProviderButton({
  label,
  icon,
  onPress,
  loading,
  disabled,
  variant,
}: {
  label: string;
  icon: React.ReactNode;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant: 'solid' | 'soft';
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const solid = variant === 'solid';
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
        solid ? styles.providerSolid : styles.providerSoft,
        disabled && !loading && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={solid ? colors.bg : colors.text} />
      ) : (
        <View style={styles.providerInner}>
          {icon}
          <Text style={[styles.providerLabel, solid && styles.providerLabelSolid]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    justifyContent: 'space-between',
    paddingTop: spacing.xl,
  },
  hero: {
    gap: spacing.xl,
    paddingTop: spacing.lg,
  },
  plates: {
    flexDirection: 'row',
    gap: 10,
  },
  plate: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plateOffset: {
    marginTop: 14,
  },
  plateEmoji: {
    fontSize: 24,
  },
  actions: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  appleButton: {
    height: 54,
    width: '100%',
  },
  provider: {
    height: 54,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerSolid: {
    backgroundColor: c.text,
  },
  providerSoft: {
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border,
  },
  providerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  googleG: {
    fontFamily: fonts.heavy,
    fontSize: 18,
    color: '#4285F4',
  },
  providerLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.text,
    letterSpacing: -0.2,
  },
  providerLabelSolid: {
    color: c.bg,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
  error: {
    fontFamily: fonts.medium,
    color: c.danger,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  footer: {
    fontFamily: fonts.medium,
    color: c.textFaint,
    fontSize: 13,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
}));
