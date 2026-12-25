import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { GestureDetector, usePinchGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MealPhoto } from '@/components/MealPhoto';
import { PhotoViewer } from '@/components/PhotoViewer';
import { PlacePicker } from '@/components/PlacePicker';
import { SongPicker } from '@/components/SongPicker';
import { WhenSheet } from '@/components/WhenSheet';
import { TagFoodiesSheet, withNames } from '@/components/TagFoodiesSheet';
import { AttachChip } from '@/components/AttachChip';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { SwipeBack } from '@/components/ui/SwipeBack';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, gutter, maxContentWidth, motion, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { confirmDestructive } from '@/lib/confirm';
import { errorText } from '@/lib/copy';
import {
  clockTime,
  dayLabel,
  filePlate,
  localDate,
  plateMeal,
  shortDay,
  validDay,
  type MealSlot,
} from '@/lib/meals';
import { monthStart } from '@/lib/memories';
import type { PinnedPlace } from '@/lib/places';
import { revealPlateMonth } from '@/lib/plateReveal';
import type { Song } from '@/lib/postMetadata';
import type { MiniProfile } from '@/lib/recs';
import { postPlate } from '@/lib/plateQueue';
import { UUID } from '@/lib/scores';
import { useNearbySpots } from '@/lib/useNearbySpots';
import { prepareJpeg, type Shot } from '@/lib/upload';
import { activeStop, clampZoom, NO_ZOOM, zoomLabel, zoomStops, type ZoomRange } from '@/lib/zoom';

type Step = 'food' | 'selfie' | 'review';
type Picker = 'place' | 'song' | null;

export default function CaptureScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { user, profile } = useAuth();
  const params = useLocalSearchParams<{ date?: string; then?: string }>();
  // Set when posting to unlock a foodie's plate, so posting goes back to that plate instead of home.
  const thenPost = typeof params.then === 'string' && UUID.test(params.then) ? params.then.toLowerCase() : null;
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [step, setStep] = useState<Step>('food');
  const [food, setFood] = useState<Shot | null>(null);
  const [selfie, setSelfie] = useState<Shot | null>(null);
  // Reshooting one photo from the review. The other photo stays, and so does this one until a new shot replaces it.
  const [retaking, setRetaking] = useState(false);
  // Moves on whenever the camera is done with a photo, so a capture that finishes late is dropped.
  const turn = useRef(0);
  const [caption, setCaption] = useState('');
  const [dish, setDish] = useState('');
  const [place, setPlace] = useState<PinnedPlace | null>(null);
  const [song, setSong] = useState<Song | null>(null);
  const [tagged, setTagged] = useState<MiniProfile[]>([]);
  const [tagOpen, setTagOpen] = useState(false);
  const [picker, setPicker] = useState<Picker>(null);
  const [busy, setBusy] = useState(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [now] = useState(() => new Date());
  // null means "now": the plate follows the clock at the moment it is posted. Anything else is a late log.
  const [pickedDay, setPickedDay] = useState<string | null>(() => {
    const day = validDay(params.date);
    return day && day !== localDate() ? day : null;
  });
  const [pickedMeal, setPickedMeal] = useState<MealSlot | null>(null);
  const [whenOpen, setWhenOpen] = useState(false);
  // Starts early, so the spots are ready by the time the location picker opens.
  const nearby = useNearbySpots(food !== null && !pickedDay);
  const flash = useSharedValue(0);
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));
  const [zoomRange, setZoomRange] = useState<ZoomRange>(NO_ZOOM);
  const [zoom, setZoom] = useState(1);
  const pinchFrom = useRef(1);
  const stops = zoomStops(zoomRange);
  const pinch = usePinchGesture({
    runOnJS: true,
    onActivate: () => {
      pinchFrom.current = zoom;
    },
    onUpdate: (e) => setZoom(clampZoom(pinchFrom.current * e.scale, zoomRange)),
  });

  useEffect(() => {
    setZoom(1);
    setZoomRange(NO_ZOOM);
  }, [facing]);

  // Asked again whenever the camera (re)starts or changes lens, since each side has its own range.
  async function readZoomRange() {
    try {
      const range = await cameraRef.current?.getZoomRangeAsync();
      setZoomRange(range && range.max >= range.min ? range : NO_ZOOM);
    } catch {
      setZoomRange(NO_ZOOM);
    }
  }

  function pickZoom(stop: number) {
    buzz.tick();
    setZoom(clampZoom(stop, zoomRange));
  }

  const toReview = useCallback(() => {
    turn.current += 1;
    setRetaking(false);
    setError(null);
    setStep('review');
  }, []);

  function accept(shot: Shot) {
    if (step === 'food') setFood(shot);
    else setSelfie(shot);
    if (step === 'food' && !retaking) {
      turn.current += 1;
      setFacing('front');
      setStep('selfie');
    } else {
      toReview();
    }
  }

  async function snap() {
    if (!cameraRef.current || busy) return;
    const mine = turn.current;
    setError(null);
    buzz.tap();
    flash.value = withSequence(withTiming(0.9, { duration: 50 }), withTiming(0, { duration: 220 }));
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85 });
      if (mine !== turn.current) return;
      if (!photo?.uri) throw new Error('no photo captured.');
      accept({ uri: photo.uri, width: photo.width });
    } catch (err) {
      if (mine !== turn.current) return;
      buzz.error();
      setError(errorText(err, 'capture failed.'));
    }
  }

  async function pickFromLibrary() {
    setError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
      const asset = result.assets?.[0];
      if (!result.canceled && asset) accept({ uri: asset.uri, width: asset.width });
    } catch (err) {
      setError(errorText(err, 'could not choose a photo.'));
    }
  }

  function retake(which: 'food' | 'selfie') {
    buzz.tick();
    setError(null);
    setZoom(1);
    setFacing(which === 'food' ? 'back' : 'front');
    setRetaking(true);
    setStep(which);
  }

  async function publish() {
    if (!user || !food) return;
    setBusy(true);
    setError(null);
    try {
      // Decided at the moment of posting, so an untouched post still lands on whatever day and meal it is then.
      const filing = filePlate(pickedDay, pickedMeal);
      const { eatenOn } = filing;
      const [foodJpeg, selfieJpeg] = await Promise.all([
        prepareJpeg(food),
        selfie ? prepareJpeg(selfie) : Promise.resolve(null),
      ]);
      const outcome = await postPlate({
        id: Crypto.randomUUID(),
        userId: user.id,
        eatenOn,
        hour: filing.hour,
        backdated: filing.backdated,
        food: foodJpeg,
        selfie: selfieJpeg,
        caption: caption.trim() || null,
        dish: dish.trim() || null,
        place,
        song,
        tags: tagged.map((t) => t.id),
      });
      if (outcome === 'queued') buzz.tick();
      else buzz.celebrate();
      if (!here.current) return;
      if (thenPost && outcome === 'posted') {
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: '/post/[id]', params: { id: thenPost } });
      } else if (eatenOn === localDate() || outcome === 'queued') {
        // A plate waiting for a connection shows at the top of the feed until it's up.
        router.dismissTo('/(tabs)');
      } else {
        // The plate belongs to a past day, so take them to where it now lives.
        revealPlateMonth(monthStart(eatenOn));
        router.dismissTo('/(tabs)/profile');
      }
    } catch (err) {
      buzz.error();
      if (!here.current) Alert.alert('your plate didn’t post', errorText(err, 'could not post.'));
      setError(errorText(err, 'could not post.'));
      setBusy(false);
    }
  }

  // Swiping closes the camera only while there's nothing to lose. Retaking a photo keeps everything else.
  const untouched = step === 'food' && !food && !caption && !dish && !place && !song && !tagged.length;

  const close = useCallback(() => {
    // Backing out of a retake keeps the photo you had.
    if (retaking) {
      toReview();
      return;
    }
    const leave = () => {
      // The plate may finish posting, and move on by itself, while the question is still up.
      if (!here.current) return;
      if (router.canGoBack()) router.back();
      else router.replace('/(tabs)');
    };
    if (untouched) leave();
    else if (busy) {
      // Posting carries on after you leave, but a plate that fails then has no screen to come back to.
      confirmDestructive('leave while it’s posting?', 'if it doesn’t go through, you’ll have to log it again.', 'leave', leave);
    } else {
      confirmDestructive('discard this plate?', 'your photos and anything you added will be lost.', 'discard', leave);
    }
  }, [untouched, busy, retaking, toReview]);

  // Android's back button asks too.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        close();
        return true;
      });
      return () => sub.remove();
    }, [close])
  );

  if (step !== 'review' && !permission) return <View style={styles.camRoot} />;

  const filing = filePlate(pickedDay, pickedMeal, now);
  const today = localDate(now);
  // Named by the same rule the post uses once it's up, so the review always matches what gets posted.
  const meal = plateMeal({ local_hour: filing.hour, created_at: now.toISOString() });
  const whenText = `${meal} · ${shortDay(filing.eatenOn, today)}`;
  const whenSheet = (
    <WhenSheet
      open={whenOpen}
      day={pickedDay}
      meal={pickedMeal}
      onClose={() => setWhenOpen(false)}
      onChange={({ day, meal: slot }) => {
        setPickedDay(day);
        setPickedMeal(slot);
      }}
    />
  );

  if (step !== 'review' && !permission?.granted) {
    return (
      <Screen contentStyle={styles.permission}>
        <View style={styles.permTop}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="close"
            pressedScale={0.9}
            onPress={close}
            style={styles.closeCircle}
          >
            <Icon ios="xmark" md="close" color={colors.text} size={16} />
          </PressableScale>
        </View>
        <View style={styles.permCenter}>
          <View style={styles.permBadge}>
            <Icon ios="camera.fill" md="photo_camera" color={colors.accent} size={26} />
          </View>
          <Text style={styles.permTitle}>camera access</Text>
          <Text style={styles.permCopy}>to snap what you’re eating.</Text>
        </View>
        <View style={styles.permActions}>
          <Button label="continue" onPress={requestPermission} />
          <Button variant="secondary" label="choose from photos" onPress={pickFromLibrary} />
          {step === 'selfie' && !retaking ? <Button variant="plain" label="skip selfie" onPress={toReview} /> : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        </View>
      </Screen>
    );
  }

  if (step === 'review') {
    const meta = filing.backdated ? whenText : `${meal} · ${clockTime(now)}`;
    // The top bar, both text lines, one row of chips and the gaps, so the whole plate fits without scrolling.
    const reviewChrome = 56 + 44 + 34 + 34 + space.md * 5;
    const photoWidth = Math.min(
      Math.min(width, maxContentWidth) - gutter * 2,
      Math.max(220, height - insets.top - insets.bottom - reviewChrome - 24) * 0.8
    );
    return (
      <View style={[styles.reviewRoot, { paddingTop: Math.max(insets.top, 12) + 6 }]}>
        <View style={styles.reviewTop}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="close"
            pressedScale={0.9}
            onPress={close}
            style={styles.closeCircle}
          >
            <Icon ios="xmark" md="close" color={colors.text} size={16} />
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`${meta}. log a different day or meal`}
            pressedScale={0.96}
            hitSlop={8}
            disabled={busy}
            onPress={() => {
              buzz.tick();
              setWhenOpen(true);
            }}
            style={styles.meta}
          >
            <Text style={styles.reviewMeta} numberOfLines={1}>
              {meta}
            </Text>
            <Icon ios="chevron.down" md="expand_more" color={colors.textMuted} size={11} />
          </PressableScale>
          <Button label="post" size="sm" onPress={publish} loading={busy} accessibilityLabel="post meal" />
        </View>

        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={[styles.review, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Animated.View entering={FadeIn.duration(motion.enter)} style={{ width: photoWidth, alignSelf: 'center' }}>
              <MealPhoto
                food={food?.uri ?? null}
                selfie={selfie?.uri}
                onPress={
                  food?.uri
                    ? () => {
                        buzz.tick();
                        setPreviewOpen(true);
                      }
                    : undefined
                }
              />
              <View pointerEvents="box-none" style={styles.retakeRow}>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="retake food photo"
                  pressedScale={0.94}
                  hitSlop={6}
                  disabled={busy}
                  onPress={() => retake('food')}
                  style={styles.retake}
                >
                  <Icon ios="arrow.counterclockwise" md="replay" color="#fff" size={14} />
                  <Text style={styles.retakeText}>food</Text>
                </PressableScale>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={selfie ? 'retake selfie' : 'add a selfie'}
                  pressedScale={0.94}
                  hitSlop={6}
                  disabled={busy}
                  onPress={() => retake('selfie')}
                  style={styles.retake}
                >
                  <Icon
                    ios={selfie ? 'arrow.counterclockwise' : 'plus'}
                    md={selfie ? 'replay' : 'add'}
                    color="#fff"
                    size={14}
                  />
                  <Text style={styles.retakeText}>selfie</Text>
                </PressableScale>
              </View>
            </Animated.View>

            <View>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                maxLength={140}
                placeholder="add a caption..."
                placeholderTextColor={colors.textMuted}
                selectionColor={colors.accent}
                autoCapitalize="none"
                style={styles.caption}
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
                accessibilityLabel="caption"
              />
              <TextInput
                value={dish}
                onChangeText={setDish}
                maxLength={40}
                placeholder="what did you get?"
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.accent}
                autoCapitalize="none"
                style={styles.dish}
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
                accessibilityLabel="what you ordered"
              />
            </View>

            <View style={styles.chips}>
              <AttachChip
                ios="mappin.and.ellipse"
                md="place"
                label="location"
                hint="add a location"
                value={place?.name.toLowerCase()}
                clearLabel="remove location"
                disabled={busy}
                onPress={() => setPicker('place')}
                onClear={() => setPlace(null)}
              />
              <AttachChip
                ios="music.note"
                md="music_note"
                label="music"
                hint="search apple music"
                value={song ? `${song.title} · ${song.artist}`.toLowerCase() : null}
                artworkUrl={song?.artworkUrl}
                clearLabel="remove song"
                disabled={busy}
                onPress={() => setPicker('song')}
                onClear={() => setSong(null)}
              />
              <AttachChip
                ios="person.2"
                md="group"
                label="foodies"
                hint="who did you eat with?"
                value={tagged.length ? withNames(tagged.map((t) => t.display_name || t.username)) : null}
                clearLabel="remove tags"
                disabled={busy}
                onPress={() => setTagOpen(true)}
                onClear={() => setTagged([])}
              />
            </View>
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>

        <PhotoViewer
          photo={
            previewOpen && food?.uri
              ? {
                  foodUrl: food.uri,
                  selfieUrl: selfie?.uri,
                  authorName: profile?.display_name || profile?.username || 'you',
                  authorAvatar: profile?.avatar_url,
                  meta,
                  caption: caption.trim() || null,
                }
              : null
          }
          onClose={() => setPreviewOpen(false)}
        />

        <PlacePicker
          visible={picker === 'place'}
          // Where you are now says nothing about a meal logged for another day.
          nearby={pickedDay ? undefined : nearby}
          onClose={() => setPicker(null)}
          onSelect={(chosen) => {
            setPlace(chosen);
            setPicker(null);
          }}
        />
        <SongPicker
          visible={picker === 'song'}
          onClose={() => setPicker(null)}
          onSelect={(chosen) => {
            setSong(chosen);
            setPicker(null);
          }}
        />
        {whenSheet}
        <TagFoodiesSheet
          open={tagOpen}
          selected={tagged}
          onClose={() => setTagOpen(false)}
          onDone={(picked) => {
            setTagged(picked);
            setTagOpen(false);
          }}
        />
      </View>
    );
  }

  const stepLabel = retaking
    ? step === 'food'
      ? 'retake your food'
      : selfie
        ? 'retake your selfie'
        : 'add a selfie'
    : step === 'food'
      ? '1 / 2 · your food'
      : '2 / 2 · now you';
  const maxViewWidth = Math.min(width, maxContentWidth) - 28;
  // A late log carries a "when" chip under the top bar, so the viewfinder gives up that much height.
  const maxViewHeight = Math.max(260, height - insets.top - insets.bottom - 220 - (filing.backdated ? 44 : 0));
  const viewWidth = Math.min(maxViewWidth, maxViewHeight * 0.8);
  const viewHeight = viewWidth * 1.25;

  return (
    <SwipeBack still enabled={untouched} onBack={() => router.back()}>
      <View style={styles.camRoot}>
        <View style={[styles.camTop, { paddingTop: Math.max(insets.top, 14) + 10 }]}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={retaking ? 'back to your plate' : 'close'}
            pressedScale={0.9}
            onPress={close}
            style={styles.glass}
          >
            <Icon ios="xmark" md="close" color="#fff" size={16} />
          </PressableScale>
          <View style={styles.stepPill}>
            <Text style={styles.stepText}>{stepLabel}</Text>
          </View>
          {step === 'selfie' && !retaking ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="skip selfie"
              pressedScale={0.92}
              onPress={() => {
                buzz.tick();
                toReview();
              }}
              style={styles.glassWide}
            >
              <Text style={styles.skip}>skip</Text>
            </PressableScale>
          ) : (
            <View style={styles.glassSpacer} />
          )}
        </View>

        {filing.backdated ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`logging for ${dayLabel(filing.eatenOn, today)}, ${meal}. change day or meal`}
            pressedScale={0.94}
            onPress={() => {
              buzz.tick();
              setWhenOpen(true);
            }}
            style={styles.whenChip}
          >
            <Icon ios="calendar" md="calendar_today" color="#fff" size={13} />
            <Text style={styles.whenChipText} numberOfLines={1}>
              {whenText}
            </Text>
            <Icon ios="chevron.down" md="expand_more" color="#fff" size={11} />
          </PressableScale>
        ) : null}

        <View style={styles.viewfinderWrap}>
          <View style={[styles.viewfinder, { width: viewWidth, height: viewHeight }]}>
            <GestureDetector gesture={pinch}>
              <View style={StyleSheet.absoluteFill} collapsable={false}>
                <CameraView
                  ref={cameraRef}
                  style={StyleSheet.absoluteFill}
                  facing={facing}
                  zoomFactor={zoom}
                  onCameraReady={readZoomRange}
                  onAvailableLensesChanged={readZoomRange}
                />
              </View>
            </GestureDetector>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.flash, flashStyle]} />
            {step === 'selfie' && food ? (
              <Animated.View entering={FadeIn.duration(motion.enter)} style={styles.foodPeek}>
                <Image source={{ uri: food.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              </Animated.View>
            ) : null}
            {stops.length > 1 ? (
              <View style={styles.zoomRow}>
                {stops.map((stop) => {
                  const active = stop === activeStop(zoom, stops);
                  return (
                    <PressableScale
                      key={stop}
                      accessibilityRole="button"
                      accessibilityLabel={`zoom ${zoomLabel(stop)}x`}
                      accessibilityState={{ selected: active }}
                      pressedScale={0.9}
                      hitSlop={4}
                      onPress={() => pickZoom(stop)}
                      style={[styles.zoomStop, active && styles.zoomStopActive]}
                    >
                      <Text style={[styles.zoomText, active && styles.zoomTextActive]}>
                        {active ? `${zoomLabel(zoom)}×` : zoomLabel(stop)}
                      </Text>
                    </PressableScale>
                  );
                })}
              </View>
            ) : null}
          </View>
        </View>

        <View style={[styles.camBottom, { paddingBottom: Math.max(insets.bottom, 16) + 18 }]}>
          {error ? <Text style={styles.camError}>{error}</Text> : null}
          <View style={styles.controls}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="choose from photos"
              pressedScale={0.9}
              onPress={pickFromLibrary}
              style={styles.side}
            >
              <Icon ios="photo.on.rectangle" md="photo_library" color="#fff" size={21} />
            </PressableScale>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={step === 'food' ? 'take photo' : 'take selfie'}
              pressedScale={0.9}
              onPress={snap}
              style={styles.shutter}
            >
              <View style={styles.shutterInner} />
            </PressableScale>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="flip camera"
              pressedScale={0.9}
              onPress={() => {
                buzz.tick();
                setFacing((f) => (f === 'back' ? 'front' : 'back'));
              }}
              style={styles.side}
            >
              <Icon ios="arrow.triangle.2.circlepath" md="cameraswitch" color="#fff" size={21} />
            </PressableScale>
          </View>
        </View>
        {whenSheet}
      </View>
    </SwipeBack>
  );
}

const glassBg = 'rgba(255,255,255,0.12)';
const glassBorder = 'rgba(255,255,255,0.16)';

const useStyles = makeStyles((c) => ({
  camRoot: {
    flex: 1,
    backgroundColor: '#050607',
    justifyContent: 'space-between',
  },
  camTop: {
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: gutter,
    paddingBottom: space.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  glass: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: glassBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassSpacer: {
    width: 40,
  },
  glassWide: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: glassBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glassBorder,
    justifyContent: 'center',
  },
  zoomRow: {
    position: 'absolute',
    bottom: space.md,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 4,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0,0,0,0.32)',
  },
  zoomStop: {
    minWidth: 30,
    height: 30,
    paddingHorizontal: 4,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  zoomStopActive: {
    minWidth: 38,
    height: 38,
    borderRadius: 19,
  },
  zoomText: {
    fontFamily: fonts.semibold,
    color: '#fff',
    fontSize: 11,
  },
  zoomTextActive: {
    color: '#FFD60A',
    fontSize: 13,
  },
  stepPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: glassBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glassBorder,
  },
  stepText: {
    fontFamily: fonts.semibold,
    color: '#fff',
    fontSize: 13,
    letterSpacing: -0.1,
  },
  whenChip: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    marginBottom: space.xs,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: glassBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glassBorder,
  },
  whenChipText: {
    fontFamily: fonts.semibold,
    color: '#fff',
    fontSize: 13,
    letterSpacing: -0.1,
  },
  skip: {
    fontFamily: fonts.semibold,
    color: '#fff',
    fontSize: 14,
  },
  viewfinderWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  viewfinder: {
    borderRadius: radii.xl + 2,
    overflow: 'hidden',
    backgroundColor: '#111415',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  flash: {
    backgroundColor: '#fff',
  },
  foodPeek: {
    position: 'absolute',
    top: 14,
    left: 14,
    width: 78,
    height: 98,
    borderRadius: radii.md,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#000',
  },
  camBottom: {
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: space.xxl,
    paddingTop: space.lg,
    gap: space.md,
  },
  camError: {
    ...type.meta,
    color: '#fff',
    textAlign: 'center',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  side: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: glassBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutter: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: '#fff',
  },
  permission: {
    paddingTop: space.sm,
    justifyContent: 'space-between',
  },
  permTop: {
    paddingTop: space.xs,
    flexDirection: 'row',
  },
  permCenter: {
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  permBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
  permTitle: {
    ...type.display,
    color: c.text,
    textAlign: 'center',
  },
  permCopy: {
    ...type.body,
    color: c.textMuted,
    textAlign: 'center',
  },
  permActions: {
    gap: space.sm + 2,
  },
  closeCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: c.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewRoot: {
    flex: 1,
    backgroundColor: c.bg,
  },
  fill: {
    flex: 1,
  },
  review: {
    flexGrow: 1,
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: gutter,
    paddingTop: space.xs,
    gap: space.md,
  },
  reviewTop: {
    height: 56,
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: gutter,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  meta: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: space.sm,
  },
  reviewMeta: {
    ...type.label,
    flexShrink: 1,
    color: c.text,
  },
  retakeRow: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: space.sm,
  },
  retake: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  retakeText: {
    fontFamily: fonts.semibold,
    color: '#fff',
    fontSize: 13,
    letterSpacing: -0.1,
  },
  caption: {
    fontFamily: fonts.medium,
    fontSize: 17,
    color: c.text,
    height: 44,
  },
  dish: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: c.text,
    height: 34,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  error: {
    ...type.meta,
    color: c.danger,
    textAlign: 'center',
  },
}));
