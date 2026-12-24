import { useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { ErrorLine, StackHeader } from '@/components/recs/kit';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { motion, space, type } from '@/constants/theme';
import { clearAvatar, setAvatar } from '@/lib/avatars';
import { errorText } from '@/lib/copy';
import { buzz } from '@/lib/haptics';
import { homeRoute, setWelcoming } from '@/lib/invite';
import { pickProfilePhoto, type PhotoSource } from '@/lib/pickProfilePhoto';

const SOURCES = [
  { source: 'camera', label: 'take a photo', ios: 'camera', md: 'photo_camera' },
  { source: 'library', label: 'choose from library', ios: 'photo.on.rectangle', md: 'photo_library' },
] as const;

/** Add, preview and replace your profile photo. Also the step after picking a username in sign-up (`welcome`). */
export default function ProfilePhotoScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const window = useWindowDimensions();
  const { user, profile, loading, patchProfile } = useAuth();
  const welcome = useLocalSearchParams<{ welcome?: string }>().welcome === '1';
  // Chosen but not uploaded yet, so they can look at it and swap it first.
  const [picked, setPicked] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<PhotoSource | null>(null);

  if (!loading && !user) return <Redirect href="/(auth)/login" />;

  const path = profile?.avatar_url ?? null;
  const name = profile?.display_name || profile?.username || '?';
  const hasPhoto = Boolean(picked || path);
  const size = Math.round(Math.min(window.width * 0.64, window.height * 0.34, 300));

  function leave() {
    if (welcome) {
      // Contacts can only be checked on a phone.
      setWelcoming(Platform.OS === 'web' ? null : 'friends');
      router.replace(homeRoute());
    } else if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/profile');
  }

  function choose() {
    buzz.tick();
    setError(null);
    setChoosing(true);
  }

  // Runs once the sheet is gone, because iPhones can't show the picker over it.
  async function pick() {
    const source = pending.current;
    pending.current = null;
    if (!source) return;
    try {
      const uri = await pickProfilePhoto(source);
      if (!uri) return;
      setPicked(uri);
      buzz.pop();
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not open that photo.'));
    }
  }

  async function save() {
    if (!picked) {
      leave();
      return;
    }
    if (!user || busy) return;
    setBusy('save');
    setError(null);
    try {
      patchProfile({ avatar_url: await setAvatar(user.id, picked, path) });
      buzz.success();
      leave();
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not save your photo. try again.'));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!user || !path || busy) return;
    setBusy('remove');
    setError(null);
    try {
      await clearAvatar(user.id, path);
      patchProfile({ avatar_url: null });
      buzz.success();
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not remove your photo.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen contentStyle={styles.content}>
      {welcome ? (
        <View style={styles.welcome}>
          <Text style={styles.title}>add a photo of you</Text>
          <Text style={styles.copy}>so your friends know it’s really you.</Text>
        </View>
      ) : (
        <StackHeader title="profile photo" subtitle="your circle sees it on your plates, comments, and reactions." />
      )}

      <View style={styles.stage}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={hasPhoto ? 'replace photo' : 'add a photo'}
          disabled={busy !== null}
          pressedScale={0.96}
          onPress={choose}
          style={{ width: size, height: size }}
        >
          {picked ? (
            <Animated.View
              key={picked}
              entering={ZoomIn.duration(motion.enter)}
              style={[styles.photo, { borderRadius: size / 2 }]}
            >
              <Image
                source={{ uri: picked }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                accessibilityIgnoresInvertColors
              />
            </Animated.View>
          ) : path ? (
            <Avatar name={name} path={path} size={size} />
          ) : (
            <View style={[styles.empty, { borderRadius: size / 2 }]}>
              <Icon ios="camera.fill" md="photo_camera" color={colors.accent} size={size * 0.2} />
            </View>
          )}
        </PressableScale>
      </View>

      <ErrorLine text={error} />

      <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.actions}>
        {picked || (welcome && path) ? (
          <Button label={welcome ? 'continue' : 'save photo'} loading={busy === 'save'} onPress={save} />
        ) : null}
        <Button
          label={hasPhoto ? 'replace photo' : 'add a photo'}
          variant={hasPhoto ? 'secondary' : 'primary'}
          disabled={busy !== null}
          onPress={choose}
        />
        {welcome && (!hasPhoto || error) ? (
          <Button label="skip for now" variant="plain" disabled={busy !== null} onPress={leave} />
        ) : null}
        {!welcome && path && !picked ? (
          <Button label="remove photo" variant="danger" loading={busy === 'remove'} disabled={busy !== null} onPress={remove} />
        ) : null}
      </Animated.View>

      <Sheet open={choosing} onClose={() => setChoosing(false)} onClosed={pick}>
        <Text style={styles.sheetTitle}>{hasPhoto ? 'replace photo' : 'add a photo'}</Text>
        <View style={styles.list}>
          {SOURCES.map((o, i) => (
            <PressableScale
              key={o.source}
              accessibilityRole="button"
              accessibilityLabel={o.label}
              pressedScale={0.985}
              onPress={() => {
                buzz.tick();
                pending.current = o.source;
                setChoosing(false);
              }}
              style={[styles.row, i > 0 && styles.divider]}
            >
              <Icon ios={o.ios} md={o.md} color={colors.text} size={20} />
              <Text style={styles.label}>{o.label}</Text>
            </PressableScale>
          ))}
        </View>
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: {
    gap: space.lg,
  },
  welcome: {
    gap: space.sm,
    paddingTop: space.xxl,
  },
  title: {
    ...type.display,
    color: c.text,
  },
  copy: {
    ...type.body,
    color: c.textMuted,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photo: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    backgroundColor: c.fill,
  },
  empty: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.accentSoft,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: c.accent,
  },
  actions: {
    gap: space.sm,
  },
  sheetTitle: {
    ...type.title,
    color: c.text,
  },
  list: {
    marginTop: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 56,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  label: {
    ...type.body,
    fontSize: 16,
    color: c.text,
    flex: 1,
  },
}));
