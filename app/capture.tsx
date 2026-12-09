import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { GestureDetector, usePinchGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MealPhoto } from '@/components/MealPhoto';
import { PhotoViewer } from '@/components/PhotoViewer';
import { PlacePicker } from '@/components/PlacePicker';
import { SongPicker } from '@/components/SongPicker';
import { AttachmentRow } from '@/components/AttachmentRow';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, gutter, maxContentWidth, motion, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { errorText } from '@/lib/copy';
import { clockTime, localDate, mealLabel } from '@/lib/meals';
import type { PinnedPlace } from '@/lib/places';
import type { Song } from '@/lib/postMetadata';
import { ensurePlace } from '@/lib/recs';
import { postPhotoPath, supabase } from '@/lib/supabase';
import { uploadJpeg, type Shot } from '@/lib/upload';
import { activeStop, clampZoom, NO_ZOOM, zoomLabel, zoomStops, type ZoomRange } from '@/lib/zoom';

type Step = 'food' | 'selfie' | 'review';
type Picker = 'place' | 'song' | null;

export default function CaptureScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { user, profile } = useAuth();
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [step, setStep] = useState<Step>('food');
  const [food, setFood] = useState<Shot | null>(null);
  const [selfie, setSelfie] = useState<Shot | null>(null);
  const [caption, setCaption] = useState('');
  const [place, setPlace] = useState<PinnedPlace | null>(null);
  const [song, setSong] = useState<Song | null>(null);
  const [picker, setPicker] = useState<Picker>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [now] = useState(() => new Date());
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

  function accept(shot: Shot) {
    if (step === 'food') {
      setFood(shot);
      setFacing('front');
      setStep('selfie');
    } else {
      setSelfie(shot);
      setStep('review');
    }
  }

  async function snap() {
    if (!cameraRef.current || busy) return;
    setError(null);
    buzz.tap();
    flash.value = withSequence(withTiming(0.9, { duration: 50 }), withTiming(0, { duration: 220 }));
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85 });
      if (!photo?.uri) throw new Error('no photo captured.');
      accept({ uri: photo.uri, width: photo.width });
    } catch (err) {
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

  function retake() {
    buzz.tick();
    setFood(null);
    setSelfie(null);
    setFacing('back');
    setStep('food');
  }

  async function publish() {
    if (!user || !food) return;
    setBusy(true);
    setError(null);
    try {
      const postId = Crypto.randomUUID();
      const eatenOn = localDate();
      const foodPath = await uploadJpeg(postPhotoPath(user.id, eatenOn, postId, 'food'), food);
      const selfiePath = selfie
        ? await uploadJpeg(postPhotoPath(user.id, eatenOn, postId, 'selfie'), selfie)
        : null;
      let placeId: string | null = null;
      if (place?.ref) {
        try {
          placeId = await ensurePlace(place);
        } catch (err) {
          console.warn('Could not link the spot:', err);
        }
      }
      const { error: insertError } = await supabase.from('posts').insert({
        id: postId,
        user_id: user.id,
        eaten_on: eatenOn,
        food_path: foodPath,
        selfie_path: selfiePath,
        caption: caption.trim() || null,
        location_name: place?.name ?? null,
        location_lat: place?.lat ?? null,
        location_lng: place?.lng ?? null,
        location_address: place?.address ?? null,
        apple_music_url: song?.url ?? null,
        apple_music_title: song?.title ?? null,
        apple_music_artist: song?.artist ?? null,
        apple_music_artwork_url: song?.artworkUrl ?? null,
        place_id: placeId,
        local_hour: new Date().getHours(),
      });
      if (insertError) throw insertError;
      buzz.success();
      if (placeId) router.replace({ pathname: '/place/[id]', params: { id: placeId, rate: '1' } });
      else router.replace('/(tabs)');
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not post.'));
      setBusy(false);
    }
  }

  if (step !== 'review' && !permission) return <View style={styles.camRoot} />;

  if (step !== 'review' && !permission?.granted) {
    return (
      <Screen contentStyle={styles.permission}>
        <View style={styles.permTop}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="close"
            pressedScale={0.9}
            onPress={() => router.back()}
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
          <Button label="allow camera" onPress={requestPermission} />
          <Button variant="secondary" label="choose from photos" onPress={pickFromLibrary} />
          {step === 'selfie' ? <Button variant="plain" label="skip selfie" onPress={() => setStep('review')} /> : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        </View>
      </Screen>
    );
  }

  if (step === 'review') {
    const meta = `${mealLabel(now)} · ${clockTime(now)}`;
    const reviewChrome = 56 + 64 + 52 + space.lg * 4;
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
            onPress={() => router.back()}
            style={styles.closeCircle}
          >
            <Icon ios="xmark" md="close" color={colors.text} size={16} />
          </PressableScale>
          <View style={styles.metaPill}>
            <Text style={styles.reviewMeta}>{meta}</Text>
          </View>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="retake photos"
            pressedScale={0.94}
            onPress={retake}
            disabled={busy}
            style={styles.retakeBtn}
          >
            <Text style={styles.retake}>retake</Text>
          </PressableScale>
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
            </Animated.View>

            <View style={styles.captionWrap}>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                maxLength={140}
                placeholder="add a caption..."
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.accent}
                autoCapitalize="none"
                style={styles.caption}
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
              />
            </View>

            <View style={styles.attachments}>
              <Text style={styles.attachmentLabel}>add to your plate (optional)</Text>
              <AttachmentRow
                ios="mappin.and.ellipse"
                md="place"
                placeholder="add a location"
                title={place?.name}
                detail={place?.address}
                clearLabel="remove location"
                disabled={busy}
                onPress={() => setPicker('place')}
                onClear={() => setPlace(null)}
              />
              <AttachmentRow
                ios="music.note"
                md="music_note"
                placeholder="add a song"
                title={song?.title}
                detail={song?.artist}
                artworkUrl={song?.artworkUrl}
                note={Platform.OS === 'ios' ? undefined : 'iphone only'}
                clearLabel="remove song"
                disabled={busy}
                onPress={() => setPicker('song')}
                onClear={() => setSong(null)}
              />
            </View>
            <View style={styles.spacer} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button label="post meal" onPress={publish} loading={busy} />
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
          onClose={() => setPicker(null)}
          onSelect={(chosen) => {
            setPlace(chosen);
            setPicker(null);
          }}
        />
        {Platform.OS === 'ios' ? (
          <SongPicker
            visible={picker === 'song'}
            onClose={() => setPicker(null)}
            onSelect={(chosen) => {
              setSong(chosen);
              setPicker(null);
            }}
          />
        ) : null}
      </View>
    );
  }

  const maxViewWidth = Math.min(width, maxContentWidth) - 28;
  const maxViewHeight = Math.max(260, height - insets.top - insets.bottom - 220);
  const viewWidth = Math.min(maxViewWidth, maxViewHeight * 0.8);
  const viewHeight = viewWidth * 1.25;

  return (
    <View style={styles.camRoot}>
      <View style={[styles.camTop, { paddingTop: Math.max(insets.top, 14) + 10 }]}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="close"
          pressedScale={0.9}
          onPress={() => router.back()}
          style={styles.glass}
        >
          <Icon ios="xmark" md="close" color="#fff" size={16} />
        </PressableScale>
        <View style={styles.stepPill}>
          <Text style={styles.stepText}>{step === 'food' ? '1 / 2 · your food' : '2 / 2 · now you'}</Text>
        </View>
        {step === 'selfie' ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="skip selfie"
            pressedScale={0.92}
            onPress={() => {
              buzz.tick();
              setStep('review');
            }}
            style={styles.glassWide}
          >
            <Text style={styles.skip}>skip</Text>
          </PressableScale>
        ) : (
          <View style={styles.glassSpacer} />
        )}
      </View>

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
    </View>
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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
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
    paddingTop: space.md,
    gap: space.lg,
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
  metaPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
  },
  reviewMeta: {
    ...type.meta,
    color: c.textMuted,
  },
  retakeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
  },
  retake: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.accent,
  },
  captionWrap: {
    borderRadius: radii.md,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    paddingHorizontal: space.lg,
  },
  attachments: { gap: space.sm },
  attachmentLabel: { ...type.meta, color: c.textMuted },
  caption: {
    ...type.body,
    fontSize: 16,
    color: c.text,
    paddingVertical: 15,
  },
  spacer: {
    flex: 1,
  },
  error: {
    ...type.meta,
    color: c.danger,
    textAlign: 'center',
  },
}));
