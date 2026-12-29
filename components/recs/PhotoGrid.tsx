import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles } from '@/contexts/ThemeContext';
import { fonts, imageFade, motion, radii, space } from '@/constants/theme';
import { buzz } from '@/lib/haptics';
import { slotAt, slotOrigin, type Grid } from '@/lib/photoOrder';
import { reviewPhotoUrl } from '@/lib/recs';

const GAP = space.sm;
const HOLD_MS = 220;
const SLIDE = { duration: 200 };

/**
 * The photos of a review being written, all in view at once. Hold one and drag it to change the order; screen readers
 * get "move earlier" and "move later" actions. Children (placeholders, add buttons) fill the slots after the photos.
 */
export function PhotoGrid({
  photos,
  onMove,
  onRemove,
  children,
}: {
  photos: string[];
  onMove: (path: string, to: number) => void;
  onRemove: (path: string) => void;
  children?: ReactNode;
}) {
  const [width, setWidth] = useState(0);
  // The drawing order when a drag began. A view that changes places among its siblings loses the finger, so while one
  // is held only the slots change.
  const [held, setHeld] = useState<string[] | null>(null);
  const columns = width > 480 ? 6 : 3;
  const grid: Grid = { columns, tile: Math.floor((width - GAP * (columns - 1)) / columns), gap: GAP };
  const extras = Children.toArray(children);
  const rows = Math.ceil((photos.length + extras.length) / columns);
  const drawn = held
    ? [...held.filter((p) => photos.includes(p)), ...photos.filter((p) => !held.includes(p))]
    : photos;

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ height: Math.max(0, rows * (grid.tile + GAP) - GAP) }}
    >
      {width > 0
        ? drawn.map((path) => (
            <PhotoTile
              key={path}
              path={path}
              slot={photos.indexOf(path)}
              count={photos.length}
              grid={grid}
              onHold={(on) => setHeld(on ? photos : null)}
              onMove={onMove}
              onRemove={onRemove}
            />
          ))
        : null}
      {width > 0
        ? extras.map((extra, i) => {
            const { x, y } = slotOrigin(photos.length + i, grid);
            return (
              <View key={`extra-${i}`} style={{ position: 'absolute', left: x, top: y, width: grid.tile, height: grid.tile }}>
                {extra}
              </View>
            );
          })
        : null}
    </View>
  );
}

function PhotoTile({
  path,
  slot,
  count,
  grid,
  onHold,
  onMove,
  onRemove,
}: {
  path: string;
  slot: number;
  count: number;
  grid: Grid;
  onHold: (on: boolean) => void;
  onMove: (path: string, to: number) => void;
  onRemove: (path: string) => void;
}) {
  const styles = useStyles();
  const home = slotOrigin(slot, grid);
  const x = useSharedValue(home.x);
  const y = useSharedValue(home.y);
  const fromX = useSharedValue(0);
  const fromY = useSharedValue(0);
  const over = useSharedValue(slot);
  const lift = useSharedValue(0);
  const dragging = useRef(false);
  const latest = useRef(home);
  latest.current = home;

  function settle() {
    x.value = withTiming(latest.current.x, SLIDE);
    y.value = withTiming(latest.current.y, SLIDE);
  }

  // Slides over when another photo takes its slot. The one being held stays with the finger.
  useEffect(() => {
    if (!dragging.current) settle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home.x, home.y]);

  function pick() {
    dragging.current = true;
    buzz.tap();
    onHold(true);
  }

  function moveTo(to: number) {
    // One last move can arrive after letting go.
    if (!dragging.current) return;
    buzz.tick();
    onMove(path, to);
  }

  function drop() {
    if (!dragging.current) return;
    dragging.current = false;
    buzz.soft();
    onHold(false);
    settle();
  }

  const pan = usePanGesture({
    enabled: count > 1,
    maxPointers: 1,
    // A quick swipe still scrolls the page.
    activateAfterLongPress: HOLD_MS,
    onActivate: () => {
      fromX.value = x.value;
      fromY.value = y.value;
      over.value = slot;
      lift.value = withTiming(1, motion.release);
      scheduleOnRN(pick);
    },
    onUpdate: (e) => {
      x.value = fromX.value + e.translationX;
      y.value = fromY.value + e.translationY;
      const to = slotAt(x.value, y.value, count, grid);
      if (to === over.value) return;
      over.value = to;
      scheduleOnRN(moveTo, to);
    },
    onFinalize: () => {
      lift.value = withTiming(0, SLIDE);
      scheduleOnRN(drop);
    },
  });

  const moving = useAnimatedStyle(() => ({
    zIndex: lift.value > 0 ? 1 : 0,
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: 1 + lift.value * 0.06 }],
  }));

  return (
    <Animated.View style={[styles.tile, { width: grid.tile, height: grid.tile }, moving]}>
      <GestureDetector gesture={pan}>
        <View
          collapsable={false}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`photo ${slot + 1} of ${count}${slot === 0 ? ', cover' : ''}`}
          accessibilityActions={[
            ...(slot > 0 ? [{ name: 'earlier', label: 'move earlier' }] : []),
            ...(slot < count - 1 ? [{ name: 'later', label: 'move later' }] : []),
          ]}
          onAccessibilityAction={(event) => {
            buzz.tick();
            onMove(path, slot + (event.nativeEvent.actionName === 'earlier' ? -1 : 1));
          }}
          style={styles.photo}
        >
          {/* A browser would start dragging the picture itself. */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Image
              source={{ uri: reviewPhotoUrl(path) }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={imageFade(160)}
            />
          </View>
        </View>
      </GestureDetector>
      {slot === 0 && count > 1 ? (
        <View pointerEvents="none" style={styles.cover}>
          <Text maxFontSizeMultiplier={1.3} style={styles.coverText}>
            cover
          </Text>
        </View>
      ) : null}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`remove photo ${slot + 1}`}
        hitSlop={6}
        pressedScale={0.9}
        onPress={() => onRemove(path)}
        style={styles.remove}
      >
        <Icon ios="xmark" md="close" size={11} color="#FFFFFF" />
      </PressableScale>
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  tile: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  photo: {
    flex: 1,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: c.fill,
  },
  cover: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  coverText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#FFFFFF',
  },
  remove: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
