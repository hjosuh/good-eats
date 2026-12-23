import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { SwipeBack } from '@/components/ui/SwipeBack';
import { fonts, gutter, imageFade, radii, space, type } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { signedSource } from '@/lib/imageSource';

export type ViewerPhoto = {
  foodUrl: string;
  selfieUrl?: string | null;
  authorName?: string;
  authorAvatar?: string | null;
  meta?: string;
  caption?: string | null;
};

const OPEN = { duration: 240, easing: Easing.out(Easing.cubic) };
const CLOSE = { duration: 170, easing: Easing.in(Easing.cubic) };
const swapFade = imageFade(180);

/** Full-screen expandable photo viewer with smooth fade/scale; tapping either photo swaps food and selfie. */
export function PhotoViewer({ photo, onClose }: { photo: ViewerPhoto | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [mounted, setMounted] = useState(!!photo);
  const [shown, setShown] = useState<ViewerPhoto | null>(photo);
  const [swapped, setSwapped] = useState(false);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (photo) {
      setShown(photo);
      setSwapped(false);
      setMounted(true);
      progress.value = withTiming(1, OPEN);
    } else {
      progress.value = withTiming(0, CLOSE, (done) => {
        if (done) scheduleOnRN(setMounted, false);
      });
    }
  }, [photo, progress]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const stageStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.94 + progress.value * 0.06 }],
  }));

  if (!mounted || !shown) return null;

  const main = swapped && shown.selfieUrl ? shown.selfieUrl : shown.foodUrl;
  const inset = swapped ? shown.foodUrl : shown.selfieUrl;

  const maxFrameWidth = width - 24;
  const maxFrameHeight = Math.max(240, height - insets.top - insets.bottom - 200);
  const frameWidth = Math.min(maxFrameWidth, maxFrameHeight * 0.8);
  const frameHeight = frameWidth * 1.25;

  function toggleSwap() {
    if (!shown?.selfieUrl) return;
    buzz.tap();
    setSwapped((s) => !s);
  }

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <SwipeBack onBack={onClose}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="close photo" />
        </Animated.View>

        <View pointerEvents="box-none" style={styles.overlay}>
          <Animated.View style={[styles.topBar, { paddingTop: Math.max(insets.top, 14) + 8 }, backdropStyle]}>
            <View style={styles.author}>
              {shown.authorName ? <Avatar name={shown.authorName} path={shown.authorAvatar} size={34} /> : null}
              <View style={styles.authorText}>
                {shown.authorName ? (
                  <Text style={styles.authorName} numberOfLines={1}>
                    {shown.authorName.toLowerCase()}
                  </Text>
                ) : null}
                {shown.meta ? <Text style={styles.meta}>{shown.meta}</Text> : null}
              </View>
            </View>

            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="close photo"
              pressedScale={0.9}
              onPress={onClose}
              style={styles.closeBtn}
            >
              <Icon ios="xmark" md="close" color="#fff" size={16} />
            </PressableScale>
          </Animated.View>

          <View pointerEvents="box-none" style={styles.stageWrap}>
            <Animated.View style={[styles.frame, { width: frameWidth, height: frameHeight }, stageStyle]}>
              {shown.selfieUrl ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="swap photos"
                  pressedScale={0.99}
                  onPress={toggleSwap}
                  style={styles.fill}
                >
                  <Image source={signedSource(main)} style={styles.fill} contentFit="cover" transition={swapFade} />
                </PressableScale>
              ) : (
                <Image source={signedSource(main)} style={styles.fill} contentFit="cover" transition={swapFade} />
              )}
              {shown.selfieUrl && inset ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="swap photos"
                  pressedScale={0.94}
                  onPress={toggleSwap}
                  style={styles.pip}
                >
                  <View style={styles.pipClip}>
                    <Image source={signedSource(inset)} style={styles.fill} contentFit="cover" transition={swapFade} />
                  </View>
                </PressableScale>
              ) : null}
            </Animated.View>
          </View>

          <Animated.View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) + 14 }, backdropStyle]}>
            {shown.caption ? <Text style={styles.caption}>{shown.caption}</Text> : null}
            {shown.selfieUrl ? (
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="switch main and selfie photo"
                pressedScale={0.95}
                onPress={toggleSwap}
                style={styles.swapPill}
              >
                <Icon ios="arrow.triangle.2.circlepath" md="cameraswitch" color="rgba(255,255,255,0.85)" size={14} />
                <Text style={styles.swapText}>{swapped ? 'show food' : 'show selfie'}</Text>
              </PressableScale>
            ) : null}
          </Animated.View>
        </View>
      </SwipeBack>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: '#050708',
  },
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
  },
  topBar: {
    paddingHorizontal: gutter,
    paddingBottom: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  author: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  authorText: {
    flex: 1,
    gap: 1,
  },
  authorName: {
    ...type.name,
    color: '#fff',
  },
  meta: {
    ...type.meta,
    color: 'rgba(255,255,255,0.62)',
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  frame: {
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: '#121617',
  },
  fill: {
    width: '100%',
    height: '100%',
  },
  // Shadow lives on the outer view; iOS drops shadows on views that clip.
  pip: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: '24%',
    aspectRatio: 3 / 4,
    borderRadius: radii.sm,
    backgroundColor: '#000',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  pipClip: {
    flex: 1,
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
  bottomBar: {
    paddingHorizontal: gutter + 4,
    paddingTop: space.md,
    alignItems: 'center',
    gap: space.md,
  },
  caption: {
    ...type.body,
    fontSize: 16,
    color: 'rgba(255,255,255,0.92)',
    textAlign: 'center',
  },
  swapPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  swapText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
  },
});
