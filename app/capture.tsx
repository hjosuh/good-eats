import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MealPhoto } from '@/components/MealPhoto';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, gutter, motion, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { clockTime, localDate, mealLabel } from '@/lib/meals';
import { postPhotoPath, supabase } from '@/lib/supabase';
import { uploadJpeg, type Shot } from '@/lib/upload';

type Step = 'food' | 'selfie' | 'review';

export default function CaptureScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [step, setStep] = useState<Step>('food');
  const [food, setFood] = useState<Shot | null>(null);
  const [selfie, setSelfie] = useState<Shot | null>(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const flash = useSharedValue(0);
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));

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
      if (!photo?.uri) throw new Error('No photo captured.');
      accept({ uri: photo.uri, width: photo.width });
    } catch (err) {
      buzz.error();
      setError(err instanceof Error ? err.message : 'Capture failed.');
    }
  }

  async function pickFromLibrary() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    const asset = result.assets?.[0];
    if (!result.canceled && asset) accept({ uri: asset.uri, width: asset.width });
  }

  function retake() {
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
      const { error: insertError } = await supabase.from('posts').insert({
        id: postId,
        user_id: user.id,
        eaten_on: eatenOn,
        food_path: foodPath,
        selfie_path: selfiePath,
        caption: caption.trim() || null,
      });
      if (insertError) throw insertError;
      buzz.success();
      router.replace('/(tabs)');
    } catch (err) {
      buzz.error();
      setError(err instanceof Error ? err.message : 'Could not post.');
      setBusy(false);
    }
  }

  if (!permission) return <View style={styles.camRoot} />;

  if (!permission.granted) {
    return (
      <Screen contentStyle={styles.permission}>
        <Text style={styles.permTitle}>camera access</Text>
        <Text style={styles.permCopy}>to snap what you’re eating.</Text>
        <Button label="Allow camera" onPress={requestPermission} style={styles.permButton} />
        <Button variant="secondary" label="Choose from photos" onPress={pickFromLibrary} />
        <Button variant="plain" label="Cancel" onPress={() => router.back()} />
      </Screen>
    );
  }

  if (step === 'review') {
    return (
      <Screen scroll contentStyle={styles.review}>
        <View style={styles.reviewTop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={() => router.back()}>
            <Icon ios="xmark" md="close" color={colors.text} size={18} />
          </Pressable>
          <Text style={styles.reviewMeta}>
            {mealLabel(now)} · {clockTime(now)}
          </Text>
          <Pressable accessibilityRole="button" hitSlop={10} onPress={retake} disabled={busy}>
            <Text style={styles.retake}>retake</Text>
          </Pressable>
        </View>

        <Animated.View entering={FadeIn.duration(motion.enter)}>
          <MealPhoto food={food?.uri ?? null} selfie={selfie?.uri} />
        </Animated.View>

        <TextInput
          value={caption}
          onChangeText={setCaption}
          maxLength={140}
          placeholder="add a caption"
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.accent}
          style={styles.caption}
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
        />

        <View style={styles.spacer} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label="Post" onPress={publish} loading={busy} />
      </Screen>
    );
  }

  return (
    <View style={styles.camRoot}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing={facing} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.flash, flashStyle]} />

      <View style={[styles.camTop, { paddingTop: insets.top + space.sm }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={styles.glass}>
          <Icon ios="xmark" md="close" color="#fff" size={16} />
        </Pressable>
        <Text style={styles.stepText}>{step === 'food' ? 'your food' : 'now you'}</Text>
        {step === 'selfie' ? (
          <Pressable accessibilityRole="button" onPress={() => setStep('review')} hitSlop={8} style={styles.glassWide}>
            <Text style={styles.skip}>skip</Text>
          </Pressable>
        ) : (
          <View style={styles.glass} pointerEvents="none" />
        )}
      </View>

      {step === 'selfie' && food ? (
        <Animated.View entering={FadeIn.duration(motion.enter)} style={[styles.foodPeek, { top: insets.top + 64 }]}>
          <Image source={{ uri: food.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
        </Animated.View>
      ) : null}

      <View style={[styles.camBottom, { paddingBottom: insets.bottom + space.xl }]}>
        {error ? <Text style={styles.camError}>{error}</Text> : null}
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose from photos" onPress={pickFromLibrary} style={styles.side}>
            <Icon ios="photo.on.rectangle" md="photo_library" color="#fff" size={22} />
          </Pressable>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={step === 'food' ? 'Take photo' : 'Take selfie'}
            pressedScale={0.9}
            onPress={snap}
            style={styles.shutter}
          >
            <View style={styles.shutterInner} />
          </PressableScale>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Flip camera"
            onPress={() => {
              buzz.tick();
              setFacing((f) => (f === 'back' ? 'front' : 'back'));
            }}
            style={styles.side}
          >
            <Icon ios="arrow.triangle.2.circlepath" md="cameraswitch" color="#fff" size={22} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const glass = 'rgba(0,0,0,0.35)';

const useStyles = makeStyles((c) => ({
  camRoot: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'space-between',
  },
  flash: {
    backgroundColor: '#fff',
  },
  camTop: {
    paddingHorizontal: gutter,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  glass: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: glass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassWide: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: glass,
    justifyContent: 'center',
  },
  stepText: {
    fontFamily: fonts.semibold,
    color: '#fff',
    fontSize: 15,
  },
  skip: {
    fontFamily: fonts.semibold,
    color: '#fff',
    fontSize: 14,
  },
  foodPeek: {
    position: 'absolute',
    left: gutter,
    width: 72,
    height: 90,
    borderRadius: radii.md,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#000',
  },
  camBottom: {
    paddingHorizontal: space.xxl,
    gap: space.lg,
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
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: glass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#fff',
  },
  permission: {
    justifyContent: 'center',
    gap: space.sm,
  },
  permTitle: {
    ...type.display,
    color: c.text,
  },
  permCopy: {
    ...type.body,
    color: c.textMuted,
  },
  permButton: {
    marginTop: space.xl,
  },
  review: {
    paddingTop: space.sm,
    gap: space.lg,
  },
  reviewTop: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reviewMeta: {
    ...type.meta,
    color: c.textMuted,
  },
  retake: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.accent,
  },
  caption: {
    ...type.body,
    fontSize: 17,
    color: c.text,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.hairline,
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
