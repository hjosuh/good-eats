import { View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import type { StoryInk } from '@/constants/theme';

/** The wrapped motif: a big plate, drawn as three flat rims. Position it from the parent; it's only decoration. */
export function Plate({ size, ink, x, y, still }: { size: number; ink: StoryInk; x: number; y: number; still?: boolean }) {
  const rim = (scale: number) => {
    const d = size * scale;
    const at = (size - d) / 2;
    return { position: 'absolute', left: at, top: at, width: d, height: d, borderRadius: d / 2, backgroundColor: ink.shape } as const;
  };
  return (
    <Animated.View
      entering={still ? undefined : ZoomIn.duration(900)}
      pointerEvents="none"
      accessible={false}
      style={{ position: 'absolute', left: x, top: y, width: size, height: size }}
    >
      <View style={rim(1)} />
      <View style={rim(0.74)} />
      <View style={rim(0.68)} />
    </Animated.View>
  );
}
