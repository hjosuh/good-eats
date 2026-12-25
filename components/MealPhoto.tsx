import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { imageFade, photoControl, radii } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { signedSource } from '@/lib/imageSource';

const swap = imageFade(180);

/** 4:5 meal frame: tapping either photo swaps food and selfie; long-pressing (or tapping when there's no selfie) expands.
 * With `onRetake`, each photo carries its own retake button. */
export function MealPhoto({
  food,
  selfie,
  onPress,
  onRetake,
  retakeDisabled,
  style,
}: {
  food: string | null;
  selfie?: string | null;
  onPress?: () => void;
  onRetake?: (which: 'food' | 'selfie') => void;
  retakeDisabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [swapped, setSwapped] = useState(false);
  const main = swapped && selfie ? selfie : food;
  const inset = swapped ? food : selfie;
  const canSwap = Boolean(selfie && inset);

  // The buttons follow the photos when they swap.
  const mainIs = swapped && selfie ? 'selfie' : 'food';
  const insetIs = mainIs === 'food' ? 'selfie' : 'food';
  const nameOf = (which: 'food' | 'selfie') => (which === 'food' ? 'food photo' : 'selfie');

  function toggle() {
    buzz.tap();
    setSwapped((s) => !s);
  }

  const content = main ? (
    <Image source={signedSource(main)} style={styles.fill} contentFit="cover" transition={swap} />
  ) : null;

  return (
    <View style={[styles.frame, style]}>
      {main && (canSwap || onPress) ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={canSwap ? 'swap photos' : 'expand photo'}
          accessibilityHint={canSwap && onPress ? 'long press to expand' : undefined}
          pressedScale={0.988}
          onPress={canSwap ? toggle : onPress}
          onLongPress={canSwap ? onPress : undefined}
          delayLongPress={320}
          style={styles.fill}
        >
          {content}
        </PressableScale>
      ) : (
        content
      )}
      {canSwap && inset ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="swap photos"
          pressedScale={0.94}
          onPress={(e) => {
            e.stopPropagation?.();
            toggle();
          }}
          style={styles.pip}
        >
          <View style={styles.pipClip}>
            <Image source={signedSource(inset)} style={styles.fill} contentFit="cover" transition={swap} />
          </View>
        </PressableScale>
      ) : null}
      {onRetake && main ? (
        <>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`retake ${nameOf(mainIs)}`}
            pressedScale={0.9}
            hitSlop={6}
            disabled={retakeDisabled}
            onPress={() => onRetake(mainIs)}
            style={[styles.arrow, styles.mainArrow]}
          >
            <Icon ios="arrow.counterclockwise" md="replay" color={photoControl(colors).icon} size={15} />
          </PressableScale>
          {canSwap ? (
            <View pointerEvents="box-none" style={styles.slot}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`retake ${nameOf(insetIs)}`}
                pressedScale={0.9}
                hitSlop={6}
                disabled={retakeDisabled}
                onPress={() => onRetake(insetIs)}
                style={[styles.arrow, styles.insetArrow]}
              >
                <Icon ios="arrow.counterclockwise" md="replay" color={photoControl(colors).icon} size={15} />
              </PressableScale>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  frame: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: c.fill,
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
  // Same spot as `pip`.
  slot: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: '24%',
    aspectRatio: 3 / 4,
  },
  arrow: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: photoControl(c).fill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: photoControl(c).edge,
    // Keeps it above the inset on Android, without a shadow showing through the see-through fill.
    elevation: 8,
    shadowColor: 'transparent',
  },
  mainArrow: {
    right: 12,
    bottom: 12,
  },
  // Inside the inset's corner, so its edge doesn't show through the button.
  insetArrow: {
    right: 5,
    bottom: 5,
  },
  pipClip: {
    flex: 1,
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
}));
