import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme, type ThemePreference } from '@/contexts/ThemeContext';
import { fonts, motion, space, type } from '@/constants/theme';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { DELETE_ACCOUNT_URL, PRIVACY_URL, TERMS_URL, openLegal } from '@/lib/legal';
import { registerForPush, type PushStatus } from '@/lib/push';
import { supabase } from '@/lib/supabase';

const APPEARANCE: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'system' },
  { value: 'light', label: 'light' },
  { value: 'dark', label: 'dark' },
];

const VERSION = Constants.expoConfig?.version;

export default function SettingsScreen() {
  const styles = useStyles();
  const { colors, preference, setPreference } = useTheme();
  const { profile, patchProfile, signOut, user } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [nameFocused, setNameFocused] = useState(false);
  const [saved, setSaved] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [push, setPush] = useState<PushStatus | null>(null);
  const nameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setName(profile?.display_name ?? ''), [profile?.display_name]);
  useEffect(() => {
    if (Platform.OS !== 'web') registerForPush(false).then(setPush);
  }, []);
  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    },
    []
  );

  async function saveName() {
    setNameFocused(false);
    const previous = profile?.display_name ?? null;
    const next = name.trim() || profile?.username || '';
    if (!user || next === (previous ?? '')) {
      setName(previous ?? '');
      return;
    }

    // Show the new name everywhere right away; roll back only if the server says no.
    setName(next);
    setNameError(null);
    patchProfile({ display_name: next });
    buzz.success();
    setSaved(true);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), 1600);

    const { error } = await supabase.from('profiles').update({ display_name: next }).eq('id', user.id);
    if (error) {
      patchProfile({ display_name: previous });
      setName(previous ?? '');
      setSaved(false);
      buzz.error();
      setNameError(errorText(error, 'could not save your name.'));
    }
  }

  const pushLabel =
    push === 'enabled' ? 'on' : push === 'denied' ? 'off' : push === 'unavailable' ? 'unavailable' : '';

  return (
    <Screen scroll contentStyle={styles.content}>
      <View style={styles.header}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="back"
          hitSlop={12}
          pressedScale={0.88}
          onPress={() => router.back()}
          style={styles.backBtn}
        >
          <Icon ios="chevron.left" md="arrow_back" color={colors.text} size={20} />
        </PressableScale>
        <Text style={styles.title}>settings</Text>
      </View>

      <Group label="account">
        <View style={styles.row}>
          <Text style={styles.rowLabel}>username</Text>
          <Text style={styles.rowValue} numberOfLines={1}>
            @{profile?.username}
          </Text>
        </View>

        <Pressable
          accessibilityRole="none"
          onPress={() => nameRef.current?.focus()}
          style={styles.row}
        >
          <Text style={styles.rowLabel}>display name</Text>
          <View style={styles.nameWrap}>
            <TextInput
              ref={nameRef}
              value={name}
              onChangeText={setName}
              onFocus={() => setNameFocused(true)}
              onEndEditing={saveName}
              returnKeyType="done"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={40}
              placeholder={profile?.username}
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.accent}
              style={[styles.nameInput, nameFocused && styles.nameInputFocused]}
              accessibilityLabel="display name"
            />
            <View style={styles.nameMark}>
              {saved ? (
                <Animated.View entering={FadeIn.duration(motion.exit)} exiting={FadeOut.duration(motion.exit)}>
                  <Icon ios="checkmark" md="check" color={colors.accent} size={14} />
                </Animated.View>
              ) : nameFocused ? null : (
                <Icon ios="pencil" md="edit" color={colors.textFaint} size={13} />
              )}
            </View>
          </View>
        </Pressable>
        {nameError ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {nameError}
          </Text>
        ) : null}
      </Group>

      <Group label="appearance">
        <View style={styles.segmentWrap}>
          <Segmented options={APPEARANCE} value={preference} onChange={setPreference} />
        </View>
      </Group>

      {Platform.OS !== 'web' ? (
        <Group label="notifications">
          {push === 'denied' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="enable notifications"
              onPress={async () => {
                buzz.tick();
                setPush(await registerForPush(true));
              }}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <Text style={styles.rowLabel}>push alerts</Text>
              <Text style={styles.enableLink}>turn on</Text>
            </Pressable>
          ) : (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>push alerts</Text>
              <Text style={[styles.rowValue, push === 'enabled' && styles.enabledText]}>{pushLabel}</Text>
            </View>
          )}
        </Group>
      ) : null}

      <Group label="legal">
        <LinkRow label="privacy policy" url={PRIVACY_URL} />
        <LinkRow label="terms of service" url={TERMS_URL} />
        <LinkRow label="request account deletion" url={DELETE_ACCOUNT_URL} />
      </Group>

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="sign out"
          onPress={async () => {
            buzz.tick();
            await signOut();
          }}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          <Text style={styles.signOutText}>sign out</Text>
        </Pressable>
        <Text style={styles.version}>good eats{VERSION ? ` ${VERSION}` : ''}</Text>
      </View>
    </Screen>
  );
}

function LinkRow({ label, url }: { label: string; url: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => {
        buzz.tick();
        openLegal(url);
      }}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <Text style={styles.rowLabel}>{label}</Text>
      <Icon ios="arrow.up.right" md="north_east" color={colors.textFaint} size={13} />
    </Pressable>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <Text style={styles.groupLabel}>{label}</Text>
      {children}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.sm,
    paddingBottom: space.xxl,
    gap: space.xxl - 4,
  },
  header: {
    gap: space.lg,
  },
  backBtn: {
    width: 36,
    height: 36,
    marginLeft: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...type.display,
    color: c.text,
  },
  group: {
    gap: 2,
  },
  groupLabel: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    letterSpacing: 0.2,
    color: c.textFaint,
    marginBottom: space.xs,
  },
  row: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.lg,
  },
  rowPressed: {
    opacity: 0.55,
  },
  rowLabel: {
    fontFamily: fonts.medium,
    fontSize: 16,
    letterSpacing: -0.2,
    color: c.text,
  },
  rowValue: {
    flexShrink: 1,
    fontFamily: fonts.regular,
    fontSize: 15.5,
    color: c.textMuted,
  },
  enabledText: {
    color: c.accent,
    fontFamily: fonts.medium,
  },
  enableLink: {
    fontFamily: fonts.semibold,
    fontSize: 15.5,
    color: c.accent,
  },
  nameWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.sm,
  },
  nameInput: {
    flex: 1,
    textAlign: 'right',
    fontFamily: fonts.regular,
    fontSize: 15.5,
    color: c.textMuted,
    paddingVertical: space.md,
  },
  nameInputFocused: {
    color: c.text,
  },
  nameMark: {
    width: 14,
    alignItems: 'center',
  },
  segmentWrap: {
    paddingTop: space.sm,
  },
  footer: {
    gap: space.xl,
  },
  signOutText: {
    fontFamily: fonts.medium,
    fontSize: 16,
    letterSpacing: -0.2,
    color: c.danger,
  },
  version: {
    ...type.meta,
    fontFamily: fonts.regular,
    color: c.textFaint,
    textAlign: 'center',
  },
  error: {
    ...type.meta,
    color: c.danger,
    paddingBottom: space.xs,
  },
}));
