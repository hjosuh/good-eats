import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors, fonts, radii, spacing } from '@/constants/theme';
import { sendPhoneCode, toE164, verifyPhoneCode } from '@/lib/auth';
import { buzz } from '@/lib/haptics';

const RESEND_SECONDS = 30;
const CODE_LENGTH = 6;

export default function PhoneScreen() {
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
        onPress={() => (step === 'code' ? setStep('number') : router.back())}
        hitSlop={12}
      >
        <Text style={styles.back}>‹ Back</Text>
      </Pressable>

      {step === 'number' ? (
        <Animated.View key="number" entering={FadeInRight} exiting={FadeOutLeft} style={styles.step}>
          <Text style={styles.title}>What’s your number?</Text>
          <Text style={styles.copy}>We’ll text you a code. No passwords, ever.</Text>
          <View style={styles.phoneRow}>
            <TextInput
              value={countryCode}
              onChangeText={(t) => setCountryCode('+' + t.replace(/\D/g, '').slice(0, 3))}
              keyboardType="phone-pad"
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
              placeholderTextColor={colors.creamMuted}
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
          <Text style={styles.title}>Enter the code</Text>
          <Text style={styles.copy}>Sent to {phone}</Text>
          <Pressable onPress={() => codeRef.current?.focus()} style={styles.codeRow}>
            {Array.from({ length: CODE_LENGTH }).map((_, i) => (
              <View
                key={i}
                style={[styles.codeCell, i === code.length && !busy && styles.codeCellActive]}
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
            variant="ghost"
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

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.lg,
    gap: spacing.xl,
  },
  back: {
    fontFamily: fonts.bodyMedium,
    color: colors.creamMuted,
    fontSize: 16,
  },
  step: {
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.displaySoft,
    color: colors.cream,
    fontSize: 34,
  },
  copy: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 15,
    marginBottom: spacing.sm,
  },
  phoneRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  input: {
    height: 56,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.charcoalSoft,
    paddingHorizontal: 16,
    color: colors.cream,
    fontFamily: fonts.bodyMedium,
    fontSize: 20,
  },
  cc: {
    width: 76,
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
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.charcoalSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeCellActive: {
    borderColor: colors.amber,
  },
  codeDigit: {
    fontFamily: fonts.display,
    color: colors.cream,
    fontSize: 26,
  },
  hiddenInput: {
    position: 'absolute',
    opacity: 0,
    height: 1,
    width: 1,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.danger,
  },
});
