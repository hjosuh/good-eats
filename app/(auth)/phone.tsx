import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, motion, radii, space, type } from '@/constants/theme';
import { sendPhoneCode, verifyPhoneCode } from '@/lib/auth';
import { buzz } from '@/lib/haptics';
import { errorText } from '@/lib/copy';
import { toE164 } from '@/lib/phoneNumbers';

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
      setPhone(target);
      setStep('code');
      setResendIn(RESEND_SECONDS);
      setTimeout(() => codeRef.current?.focus(), 300);
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not send the code.'));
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
      setError(errorText(err, 'that code didn’t work.'));
    } finally {
      setBusy(false);
    }
  }

  function submitNumber() {
    const e164 = toE164(countryCode, number);
    if (!e164) {
      setError('enter your full number.');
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
        accessibilityLabel="back"
        hitSlop={12}
        onPress={() => (step === 'code' ? setStep('number') : router.back())}
        style={styles.back}
      >
        <Icon ios="chevron.left" md="arrow_back" color={colors.text} size={20} />
      </Pressable>

      {step === 'number' ? (
        <Animated.View key="number" entering={FadeIn.duration(motion.enter)} exiting={FadeOut.duration(motion.exit)} style={styles.step}>
          <Text style={styles.title}>your number</Text>
          <Text style={styles.copy}>we’ll text you a code.</Text>
          <View style={styles.phoneRow}>
            <TextInput
              value={countryCode}
              onChangeText={(t) => setCountryCode('+' + t.replace(/\D/g, '').slice(0, 3))}
              keyboardType="phone-pad"
              selectionColor={colors.accent}
              style={[styles.input, styles.cc]}
              accessibilityLabel="country code"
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
              onSubmitEditing={submitNumber}
              accessibilityLabel="phone number"
            />
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.spacer} />
          <Button label="continue" onPress={submitNumber} loading={busy} disabled={!number.trim()} />
        </Animated.View>
      ) : (
        <Animated.View key="code" entering={FadeIn.duration(motion.enter)} exiting={FadeOut.duration(motion.exit)} style={styles.step}>
          <Text style={styles.title}>enter the code</Text>
          <Text style={styles.copy}>sent to {phone}</Text>
          <Pressable onPress={() => codeRef.current?.focus()} style={styles.codeRow}>
            {Array.from({ length: CODE_LENGTH }).map((_, i) => (
              <View key={i} style={[styles.cell, i === code.length && !busy && styles.cellActive]}>
                <Text style={styles.digit}>{code[i] ?? ''}</Text>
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
            style={styles.hidden}
            editable={!busy}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button
            variant="plain"
            size="sm"
            label={resendIn > 0 ? `resend in ${resendIn}s` : 'resend code'}
            disabled={resendIn > 0 || busy}
            onPress={() => phone && send(phone)}
            style={styles.resend}
          />
        </Animated.View>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.sm,
  },
  back: {
    width: 32,
    height: 40,
    justifyContent: 'center',
  },
  step: {
    flex: 1,
    gap: space.md,
    paddingTop: space.xl,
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
  phoneRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  input: {
    height: 56,
    borderRadius: radii.md,
    backgroundColor: c.fill,
    paddingHorizontal: 16,
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 20,
  },
  cc: {
    width: 76,
    textAlign: 'center',
  },
  number: {
    flex: 1,
    minWidth: 0,
  },
  codeRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  cell: {
    flex: 1,
    maxWidth: 56,
    height: 58,
    borderRadius: radii.md,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  cellActive: {
    borderColor: c.accent,
  },
  digit: {
    fontFamily: fonts.bold,
    color: c.text,
    fontSize: 24,
  },
  hidden: {
    position: 'absolute',
    opacity: 0,
    height: 1,
    width: 1,
  },
  resend: {
    alignSelf: 'flex-start',
    paddingHorizontal: 0,
  },
  spacer: {
    flex: 1,
  },
  error: {
    ...type.meta,
    color: c.danger,
  },
}));

