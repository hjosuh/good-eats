import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles } from '@/contexts/ThemeContext';
import { imageFade, radii } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { signedSource } from '@/lib/imageSource';

const swap = imageFade(180);

/** 4:5 meal frame: tapping either photo swaps food and selfie; long-pressing (or tapping when there's no selfie) expands. */
export function MealPhoto({
  food,
  selfie,
  onPress,
  style,
}: {
  food: string | null;
  selfie?: string | null;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const [swapped, setSwapped] = useState(false);
  const main = swapped && selfie ? selfie : food;
  const inset = swapped ? food : selfie;
  const canSwap = Boolean(selfie && inset);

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
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  frame: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: radii.md,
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
  pipClip: {
    flex: 1,
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
}));
