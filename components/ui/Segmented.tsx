import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { makeStyles } from '@/contexts/ThemeContext';
import { fonts, radii } from '@/constants/theme';
import { buzz } from '@/lib/haptics';

const PAD = 3;

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  tone = 'canvas',
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  /** 'raised' for controls sitting on a sheet, whose surface matches the canvas track in dark mode. */
  tone?: 'canvas' | 'raised';
}) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const segment = width ? (width - PAD * 2) / options.length : 0;
  const x = useSharedValue(0);

  useEffect(() => {
    x.value = withTiming(index * segment, { duration: 220, easing: Easing.out(Easing.cubic) });
  }, [index, segment, x]);

  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View style={[styles.track, tone === 'raised' && styles.trackRaised]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {segment ? <Animated.View style={[styles.thumb, tone === 'raised' && styles.thumbRaised, { width: segment }, indicator]} /> : null}
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (active) return;
              buzz.tick();
              onChange(o.value);
            }}
            style={styles.item}
          >
            <Text style={[styles.text, active && styles.textActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  track: {
    flexDirection: 'row',
    padding: PAD,
    borderRadius: radii.md,
    backgroundColor: c.scheme === 'dark' ? c.surface : c.fill,
  },
  trackRaised: {
    backgroundColor: c.fill,
  },
  thumb: {
    position: 'absolute',
    top: PAD,
    bottom: PAD,
    left: PAD,
    borderRadius: radii.md - 3,
    backgroundColor: c.scheme === 'dark' ? '#2C2722' : c.surface,
    shadowColor: '#000',
    shadowOpacity: c.scheme === 'dark' ? 0.2 : 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  thumbRaised: {
    backgroundColor: c.scheme === 'dark' ? '#38312A' : c.surface,
  },
  item: {
    flex: 1,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.textMuted,
  },
  textActive: {
    fontFamily: fonts.semibold,
    color: c.text,
  },
}));
