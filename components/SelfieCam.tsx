import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { errorText } from '@/lib/copy';
import type { Shot } from '@/lib/upload';

/**
 * Round front-camera viewfinder for reaction selfies. There is intentionally no library option.
 * Android draws the preview on a SurfaceView that ignores rounded clipping, so a ring in
 * `maskColor` covers the square corners there; iOS and web clip with the border radius.
 */
export function SelfieCam({
  size = 176,
  maskColor,
  onShot,
  onCancel,
}: {
  size?: number;
  maskColor: string;
  onShot: (shot: Shot) => void;
  onCancel: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [snapping, setSnapping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const [asking, setAsking] = useState(false);

  const ask = useCallback(() => {
    setAsked(true);
    setAsking(true);
    requestPermission().finally(() => setAsking(false));
  }, [requestPermission]);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && !asked) ask();
  }, [permission, asked, ask]);

  async function snap() {
    if (!camera.current || snapping) return;
    buzz.tap();
    setError(null);
    setSnapping(true);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.8 });
      if (!photo?.uri) throw new Error('no photo captured.');
      onShot({ uri: photo.uri, width: photo.width });
    } catch (err) {
      buzz.error();
      setError(errorText(err, 'could not take your selfie.'));
    } finally {
      setSnapping(false);
    }
  }

  const granted = !!permission?.granted;
  const blocked = !!permission && !permission.granted && !asking && (asked || !permission.canAskAgain);
  const ring = Math.ceil(size * 0.25);

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.finder,
          { width: size, height: size, borderRadius: Platform.OS === 'android' ? 0 : size / 2 },
        ]}
      >
        {granted ? (
          <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="front" />
        ) : (
          <View style={[styles.placeholder, { borderRadius: size / 2 }]}>
            {blocked ? (
              <Icon ios="video.slash" md="videocam_off" color={colors.textFaint} size={26} />
            ) : (
              <ActivityIndicator color={colors.textMuted} />
            )}
          </View>
        )}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: -ring,
            left: -ring,
            width: size + ring * 2,
            height: size + ring * 2,
            borderRadius: size / 2 + ring,
            borderWidth: ring,
            borderColor: maskColor,
          }}
        />
        <View pointerEvents="none" style={[styles.edge, { borderRadius: size / 2 }]} />
      </View>

      {blocked ? (
        <View style={styles.blocked}>
          <Text style={styles.note}>camera access is off. reactions are selfies only.</Text>
          {permission?.canAskAgain ? (
            <PressableScale accessibilityRole="button" hitSlop={8} onPress={ask}>
              <Text style={styles.link}>allow camera</Text>
            </PressableScale>
          ) : Platform.OS !== 'web' ? (
            <PressableScale accessibilityRole="button" hitSlop={8} onPress={() => Linking.openSettings()}>
              <Text style={styles.link}>open settings</Text>
            </PressableScale>
          ) : null}
        </View>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <View style={styles.controls}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="cancel selfie"
          hitSlop={10}
          pressedScale={0.94}
          onPress={() => {
            buzz.tick();
            onCancel();
          }}
          style={styles.side}
        >
          <Text style={styles.cancel}>cancel</Text>
        </PressableScale>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="take selfie"
          accessibilityState={{ disabled: !granted || snapping, busy: snapping }}
          disabled={!granted || snapping}
          pressedScale={0.9}
          onPress={snap}
          style={[styles.shutter, (!granted || snapping) && styles.shutterOff]}
        >
          <View style={styles.shutterInner} />
        </PressableScale>
        <View style={styles.side} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    alignItems: 'center',
    gap: space.md,
    paddingTop: space.xs,
  },
  finder: {
    overflow: 'hidden',
    backgroundColor: c.fill,
  },
  placeholder: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.fill,
  },
  edge: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1.5,
    borderColor: c.accent,
  },
  blocked: {
    alignItems: 'center',
    gap: 4,
  },
  note: {
    ...type.meta,
    color: c.textMuted,
    textAlign: 'center',
  },
  link: {
    ...type.meta,
    color: c.accent,
  },
  error: {
    ...type.meta,
    color: c.danger,
    textAlign: 'center',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    justifyContent: 'space-between',
  },
  side: {
    width: 64,
  },
  cancel: {
    ...type.meta,
    color: c.textMuted,
  },
  shutter: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: c.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOff: {
    opacity: 0.35,
  },
  shutterInner: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.text,
  },
}));
