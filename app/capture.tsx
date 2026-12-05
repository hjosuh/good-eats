import { useEffect, useRef, useState } from 'react';
import {
  Image,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { useAuth } from '@/contexts/AuthContext';
import { colors, fonts, radii, spacing } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { foodPublicPath, supabase } from '@/lib/supabase';
import { utcToday } from '@/lib/windows';

type Step = 'food' | 'selfie' | 'caption';

export default function CaptureScreen() {
  const { user } = useAuth();
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [step, setStep] = useState<Step>('food');
  const [foodUri, setFoodUri] = useState<string | null>(null);
  const [selfieUri, setSelfieUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const [flashOn, setFlashOn] = useState(false);

  useEffect(() => {
    if (step === 'selfie') setFacing('front');
    if (step === 'food') setFacing('back');
  }, [step]);

  async function snap() {
    if (!cameraRef.current) return;
    try {
      setFlashOn(true);
      buzz.shutter();
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        skipProcessing: true,
      });
      setTimeout(() => setFlashOn(false), 120);
      if (!photo?.uri) throw new Error('No photo captured.');
      if (step === 'food') {
        setFoodUri(photo.uri);
        setStep('selfie');
      } else if (step === 'selfie') {
        setSelfieUrl(photo.uri);
        setStep('caption');
      }
    } catch (err) {
      buzz.error();
      setError(err instanceof Error ? err.message : 'Capture failed.');
      setFlashOn(false);
    }
  }

  async function uploadUri(uri: string, path: string) {
    const response = await fetch(uri);
    const blob = await response.blob();
    const { error: uploadError } = await supabase.storage.from('food-posts').upload(path, blob, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    if (uploadError) throw uploadError;
    return path;
  }

  async function publish() {
    if (!user || !foodUri) return;
    setPublishing(true);
    setError(null);
    try {
      const day = utcToday();
      const foodPath = foodPublicPath(user.id, day, 'food');
      await uploadUri(foodUri, foodPath);
      let selfiePath: string | null = null;
      if (selfieUri) {
        selfiePath = foodPublicPath(user.id, day, 'selfie');
        await uploadUri(selfieUri, selfiePath);
      }

      const { error: insertError } = await supabase.from('posts').upsert(
        {
          user_id: user.id,
          window_date: day,
          food_path: foodPath,
          selfie_path: selfiePath,
          caption: caption.trim() || null,
        },
        { onConflict: 'user_id,window_date' }
      );
      if (insertError) throw insertError;

      buzz.success();
      router.replace('/(tabs)/friends');
    } catch (err) {
      buzz.error();
      setError(err instanceof Error ? err.message : 'Could not publish.');
    } finally {
      setPublishing(false);
    }
  }

  if (!permission) {
    return <View style={styles.permission} />;
  }

  if (!permission.granted) {
    return (
      <View style={styles.permission}>
        <Text style={styles.permissionTitle}>Camera access</Text>
        <Text style={styles.permissionCopy}>Good Eats needs the camera to snap today’s meal.</Text>
        <Button label="Allow camera" onPress={requestPermission} />
        <Button variant="ghost" label="Cancel" onPress={() => router.back()} />
      </View>
    );
  }

  if (step === 'caption') {
    return (
      <View style={styles.review}>
        <Animated.View entering={FadeIn} style={styles.reviewMedia}>
          {foodUri ? <Image source={{ uri: foodUri }} style={styles.reviewFood} /> : null}
          {selfieUri ? <Image source={{ uri: selfieUri }} style={styles.reviewSelfie} /> : null}
        </Animated.View>
        <TextField
          label="Caption"
          value={caption}
          onChangeText={setCaption}
          maxLength={140}
          placeholder="What’s on the plate?"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label="Post to the table" onPress={publish} loading={publishing} />
        <Button
          variant="ghost"
          label="Retake food"
          onPress={() => {
            setFoodUri(null);
            setSelfieUrl(null);
            setStep('food');
          }}
        />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing={facing} />
      {flashOn ? <Animated.View entering={ZoomIn.duration(80)} style={styles.flash} /> : null}

      <View style={[styles.topBar, { width }]}>
        <Button variant="ghost" label="Close" onPress={() => router.back()} style={styles.chip} />
        <Text style={styles.stepLabel}>{step === 'food' ? 'Food' : 'Selfie (optional)'}</Text>
        {step === 'selfie' ? (
          <Button
            variant="ghost"
            label="Skip"
            onPress={() => setStep('caption')}
            style={styles.chip}
          />
        ) : (
          <View style={styles.chipSpacer} />
        )}
      </View>

      <View style={styles.bottom}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Animated.View entering={FadeIn}>
          <Button label={step === 'food' ? 'Shutter' : 'Snap selfie'} onPress={snap} />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'space-between',
  },
  flash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#fff',
    opacity: 0.85,
  },
  topBar: {
    paddingTop: 56,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stepLabel: {
    fontFamily: fonts.bodyBold,
    color: colors.cream,
    fontSize: 14,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(20,17,15,0.45)',
  },
  chipSpacer: {
    width: 84,
  },
  bottom: {
    padding: spacing.lg,
    paddingBottom: 40,
    gap: spacing.sm,
  },
  permission: {
    flex: 1,
    backgroundColor: colors.charcoal,
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
  },
  permissionTitle: {
    fontFamily: fonts.displaySoft,
    color: colors.cream,
    fontSize: 28,
  },
  permissionCopy: {
    fontFamily: fonts.body,
    color: colors.creamMuted,
    fontSize: 15,
    marginBottom: spacing.sm,
  },
  review: {
    flex: 1,
    backgroundColor: colors.charcoal,
    padding: spacing.lg,
    paddingTop: 64,
    gap: spacing.md,
  },
  reviewMedia: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.charcoalSoft,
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
    borderWidth: 2,
    borderColor: colors.cream,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.danger,
    textAlign: 'center',
  },
});
