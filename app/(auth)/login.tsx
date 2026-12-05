import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { BrandMark } from '@/components/ui/BrandMark';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, space, type } from '@/constants/theme';
import { AuthCancelled, isNativeAppleAvailable, signInWithApple, signInWithGoogle } from '@/lib/auth';
import { buzz } from '@/lib/haptics';

type Provider = 'apple' | 'google';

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
      <Animated.View entering={FadeIn.duration(500)} style={styles.hero}>
        <BrandMark size={48} />
        <Text style={styles.tagline}>what your friends are eating, right now.</Text>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(120).duration(400)} style={styles.actions}>
        {nativeApple ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={
              scheme === 'dark'
                ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
            }
            cornerRadius={radii.pill}
            style={styles.apple}
            onPress={() => run('apple')}
          />
        ) : (
          <Provider
            label="Continue with Apple"
            solid
            loading={busy === 'apple'}
            disabled={busy !== null}
            onPress={() => run('apple')}
            icon={Platform.OS === 'ios' ? <Icon ios="apple.logo" md="call" color={colors.bg} size={18} /> : null}
          />
        )}
        <Provider
          label="Continue with Google"
          loading={busy === 'google'}
          disabled={busy !== null}
          onPress={() => run('google')}
          icon={<Text style={styles.g}>G</Text>}
        />
        <Provider
          label="Continue with phone"
          disabled={busy !== null}
          onPress={() => router.push('/(auth)/phone')}
          icon={<Icon ios="phone.fill" md="call" color={colors.text} size={16} />}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Animated.View>
    </Screen>
  );
}

function Provider({
  label,
  icon,
  solid,
  loading,
  disabled,
  onPress,
}: {
  label: string;
  icon?: ReactNode;
  solid?: boolean;
  loading?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.provider, solid ? styles.solid : styles.soft, disabled && !loading && styles.dim]}
    >
      {loading ? (
        <ActivityIndicator color={solid ? colors.bg : colors.text} />
      ) : (
        <View style={styles.providerInner}>
          {icon}
          <Text style={[styles.providerLabel, solid && { color: colors.bg }]}>{label}</Text>
        </View>
      )}
    </PressableScale>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    justifyContent: 'space-between',
    paddingBottom: space.xl,
  },
  hero: {
    flex: 1,
    justifyContent: 'center',
    gap: space.md,
  },
  tagline: {
    ...type.body,
    fontSize: 17,
    color: c.textMuted,
  },
  actions: {
    gap: space.sm + 2,
  },
  apple: {
    height: 52,
    width: '100%',
  },
  provider: {
    height: 52,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  solid: {
    backgroundColor: c.text,
  },
  soft: {
    backgroundColor: c.fill,
  },
  dim: {
    opacity: 0.5,
  },
  providerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  g: {
    fontFamily: fonts.heavy,
    fontSize: 17,
    color: c.text,
  },
  providerLabel: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: c.text,
  },
  error: {
    ...type.meta,
    color: c.danger,
    textAlign: 'center',
    marginTop: space.xs,
  },
}));
