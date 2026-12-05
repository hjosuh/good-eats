import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii, spacing, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { clockTime, localDate, mealLabel } from '@/lib/meals';
import { postPhotoPath, supabase } from '@/lib/supabase';
import { uploadJpeg, type Shot } from '@/lib/upload';

type Step = 'food' | 'selfie' | 'caption';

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
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [now] = useState(() => new Date());

  useEffect(() => {
    if (step === 'selfie') setFacing('front');
    if (step === 'food') setFacing('back');
  }, [step]);

  function accept(shot: Shot) {
    if (step === 'food') {
      setFood(shot);
      setStep('selfie');
    } else {
      setSelfie(shot);
      setStep('caption');
    }
  }

  async function snap() {
    if (!cameraRef.current) return;
    setError(null);
    try {
      setFlash(true);
      buzz.shutter();
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85 });
      setTimeout(() => setFlash(false), 140);
      if (!photo?.uri) throw new Error('No photo captured.');
      accept({ uri: photo.uri, width: photo.width });
    } catch (err) {
      buzz.error();
      setFlash(false);
      setError(err instanceof Error ? err.message : 'Capture failed.');
    }
  }

  async function pickFromLibrary() {
    buzz.select();
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    const asset = result.assets?.[0];
    if (!result.canceled && asset) accept({ uri: asset.uri, width: asset.width });
  }

  async function publish() {
    if (!user || !food) return;
    setPublishing(true);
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
      router.replace('/(tabs)/friends');
    } catch (err) {
      buzz.error();
      setError(err instanceof Error ? err.message : 'Could not post.');
    } finally {
      setPublishing(false);
    }
  }

  if (!permission) return <View style={styles.camRoot} />;

  if (!permission.granted) {
    return (
      <Screen contentStyle={styles.permission}>
        <Text style={styles.permEmoji}>📸</Text>
        <Text style={styles.permTitle}>camera time</Text>
        <Text style={styles.permCopy}>good eats needs your camera to snap what you’re eating.</Text>
        <Button label="Allow camera" onPress={requestPermission} />
        <Button variant="secondary" label="Choose from photos" onPress={pickFromLibrary} />
        <Button variant="ghost" label="Not now" onPress={() => router.back()} />
      </Screen>
    );
  }

  if (step === 'caption') {
    return (
      <Screen scroll contentStyle={styles.review}>
        <View style={styles.reviewTop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={() => router.back()}
            style={styles.roundBtn}
          >
            <Icon ios="xmark" md="close" color={colors.text} size={16} />
          </Pressable>
          <View style={styles.mealChip}>
            <Text style={styles.mealChipText}>
              {mealLabel(now)} · {clockTime(now.toISOString())}
            </Text>
          </View>
          <View style={styles.roundBtnSpacer} />
        </View>

        <Animated.View entering={FadeIn} style={styles.reviewMedia}>
          {food ? <Image source={{ uri: food.uri }} style={styles.reviewFood} /> : null}
          {selfie ? <Image source={{ uri: selfie.uri }} style={styles.reviewSelfie} /> : null}
        </Animated.View>

        <TextField
          value={caption}
          onChangeText={setCaption}
          maxLength={140}
          placeholder="what’s on the plate?"
          returnKeyType="done"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label="Post it" onPress={publish} loading={publishing} />
        <Button
          variant="ghost"
          label="Retake"
          disabled={publishing}
          onPress={() => {
            setFood(null);
            setSelfie(null);
            setStep('food');
          }}
        />
      </Screen>
    );
  }

  return (
    <View style={styles.camRoot}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing={facing} />
      {flash ? <Animated.View entering={FadeIn.duration(60)} exiting={FadeOut} style={styles.flash} /> : null}

      <View style={[styles.camTop, { paddingTop: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={() => router.back()}
          style={styles.glassBtn}
        >
          <Icon ios="xmark" md="close" color="#fff" size={16} />
        </Pressable>
        <View style={styles.stepPill}>
          <Text style={styles.stepText}>{step === 'food' ? 'snap your food' : 'now you (optional)'}</Text>
        </View>
        {step === 'selfie' ? (
          <Pressable accessibilityRole="button" onPress={() => setStep('caption')} style={styles.glassBtnWide}>
            <Text style={styles.skip}>skip</Text>
          </Pressable>
        ) : (
          <View style={styles.glassSpacer} />
        )}
      </View>

      <View style={[styles.camBottom, { paddingBottom: insets.bottom + 24 }]}>
        {error ? <Text style={styles.camError}>{error}</Text> : null}
        <View style={styles.controls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose from photos"
            onPress={pickFromLibrary}
            style={styles.sideBtn}
          >
            <Icon ios="photo.on.rectangle" md="photo_library" color="#fff" size={22} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={step === 'food' ? 'Take photo' : 'Take selfie'}
            onPress={snap}
            style={({ pressed }) => [styles.shutter, pressed && styles.shutterPressed]}
          >
            <View style={styles.shutterInner} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Flip camera"
            onPress={() => {
              buzz.select();
              setFacing((f) => (f === 'back' ? 'front' : 'back'));
            }}
            style={styles.sideBtn}
          >
            <Icon ios="arrow.triangle.2.circlepath.camera" md="cameraswitch" color="#fff" size={22} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const glass = 'rgba(0,0,0,0.38)';

const useStyles = makeStyles((c) => ({
  camRoot: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'space-between',
  },
  flash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#fff',
  },
  camTop: {
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  glassBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: glass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassBtnWide: {
    height: 40,
    minWidth: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: glass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassSpacer: {
    width: 40,
  },
  stepPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: glass,
  },
  stepText: {
    fontFamily: fonts.bold,
    color: '#fff',
    fontSize: 14,
  },
  skip: {
    fontFamily: fonts.bold,
    color: '#fff',
    fontSize: 14,
  },
  camBottom: {
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  camError: {
    fontFamily: fonts.medium,
    color: '#fff',
    textAlign: 'center',
    backgroundColor: 'rgba(214,69,69,0.85)',
    borderRadius: radii.sm,
    padding: spacing.sm,
    overflow: 'hidden',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sideBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: glass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 5,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterPressed: {
    transform: [{ scale: 0.93 }],
  },
  shutterInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#fff',
  },
  permission: {
    justifyContent: 'center',
    gap: spacing.md,
  },
  permEmoji: {
    fontSize: 48,
  },
  permTitle: {
    ...type.title,
    color: c.text,
  },
  permCopy: {
    ...type.body,
    color: c.textMuted,
    marginBottom: spacing.sm,
  },
  review: {
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  reviewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundBtnSpacer: {
    width: 40,
  },
  mealChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: c.accentSoft,
  },
  mealChipText: {
    fontFamily: fonts.bold,
    color: c.accent,
    fontSize: 14,
  },
  reviewMedia: {
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: c.surfaceAlt,
  },
  reviewFood: {
    width: '100%',
    aspectRatio: 4 / 5,
  },
  reviewSelfie: {
    position: 'absolute',
    top: 14,
    left: 14,
    width: 92,
    height: 118,
    borderRadius: radii.sm,
    borderWidth: 2.5,
    borderColor: '#fff',
  },
  error: {
    fontFamily: fonts.medium,
    color: c.danger,
    textAlign: 'center',
  },
}));
