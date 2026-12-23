import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { makeStyles } from '@/contexts/ThemeContext';
import { fonts } from '@/constants/theme';
import { buzz } from '@/lib/haptics';

export const WHEEL_ROW = 38;
/** Rows in view: the chosen one and a neighbor on each side. */
export const WHEEL_ROWS = 3;

/** A spinning column of choices, like the system time picker. The middle row is the one chosen. */
export function Wheel({
  label,
  items,
  index,
  onChange,
}: {
  /** What a screen reader calls the column, e.g. "hour". */
  label: string;
  items: string[];
  index: number;
  onChange: (index: number) => void;
}) {
  const styles = useStyles();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Fixed at the start: a changing contentOffset would yank the wheel back mid-spin.
  const [start] = useState({ x: 0, y: index * WHEEL_ROW });
  // The row under the band as far as the scroll view knows, so our own updates don't fight a spin in progress.
  const at = useRef(index);

  useEffect(() => {
    if (at.current === index) return;
    at.current = index;
    scroll.current?.scrollTo({ y: index * WHEEL_ROW, animated: true });
  }, [index]);

  function settle(next: number) {
    const row = Math.max(0, Math.min(items.length - 1, next));
    if (row === at.current) return;
    at.current = row;
    buzz.tick();
    onChange(row);
  }

  function nudge(by: number) {
    const next = index + by;
    if (next < 0 || next >= items.length) return;
    onChange(next);
  }

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: items[index] }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={styles.wheel}
    >
      <ScrollView
        ref={scroll}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        snapToInterval={WHEEL_ROW}
        decelerationRate="fast"
        scrollEventThrottle={16}
        contentOffset={start}
        contentContainerStyle={styles.content}
        onLayout={() => scroll.current?.scrollTo({ y: at.current * WHEEL_ROW, animated: false })}
        onScroll={(e) => settle(Math.round(e.nativeEvent.contentOffset.y / WHEEL_ROW))}
      >
        {items.map((item, i) => (
          <Pressable
            key={item}
            onPress={() => scroll.current?.scrollTo({ y: i * WHEEL_ROW, animated: true })}
            style={styles.row}
          >
            <Text style={[styles.text, i === index && styles.textOn]}>{item}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wheel: {
    width: 64,
    height: WHEEL_ROW * WHEEL_ROWS,
  },
  content: {
    paddingVertical: WHEEL_ROW * ((WHEEL_ROWS - 1) / 2),
  },
  row: {
    height: WHEEL_ROW,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontFamily: fonts.medium,
    fontSize: 19,
    fontVariant: ['tabular-nums'],
    color: c.textFaint,
  },
  textOn: {
    fontFamily: fonts.semibold,
    color: c.text,
  },
}));
