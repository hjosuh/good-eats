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
import { errorText } from '@/lib/copy';
import { PRIVACY_URL, TERMS_URL, openLegal } from '@/lib/legal';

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
      setError(errorText(err, 'sign-in failed.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen contentStyle={styles.content}>
      <Animated.View entering={FadeIn.duration(500)} style={styles.hero}>
        <BrandMark size={48} />
        <Text style={styles.tagline}>what your foodies are eating, right now.</Text>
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
        ) : Platform.OS !== 'android' ? (
          <Provider
            label="continue with apple"
            solid
            loading={busy === 'apple'}
            disabled={busy !== null}
            onPress={() => run('apple')}
            icon={Platform.OS === 'ios' ? <Icon ios="apple.logo" md="call" color={colors.bg} size={18} /> : null}
          />
        ) : null}
        <Provider
          label="continue with google"
          loading={busy === 'google'}
          disabled={busy !== null}
          onPress={() => run('google')}
          icon={<Text style={styles.g}>G</Text>}
        />
        <Provider
          label="continue with phone"
          disabled={busy !== null}
          onPress={() => router.push('/(auth)/phone')}
          icon={<Icon ios="phone.fill" md="call" color={colors.text} size={16} />}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Text style={styles.legal}>
          by continuing, you agree to our{' '}
          <Text accessibilityRole="link" style={styles.legalLink} onPress={() => openLegal(TERMS_URL)}>
            terms of service
          </Text>{' '}
          and{' '}
          <Text accessibilityRole="link" style={styles.legalLink} onPress={() => openLegal(PRIVACY_URL)}>
            privacy policy
          </Text>
          .
        </Text>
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
  legal: {
    ...type.meta,
    fontFamily: fonts.regular,
    lineHeight: 19,
    color: c.textFaint,
    textAlign: 'center',
    marginTop: space.sm,
  },
  legalLink: {
    fontFamily: fonts.medium,
    color: c.textMuted,
    textDecorationLine: 'underline',
  },
}));
