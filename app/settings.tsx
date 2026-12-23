import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, Share, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { NotificationSettings } from '@/components/NotificationSettings';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { Toggle } from '@/components/ui/Toggle';
import { useAuth } from '@/contexts/AuthContext';
import { songPreviewsSupported, useSongPreview } from '@/contexts/SongPreviewContext';
import { makeStyles, useTheme, type ThemePreference } from '@/contexts/ThemeContext';
import { fonts, motion, radii, space, type } from '@/constants/theme';
import { versionLine } from '@/lib/appVersion';
import { AuthCancelled, deleteAccount } from '@/lib/auth';
import { SUPPORT_EMAIL, errorText } from '@/lib/copy';
import { buzz, hapticsSupported, useHapticsSetting } from '@/lib/haptics';
import { inviteMessage } from '@/lib/invite';
import { PRIVACY_URL, TERMS_URL, openLegal } from '@/lib/legal';
import { isAppAdmin } from '@/lib/recs';
import { blockedFoodies, unblockFoodie } from '@/lib/safety';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

const APPEARANCE: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'system' },
  { value: 'light', label: 'light' },
  { value: 'dark', label: 'dark' },
];

// Null outside installed builds, such as in development and on the web.
const VERSION = versionLine(Constants.expoConfig?.version, Updates.createdAt);

export default function SettingsScreen() {
  const styles = useStyles();
  const { colors, preference, setPreference } = useTheme();
  const { profile, patchProfile, signOut, user } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [nameFocused, setNameFocused] = useState(false);
  const [saved, setSaved] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const { muted, setMuted } = useSongPreview();
  const [haptics, setHaptics] = useHapticsSetting();
  const nameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [blocked, setBlocked] = useState<Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url'>[] | null>(
    null
  );
  const [unblocking, setUnblocking] = useState<string | null>(null);
  const [safetyError, setSafetyError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [admin, setAdmin] = useState(false);
  const [supportError, setSupportError] = useState<string | null>(null);

  useEffect(() => {
    isAppAdmin().then(setAdmin, () => setAdmin(false));
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      blockedFoodies(user.id)
        .then(setBlocked)
        .catch((err) => setSafetyError(errorText(err, 'could not load blocked foodies.')));
    }, [user])
  );

  async function unblock(id: string) {
    if (!user || unblocking) return;
    setUnblocking(id);
    setSafetyError(null);
    try {
      await unblockFoodie(user.id, id);
      buzz.success();
      setBlocked((list) => list?.filter((p) => p.id !== id) ?? list);
    } catch (err) {
      buzz.error();
      setSafetyError(errorText(err, 'could not unblock them.'));
    } finally {
      setUnblocking(null);
    }
  }

  function openDelete() {
    if (!user || deleting) return;
    buzz.tick();
    setDeleteError(null);
    setDeleteOpen(true);
  }

  async function runDelete() {
    if (!user || deleting) return;
    buzz.tick();
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteAccount(user);
      buzz.success();
      setDeleteOpen(false);
      await signOut();
    } catch (err) {
      if (!(err instanceof AuthCancelled)) {
        buzz.error();
        setDeleteError(errorText(err, 'could not delete your account. please try again.'));
      }
    } finally {
      setDeleting(false);
    }
  }

  function contactSupport() {
    // A phone with no mail app set up can't open this, so show the address to use instead.
    Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('good eats support')}`).then(
      () => setSupportError(null),
      () => setSupportError(`email us at ${SUPPORT_EMAIL}`)
    );
  }

  const signedInWithApple = Platform.OS === 'ios' && (user?.app_metadata?.providers ?? []).includes('apple');

  useEffect(() => setName(profile?.display_name ?? ''), [profile?.display_name]);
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
          <NotificationSettings />
        </Group>
      ) : null}

      {songPreviewsSupported ? (
        <Group label="sound">
          <View style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.rowLabel}>song previews</Text>
              <Text style={styles.rowHint}>
                plays a post's song while you look at it. you can also tap the speaker on any post.
              </Text>
            </View>
            <Toggle label="song previews" value={!muted} onValueChange={(on) => setMuted(!on)} />
          </View>
        </Group>
      ) : null}

      {hapticsSupported ? (
        <Group label="touch">
          <View style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.rowLabel}>haptics</Text>
              <Text style={styles.rowHint}>small taps you can feel when you post, react, rate and nudge.</Text>
            </View>
            <Toggle
              label="haptics"
              value={haptics}
              onValueChange={(on) => {
                setHaptics(on);
                if (on) buzz.pop();
              }}
            />
          </View>
        </Group>
      ) : null}

      <Group label="blocked foodies">
        {blocked === null ? (
          <View style={styles.row}>
            <ActivityIndicator color={colors.textFaint} />
          </View>
        ) : blocked.length === 0 ? (
          <View style={styles.row}>
            <Text style={styles.rowValue}>no one. block someone from their profile or any post.</Text>
          </View>
        ) : (
          blocked.map((p) => {
            const who = (p.display_name || p.username).toLowerCase();
            return (
              <View key={p.id} style={styles.row}>
                <View style={styles.blockedWho}>
                  <Avatar name={who} path={p.avatar_url} size={28} />
                  <Text style={styles.rowLabel} numberOfLines={1}>
                    {who}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`unblock ${who}`}
                  disabled={!!unblocking}
                  hitSlop={8}
                  onPress={() => unblock(p.id)}
                  style={({ pressed }) => pressed && styles.rowPressed}
                >
                  {unblocking === p.id ? (
                    <ActivityIndicator color={colors.textFaint} />
                  ) : (
                    <Text style={styles.enableLink}>unblock</Text>
                  )}
                </Pressable>
              </View>
            );
          })
        )}
        {safetyError ? <Text style={styles.error}>{safetyError}</Text> : null}
      </Group>

      <Group label="help">
        <ActionRow
          label="how to use good eats"
          icon={['questionmark.circle', 'help']}
          onPress={() => router.push('/tutorial')}
        />
        <ActionRow
          label="invite friends"
          icon={['square.and.arrow.up', 'share']}
          onPress={() =>
            Share.share({ message: inviteMessage(profile?.username) }).catch(() => buzz.error())
          }
        />
        <ActionRow label="contact support" icon={['envelope', 'mail']} onPress={contactSupport} />
        {supportError ? (
          <Text accessibilityRole="alert" selectable style={styles.error}>
            {supportError}
          </Text>
        ) : null}
      </Group>

      {admin ? (
        <Group label="admin">
          <ActionRow label="reports queue" icon={['flag', 'flag']} onPress={() => router.push('/admin')} />
        </Group>
      ) : null}

      <Group label="legal">
        <LinkRow label="privacy policy" url={PRIVACY_URL} />
        <LinkRow label="terms of service" url={TERMS_URL} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="delete account"
          onPress={openDelete}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          <Text style={styles.deleteText}>delete account</Text>
          <Icon ios="trash" md="delete" color={colors.danger} size={14} />
        </Pressable>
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
        <Text style={styles.version}>{VERSION}</Text>
      </View>

      <Sheet open={deleteOpen} onClose={() => !deleting && setDeleteOpen(false)}>
        <View style={styles.deleteHead}>
          <Icon ios="exclamationmark.triangle.fill" md="warning" color={colors.danger} size={22} />
          <Text style={styles.deleteTitle}>delete your account?</Text>
        </View>
        <Text style={styles.deleteBody}>
          are you sure? all of your data will be permanently deleted: your profile and @{profile?.username}, every plate
          and selfie, your reactions, comments, reviews, ratings and lists, and your foodies. it can't be recovered or
          undone.
        </Text>
        {signedInWithApple ? (
          <Text style={styles.deleteBody}>apple will ask you to confirm it's you, then we'll unlink good eats from your apple id.</Text>
        ) : null}
        {deleteError ? (
          <Text accessibilityRole="alert" style={styles.deleteError}>
            {deleteError}
          </Text>
        ) : null}
        <View style={styles.deleteActions}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="yes, delete my account"
            disabled={deleting}
            onPress={runDelete}
            style={[styles.deleteConfirm, deleting && styles.deleteConfirmBusy]}
          >
            {deleting ? (
              <View style={styles.deleteBusy}>
                <ActivityIndicator color="#FFFFFF" />
                <Text style={styles.deleteConfirmText}>deleting everything…</Text>
              </View>
            ) : (
              <Text style={styles.deleteConfirmText}>yes, delete my account</Text>
            )}
          </PressableScale>
          <Button
            label="keep my account"
            variant="secondary"
            disabled={deleting}
            onPress={() => setDeleteOpen(false)}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function ActionRow({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: [React.ComponentProps<typeof Icon>['ios'], React.ComponentProps<typeof Icon>['md']];
  onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        buzz.tick();
        onPress();
      }}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <Text style={styles.rowLabel}>{label}</Text>
      <Icon ios={icon[0]} md={icon[1]} color={colors.textFaint} size={15} />
    </Pressable>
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
  enableLink: {
    fontFamily: fonts.semibold,
    fontSize: 15.5,
    color: c.accent,
  },
  rowText: {
    flex: 1,
    gap: 2,
    paddingVertical: space.sm,
  },
  rowHint: {
    ...type.meta,
    fontFamily: fonts.regular,
    color: c.textMuted,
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
  deleteText: {
    fontFamily: fonts.medium,
    fontSize: 16,
    letterSpacing: -0.2,
    color: c.danger,
  },
  deleteHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  deleteTitle: {
    ...type.title,
    color: c.text,
  },
  deleteBody: {
    ...type.body,
    color: c.textMuted,
    marginTop: space.md,
  },
  deleteError: {
    ...type.meta,
    color: c.danger,
    marginTop: space.md,
  },
  deleteActions: {
    gap: space.sm,
    marginTop: space.xl,
  },
  deleteConfirm: {
    height: 52,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.danger,
  },
  deleteConfirmBusy: {
    opacity: 0.75,
  },
  deleteBusy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  deleteConfirmText: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    letterSpacing: -0.2,
    color: '#FFFFFF',
  },
  blockedWho: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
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
