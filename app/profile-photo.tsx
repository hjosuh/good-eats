import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Redirect, router, useLocalSearchParams, useNavigation } from 'expo-router';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { CutoutEngine } from '@/components/CutoutEngine';
import { ErrorLine, StackHeader } from '@/components/recs/kit';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { motion, space, type } from '@/constants/theme';
import { avatarUrl, clearAvatar, originalPhoto, photoForCutout, popWebp, quarterTurn, setAvatar } from '@/lib/avatars';
import { popPath } from '@/lib/avatarPaths';
import { errorText } from '@/lib/copy';
import {
  POP_RATIO,
  type CutoutJob,
  type CutoutProblem,
  type CutoutReply,
  type LiveCamera,
  type LiveView,
} from '@/lib/cutoutPage';
import { buzz } from '@/lib/haptics';
import { homeRoute, setWelcoming } from '@/lib/invite';
import { askForCamera, pickProfilePhoto, type PhotoSource } from '@/lib/pickProfilePhoto';
import { writePicture } from '@/lib/writePicture';

type Look = 'pop' | 'regular';
type Cutout = { status: 'working' } | { status: 'none'; why: CutoutProblem } | { status: 'done'; pop: string; flat: string };

const LOOKS: { value: Look; label: string }[] = [
  { value: 'pop', label: 'pop out' },
  { value: 'regular', label: 'regular' },
];

const NO_CUTOUT: Record<CutoutProblem, string> = {
  nobody: 'we couldn’t find a face to cut out, so this one stays regular.',
  sideways: 'to pop out, rotate the photo until you’re upright.',
  cropped: 'to pop out, choose a photo with some space above your head.',
  side: 'to pop out, choose a photo with your whole head in it.',
  close: 'to pop out, choose a photo taken from a bit further back.',
  failed: 'the pop out didn’t load this time, so this one stays regular.',
};

const LIVE_HINT: Record<LiveView, string> = {
  good: 'looking good. take it whenever you like.',
  nobody: 'get your face in the circle.',
  sideways: 'turn your phone so you’re upright.',
  cropped: 'leave some space above your head.',
  side: 'center your face.',
  close: 'move back a little.',
};

/** After this the phone's own camera opens instead. */
const LIVE_MAX_MS = 20_000;

/** Long enough for the models to download on a slow connection the first time. */
const CUTOUT_MAX_MS = 45_000;

const SOURCES = [
  { source: 'camera', label: 'take a photo', ios: 'camera', md: 'photo_camera' },
  { source: 'library', label: 'choose from library', ios: 'photo.on.rectangle', md: 'photo_library' },
] as const;

/** Add, preview and replace your profile photo. Also the step after picking a username in sign-up (`welcome`). */
export default function ProfilePhotoScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const window = useWindowDimensions();
  const navigation = useNavigation();
  const { user, profile, loading, patchProfile } = useAuth();
  const welcome = useLocalSearchParams<{ welcome?: string }>().welcome === '1';
  // Chosen but not uploaded yet, so they can look at it and swap it first.
  const [picked, setPicked] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState<'save' | 'remove' | 'rotate' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<PhotoSource | null>(null);
  const [chosenLook, setLook] = useState<Look | null>(null);
  const [cutout, setCutout] = useState<Cutout | null>(null);
  const [job, setJob] = useState<CutoutJob | null>(null);
  // The engine starts loading when they go to choose a photo, and stays for the next one.
  // Counts up to start a fresh one; 0 is none.
  const [engine, setEngine] = useState(0);
  const restarted = useRef(false);
  const jobId = useRef(0);
  // `picked` is the photo they already have, on its way to the other look.
  const relooking = useRef(false);

  const [live, setLive] = useState<LiveCamera | null>(null);
  // Null until the camera is showing.
  const [view, setView] = useState<LiveView | null>(null);
  const [shots, setShots] = useState(0);

  // The camera shouldn't stay on behind another app.
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'background') setLive(null);
    });
    return () => listener.remove();
  }, []);

  const starting = Boolean(live) && !view;
  useEffect(() => {
    if (!starting) return;
    const timer = setTimeout(() => phoneCamera(), LIVE_MAX_MS);
    return () => clearTimeout(timer);
  }, [starting]);

  const working = cutout?.status === 'working';
  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => noCutout('failed'), CUTOUT_MAX_MS);
    return () => clearTimeout(timer);
  }, [working, picked]);

  if (!loading && !user) return <Redirect href="/(auth)/login" />;

  const path = profile?.avatar_url ?? null;
  const currentLook: Look = path && !popPath(path) ? 'regular' : 'pop';
  const look = chosenLook ?? currentLook;
  const name = profile?.display_name || profile?.username || '?';
  const hasPhoto = Boolean(picked || path);
  const popped = look === 'pop' && cutout?.status === 'done' ? cutout : null;
  const waiting = look === 'pop' && working;
  const size = Math.round(Math.min(window.width * 0.64, window.height * 0.34, 300));

  function leave() {
    if (welcome) {
      // Contacts can only be checked on a phone.
      setWelcoming(Platform.OS === 'web' ? null : 'friends');
      router.replace(homeRoute());
    } else if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/profile');
  }

  function noCutout(why: CutoutProblem) {
    // Anything still on its way is for a photo we've given up on.
    jobId.current += 1;
    setCutout({ status: 'none', why });
    // Their current photo is already regular, so there's nothing to save.
    if (relooking.current) keepCurrent();
  }

  function keepCurrent() {
    jobId.current += 1;
    relooking.current = false;
    setPicked(null);
    setLook(null);
  }

  /** Switches between pop out and regular, for a new photo or the one they already have. */
  async function changeLook(next: Look) {
    setError(null);
    if (picked && !relooking.current) {
      setLook(next);
      return;
    }
    if (!user || !path) return;
    setCutout(null);
    if (next === currentLook) {
      keepCurrent();
      return;
    }
    setLook(next);
    relooking.current = true;
    if (next === 'pop') {
      const uri = avatarUrl(path)!;
      setPicked(uri);
      startCutout(uri);
      return;
    }
    const id = ++jobId.current;
    const original = await originalPhoto(user.id).catch(() => null);
    if (id !== jobId.current) return;
    if (original) setPicked(original);
    else {
      keepCurrent();
      setError('we couldn’t load the original. choose the photo again to make it regular.');
    }
  }

  async function startCutout(uri: string) {
    const id = ++jobId.current;
    // Android can stop the engine while the camera or library is open.
    restarted.current = false;
    setEngine((n) => n || 1);
    setJob(null);
    setCutout({ status: 'working' });
    try {
      const photo = await photoForCutout(uri);
      if (id === jobId.current) setJob({ id, photo });
    } catch {
      if (id === jobId.current) noCutout('failed');
    }
  }

  async function onCutout(reply: CutoutReply) {
    if (reply.type === 'ready') return;
    if (reply.type === 'live') {
      setView(reply.view);
      return;
    }
    if (reply.type === 'dark') {
      console.warn('Live camera:', reply.detail);
      if (live) phoneCamera();
      return;
    }
    if (reply.type === 'snap') {
      if (!live) return;
      setLive(null);
      try {
        use(await writePicture(reply.photo, `avatar-snap-${Date.now()}.jpg`));
      } catch (err) {
        buzz.error();
        setError(errorText(err, 'could not take that photo. try again.'));
      }
      return;
    }
    if (reply.type === 'problem') {
      if (reply.detail) console.warn('Photo cutout:', reply.detail);
      if (reply.id === null) {
        if ((working || live) && !restarted.current) {
          // It picks up the same photo once it's ready again.
          restarted.current = true;
          setView(null);
          setEngine((n) => n + 1);
          return;
        }
        setEngine(0);
        if (live) phoneCamera();
        else if (working) noCutout('failed');
      } else if (reply.id === jobId.current) noCutout(reply.why);
      return;
    }
    const { id } = reply;
    if (id !== jobId.current) return;
    try {
      const [png, flat] = await Promise.all([
        writePicture(reply.pop, `avatar-pop-${id}.png`),
        writePicture(reply.flat, `avatar-flat-${id}.jpg`),
      ]);
      // Shown exactly as it will be uploaded.
      const pop = await popWebp(png);
      if (id !== jobId.current) return;
      setCutout({ status: 'done', pop, flat });
      if (look === 'pop') buzz.pop();
    } catch {
      if (id === jobId.current) noCutout('failed');
    }
  }

  function choose() {
    buzz.tick();
    setError(null);
    setEngine((n) => n || 1);
    setChoosing(true);
  }

  // Runs once the sheet is gone, because iPhones can't show the picker over it.
  async function pick() {
    const source = pending.current;
    pending.current = null;
    if (!source) return;
    if (source === 'library') {
      await pickFrom('library');
      return;
    }
    try {
      await askForCamera();
      openLive('user');
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not open the camera.'));
    }
  }

  async function pickFrom(source: PhotoSource) {
    try {
      const uri = await pickProfilePhoto(source);
      if (uri) use(uri);
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not open that photo.'));
    }
  }

  function use(uri: string) {
    relooking.current = false;
    setLook('pop');
    setPicked(uri);
    startCutout(uri);
  }

  function openLive(facing: LiveCamera['facing']) {
    restarted.current = false;
    setView(null);
    setEngine((n) => n || 1);
    setLive({ facing });
  }

  /** The live pop out couldn't start, so they take the photo first and it's cut out after. */
  function phoneCamera() {
    setLive(null);
    pickFrom('camera');
  }

  function snap() {
    buzz.pop();
    setShots((n) => n + 1);
  }

  /** Turns the new photo, or the one they already have, a quarter to the right. */
  async function rotate() {
    if (!user || busy) return;
    buzz.tick();
    setBusy('rotate');
    setError(null);
    try {
      const from = picked ?? (popPath(path) ? await originalPhoto(user.id) : avatarUrl(path));
      if (!from) throw new Error('No original to turn');
      const turned = await quarterTurn(from);
      relooking.current = false;
      setLook(look);
      setPicked(turned);
      startCutout(turned);
    } catch (err) {
      console.warn('Could not rotate the photo:', err);
      buzz.error();
      setError('could not rotate that photo. choose it again and retry.');
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (busy) return;
    if (!picked) {
      leave();
      return;
    }
    if (!user) return;
    setBusy('save');
    setError(null);
    try {
      patchProfile({
        avatar_url: await setAvatar(
          user.id,
          popped ? { uri: popped.flat, pop: popped.pop, original: picked } : { uri: picked },
          path,
        ),
      });
      buzz.success();
      // They may have gone back while it was uploading.
      if (navigation.isFocused()) leave();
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
      setCutout(null);
      setLook(null);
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
    <Screen scroll contentStyle={styles.content}>
      {welcome ? (
        <View style={styles.welcome}>
          <Text style={styles.title}>add a photo of you</Text>
          <Text style={styles.copy}>so your friends know it’s really you.</Text>
        </View>
      ) : (
        <StackHeader title="profile photo" subtitle="your circle sees it on your plates, comments, and reactions." />
      )}

      <View style={[styles.stage, { minHeight: size * POP_RATIO + space.lg + (hasPhoto ? 2 * (44 + space.sm) : 0) }]}>
        {engine ? <CutoutEngine key={engine} job={job} live={live} width={size} shots={shots} onReply={onCutout} /> : null}
        {live && !view ? (
          <View style={[styles.starting, { width: size, height: size, borderRadius: size / 2 }]}>
            <ActivityIndicator color={colors.accent} size="large" />
          </View>
        ) : null}
        {live ? null : (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={hasPhoto ? 'replace photo' : 'add a photo'}
            disabled={busy !== null}
            pressedScale={0.96}
            onPress={choose}
            style={{ width: size, height: size }}
          >
            {popped ? (
              <Animated.View
                key={popped.pop}
                entering={ZoomIn.springify().damping(13).stiffness(190)}
                style={[styles.pop, { width: size, height: size * POP_RATIO }]}
              >
                <Image
                  source={{ uri: popped.pop }}
                  style={StyleSheet.absoluteFill}
                  contentFit="contain"
                  accessibilityIgnoresInvertColors
                />
              </Animated.View>
            ) : picked ? (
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
                {waiting ? (
                  <View style={styles.waiting}>
                    <ActivityIndicator color="#fff" size="large" />
                  </View>
                ) : null}
              </Animated.View>
            ) : path ? (
              <Avatar name={name} path={path} size={size} />
            ) : (
              <View style={[styles.empty, { borderRadius: size / 2 }]}>
                <Icon ios="camera.fill" md="photo_camera" color={colors.accent} size={size * 0.2} />
              </View>
            )}
          </PressableScale>
        )}
        {hasPhoto && !live ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="rotate photo"
            accessibilityState={{ busy: busy === 'rotate' }}
            disabled={busy !== null}
            onPress={rotate}
            style={styles.rotate}
          >
            <Icon ios="rotate.right" md="rotate_right" color={colors.text} size={18} />
            <Text style={styles.rotateLabel}>rotate</Text>
          </PressableScale>
        ) : null}
      </View>

      {hasPhoto && !live ? (
        cutout?.status === 'none' ? (
          <Text accessibilityRole="alert" style={styles.note}>
            {NO_CUTOUT[cutout.why]}
          </Text>
        ) : (
          <View pointerEvents={busy ? 'none' : 'auto'}>
            <Segmented options={LOOKS} value={look} onChange={changeLook} />
          </View>
        )
      ) : null}

      <ErrorLine text={error} />

      {live ? (
        <>
          <Text accessibilityLiveRegion="polite" style={styles.note}>
            {view ? LIVE_HINT[view] : 'getting the camera ready…'}
          </Text>
          <View style={styles.camera}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="close camera"
              onPress={() => setLive(null)}
              style={styles.side}
            >
              <Icon ios="xmark" md="close" color={colors.text} size={22} />
            </PressableScale>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="take photo"
              disabled={!view}
              pressedScale={0.92}
              onPress={snap}
              style={[styles.shutter, !view && styles.off]}
            >
              <View style={styles.shutterFill} />
            </PressableScale>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="switch camera"
              disabled={!view}
              onPress={() => {
                buzz.tick();
                openLive(live.facing === 'user' ? 'environment' : 'user');
              }}
              style={[styles.side, !view && styles.off]}
            >
              <Icon ios="arrow.triangle.2.circlepath.camera" md="cameraswitch" color={colors.text} size={22} />
            </PressableScale>
          </View>
        </>
      ) : (
        <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.actions}>
          {picked || (welcome && path) ? (
            <Button label={welcome ? 'continue' : 'save photo'} loading={busy === 'save'} disabled={waiting} onPress={save} />
          ) : null}
          <Button
            label={hasPhoto ? 'replace photo' : 'add a photo'}
            variant={hasPhoto ? 'secondary' : 'primary'}
            disabled={busy !== null}
            onPress={choose}
          />
          {welcome ? <Button label="skip for now" variant="plain" disabled={busy !== null} onPress={leave} /> : null}
          {!welcome && path && !picked ? (
            <Button label="remove photo" variant="danger" loading={busy === 'remove'} disabled={busy !== null} onPress={remove} />
          ) : null}
        </Animated.View>
      )}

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
  pop: {
    position: 'absolute',
    left: 0,
    bottom: 0,
  },
  waiting: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  note: {
    ...type.meta,
    color: c.textMuted,
    textAlign: 'center',
  },
  starting: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.fill,
  },
  camera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  side: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.fill,
  },
  shutter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: c.accent,
    padding: 5,
  },
  shutterFill: {
    flex: 1,
    borderRadius: 32,
    backgroundColor: c.accent,
  },
  off: {
    opacity: 0.4,
  },
  rotate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
    marginTop: space.sm,
    paddingHorizontal: space.lg,
  },
  rotateLabel: {
    ...type.meta,
    color: c.text,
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
