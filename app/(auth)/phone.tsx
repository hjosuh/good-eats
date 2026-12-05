import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, spacing, type } from '@/constants/theme';
import { sendPhoneCode, toE164, verifyPhoneCode } from '@/lib/auth';
import { buzz } from '@/lib/haptics';

const RESEND_SECONDS = 30;
const CODE_LENGTH = 6;

export default function PhoneScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const [step, setStep] = useState<'number' | 'code'>('number');
  const [countryCode, setCountryCode] = useState('+1');
  const [number, setNumber] = useState('');
  const [phone, setPhone] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const codeRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  async function send(target: string) {
    setError(null);
    setBusy(true);
    try {
      await sendPhoneCode(target);
      buzz.success();
      setPhone(target);
      setStep('code');
      setResendIn(RESEND_SECONDS);
      setTimeout(() => codeRef.current?.focus(), 350);
    } catch (err) {
      buzz.error();
      setError(err instanceof Error ? err.message : 'Could not send the code.');
    } finally {
      setBusy(false);
    }
  }

  async function verify(token: string) {
    if (!phone) return;
    setError(null);
    setBusy(true);
    try {
      await verifyPhoneCode(phone, token);
      buzz.success();
    } catch (err) {
      buzz.error();
      setCode('');
      setError(err instanceof Error ? err.message : 'That code did not work.');
    } finally {
      setBusy(false);
    }
  }

  function onSubmitNumber() {
    const e164 = toE164(countryCode, number);
    if (!e164) {
      buzz.error();
      setError('Enter your full phone number.');
      return;
    }
    send(e164);
  }

  function onChangeCode(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    if (digits.length === CODE_LENGTH) verify(digits);
  }

  return (
    <Screen contentStyle={styles.content}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => (step === 'code' ? setStep('number') : router.back())}
        hitSlop={12}
        style={styles.back}
      >
        <Icon ios="chevron.left" md="arrow_back" color={colors.text} size={18} />
      </Pressable>

      {step === 'number' ? (
        <Animated.View key="number" entering={FadeInRight} exiting={FadeOutLeft} style={styles.step}>
          <Text style={styles.title}>what’s your number?</Text>
          <Text style={styles.copy}>we’ll text you a code. no passwords, ever.</Text>
          <View style={styles.phoneRow}>
            <TextInput
              value={countryCode}
              onChangeText={(t) => setCountryCode('+' + t.replace(/\D/g, '').slice(0, 3))}
              keyboardType="phone-pad"
              selectionColor={colors.accent}
              style={[styles.input, styles.cc]}
              accessibilityLabel="Country code"
            />
            <TextInput
              value={number}
              onChangeText={setNumber}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
              placeholder="555 123 4567"
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.accent}
              style={[styles.input, styles.number]}
              autoFocus
              onSubmitEditing={onSubmitNumber}
              accessibilityLabel="Phone number"
            />
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button label="Send code" onPress={onSubmitNumber} loading={busy} />
        </Animated.View>
      ) : (
        <Animated.View key="code" entering={FadeInRight} exiting={FadeOutLeft} style={styles.step}>
          <Text style={styles.title}>enter the code</Text>
          <Text style={styles.copy}>sent to {phone}</Text>
          <Pressable onPress={() => codeRef.current?.focus()} style={styles.codeRow}>
            {Array.from({ length: CODE_LENGTH }).map((_, i) => (
              <View
                key={i}
                style={[
                  styles.codeCell,
                  !!code[i] && styles.codeCellFilled,
                  i === code.length && !busy && styles.codeCellActive,
                ]}
              >
                <Text style={styles.codeDigit}>{code[i] ?? ''}</Text>
              </View>
            ))}
          </Pressable>
          <TextInput
            ref={codeRef}
            value={code}
            onChangeText={onChangeCode}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="sms-otp"
            maxLength={CODE_LENGTH}
            style={styles.hiddenInput}
            editable={!busy}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button
            variant="secondary"
            label={resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
            disabled={resendIn > 0 || busy}
            loading={busy && code.length === CODE_LENGTH}
            onPress={() => phone && send(phone)}
          />
        </Animated.View>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: spacing.md,
    gap: spacing.xl,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  step: {
    gap: spacing.md,
  },
  title: {
    ...type.title,
    color: c.text,
  },
  copy: {
    ...type.body,
    color: c.textMuted,
    marginBottom: spacing.sm,
  },
  phoneRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  input: {
    height: 58,
    borderRadius: radii.md,
    backgroundColor: c.surfaceAlt,
    paddingHorizontal: 16,
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 20,
  },
  cc: {
    width: 78,
    textAlign: 'center',
  },
  number: {
    flex: 1,
  },
  codeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  codeCell: {
    width: 48,
    height: 60,
    borderRadius: radii.sm,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: c.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeCellFilled: {
    backgroundColor: c.surface,
    borderColor: c.border,
  },
  codeCellActive: {
    borderColor: c.accent,
    backgroundColor: c.surface,
  },
  codeDigit: {
    fontFamily: fonts.heavy,
    color: c.text,
    fontSize: 26,
  },
  hiddenInput: {
    position: 'absolute',
    opacity: 0,
    height: 1,
    width: 1,
  },
  error: {
    fontFamily: fonts.medium,
    color: c.danger,
  },
}));
