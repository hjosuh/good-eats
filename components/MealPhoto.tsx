import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles } from '@/contexts/ThemeContext';
import { imageFade, radii } from '@/constants/theme';
import { buzz } from '@/lib/haptics';

const swap = imageFade(180);

/** 4:5 meal frame with an optional selfie inset that trades places with the main photo on tap. */
export function MealPhoto({
  food,
  selfie,
  style,
}: {
  food: string | null;
  selfie?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const [swapped, setSwapped] = useState(false);
  const main = swapped && selfie ? selfie : food;
  const inset = swapped ? food : selfie;

  return (
    <View style={[styles.frame, style]}>
      {main ? (
        <Image source={{ uri: main }} style={styles.fill} contentFit="cover" transition={swap} />
      ) : null}
      {selfie && inset ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Swap photos"
          pressedScale={0.94}
          onPress={() => {
            buzz.tap();
            setSwapped((s) => !s);
          }}
          style={styles.pip}
        >
          <Image source={{ uri: inset }} style={styles.fill} contentFit="cover" transition={swap} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  frame: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: c.fill,
  },
  fill: {
    width: '100%',
    height: '100%',
  },
  pip: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: '27%',
    aspectRatio: 3 / 4,
    borderRadius: radii.md,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#000',
    backgroundColor: '#000',
  },
}));
