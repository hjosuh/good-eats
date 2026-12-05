import { useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme, type ThemePreference } from '@/contexts/ThemeContext';
import { fonts, motion, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { registerForPush, type PushStatus } from '@/lib/push';
import { supabase } from '@/lib/supabase';

const APPEARANCE: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function SettingsScreen() {
  const styles = useStyles();
  const { colors, preference, setPreference } = useTheme();
  const { profile, refreshProfile, signOut, user } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [saved, setSaved] = useState(false);
  const [push, setPush] = useState<PushStatus | null>(null);

  useEffect(() => setName(profile?.display_name ?? ''), [profile?.display_name]);
  useEffect(() => {
    if (Platform.OS !== 'web') registerForPush(false).then(setPush);
  }, []);

  async function saveName() {
    const next = name.trim() || profile?.username || '';
    if (!user || next === (profile?.display_name ?? '')) return;
    const { error } = await supabase.from('profiles').update({ display_name: next }).eq('id', user.id);
    if (error) {
      buzz.error();
      setName(profile?.display_name ?? '');
      return;
    }
    buzz.success();
    setSaved(true);
    setTimeout(() => setSaved(false), 1600);
    refreshProfile();
  }

  const pushLabel =
    push === 'enabled' ? 'On' : push === 'denied' ? 'Off' : push === 'unavailable' ? 'Unavailable' : '';

  return (
    <Screen scroll contentStyle={styles.content}>
      <View style={styles.topBar}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Back"
          pressedScale={0.9}
          onPress={() => router.back()}
          style={styles.backBtn}
        >
          <Icon ios="chevron.left" md="arrow_back" color={colors.text} size={18} />
        </PressableScale>
        <Text style={styles.title}>settings</Text>
        <View style={styles.spacerBtn} />
      </View>

      <Group label="account">
        <View style={styles.row}>
          <View style={styles.rowLead}>
            <View style={styles.iconBadge}>
              <Icon ios="at" md="alternate_email" color={colors.textMuted} size={15} />
            </View>
            <Text style={styles.rowLabel}>Username</Text>
          </View>
          <Text style={styles.rowValue}>@{profile?.username}</Text>
        </View>

        <View style={[styles.row, styles.divider]}>
          <View style={styles.rowLead}>
            <View style={styles.iconBadge}>
              <Icon ios="person.fill" md="person" color={colors.textMuted} size={15} />
            </View>
            <Text style={styles.rowLabel}>Display name</Text>
          </View>
          <View style={styles.nameWrap}>
            {saved ? (
              <Animated.View entering={FadeIn.duration(motion.exit)} exiting={FadeOut.duration(motion.exit)}>
                <Icon ios="checkmark" md="check" color={colors.accent} size={15} />
              </Animated.View>
            ) : null}
            <TextInput
              value={name}
              onChangeText={setName}
              onEndEditing={saveName}
              onSubmitEditing={saveName}
              returnKeyType="done"
              placeholder={profile?.username}
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.accent}
              style={styles.nameInput}
              accessibilityLabel="Display name"
            />
          </View>
        </View>
      </Group>

      <Group label="appearance">
        <View style={styles.appearanceBlock}>
          <View style={styles.rowLead}>
            <View style={styles.iconBadge}>
              <Icon ios="circle.lefthalf.filled" md="contrast" color={colors.textMuted} size={15} />
            </View>
            <Text style={styles.rowLabel}>Theme</Text>
          </View>
          <Segmented options={APPEARANCE} value={preference} onChange={setPreference} />
        </View>
      </Group>

      {Platform.OS !== 'web' ? (
        <Group label="notifications">
          {push === 'denied' ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Enable notifications"
              pressedScale={0.985}
              onPress={async () => {
                buzz.tick();
                setPush(await registerForPush(true));
              }}
              style={styles.row}
            >
              <View style={styles.rowLead}>
                <View style={styles.iconBadge}>
                  <Icon ios="bell.fill" md="notifications" color={colors.textMuted} size={15} />
                </View>
                <Text style={styles.rowLabel}>Push alerts</Text>
              </View>
              <Text style={styles.enableLink}>Enable</Text>
            </PressableScale>
          ) : (
            <View style={styles.row}>
              <View style={styles.rowLead}>
                <View style={styles.iconBadge}>
                  <Icon ios="bell.fill" md="notifications" color={colors.textMuted} size={15} />
                </View>
                <Text style={styles.rowLabel}>Push alerts</Text>
              </View>
              <Text style={[styles.rowValue, push === 'enabled' && styles.enabledText]}>{pushLabel}</Text>
            </View>
          )}
        </Group>
      ) : null}

      <View style={styles.footerGroup}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          pressedScale={0.98}
          onPress={async () => {
            buzz.tick();
            await signOut();
          }}
          style={styles.signOutBtn}
        >
          <Icon ios="rectangle.portrait.and.arrow.right" md="logout" color={colors.danger} size={17} />
          <Text style={styles.signOutText}>Sign out</Text>
        </PressableScale>
        <Text style={styles.version}>good eats</Text>
      </View>
    </Screen>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <Text style={styles.groupLabel}>{label}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    paddingTop: space.sm,
    gap: space.xl,
  },
  topBar: {
    paddingTop: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spacerBtn: {
    width: 38,
  },
  title: {
    ...type.title,
    fontSize: 20,
    color: c.text,
  },
  group: {
    gap: space.sm,
  },
  groupLabel: {
    ...type.label,
    color: c.textMuted,
    paddingLeft: 4,
  },
  card: {
    borderRadius: radii.lg,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    paddingHorizontal: space.lg,
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  rowLead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  iconBadge: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: c.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: c.text,
  },
  rowValue: {
    ...type.body,
    color: c.textMuted,
  },
  enabledText: {
    color: c.accent,
    fontFamily: fonts.semibold,
  },
  enableLink: {
    fontFamily: fonts.semibold,
    fontSize: 15,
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
    fontFamily: fonts.medium,
    fontSize: 15,
    color: c.text,
    paddingVertical: space.md,
  },
  appearanceBlock: {
    paddingVertical: space.lg,
    gap: space.md + 2,
  },
  footerGroup: {
    marginTop: space.sm,
    gap: space.lg,
    alignItems: 'center',
  },
  signOutBtn: {
    width: '100%',
    height: 54,
    borderRadius: radii.lg,
    backgroundColor: c.dangerSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  signOutText: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: c.danger,
  },
  version: {
    ...type.meta,
    color: c.textFaint,
  },
}));
