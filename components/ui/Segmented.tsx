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
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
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
    <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {segment ? <Animated.View style={[styles.thumb, { width: segment }, indicator]} /> : null}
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
    borderRadius: radii.pill,
    backgroundColor: c.fill,
  },
  thumb: {
    position: 'absolute',
    top: PAD,
    bottom: PAD,
    left: PAD,
    borderRadius: radii.pill,
    backgroundColor: c.scheme === 'dark' ? c.textFaint : c.surface,
    shadowColor: '#000',
    shadowOpacity: c.scheme === 'dark' ? 0 : 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  item: {
    flex: 1,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.textMuted,
  },
  textActive: {
    fontFamily: fonts.semibold,
    color: c.text,
  },
}));
