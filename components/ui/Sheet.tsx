import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles } from '@/contexts/ThemeContext';
import { gutter, maxContentWidth, radii } from '@/constants/theme';
import { useHoldUpdates } from '@/lib/appUpdates';

const OPEN = { duration: 300, easing: Easing.out(Easing.cubic) };
const CLOSE = { duration: 200, easing: Easing.in(Easing.cubic) };

/**
 * Bottom sheet that eases up from the edge and keeps rendering until its exit finishes.
 * `onClosed` fires once it is fully gone, so callers can safely present system UI (pickers) next.
 * It rides on top of the keyboard, so text fields inside never end up hidden behind it.
 */
export function Sheet({
  open,
  onClose,
  onClosed,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onClosed?: () => void;
  children: ReactNode;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [mounted, setMounted] = useState(open);
  const [height, setHeight] = useState(480);
  const [keyboard, setKeyboard] = useState(0);
  const progress = useSharedValue(0);
  const lift = useSharedValue(0);
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  useHoldUpdates(open);
  const wasMounted = useRef(open);

  // iOS reports the native dismissal via Modal.onDismiss; elsewhere unmounting is synchronous.
  useEffect(() => {
    if (mounted) wasMounted.current = true;
    else if (wasMounted.current) {
      wasMounted.current = false;
      if (Platform.OS !== 'ios') closedRef.current?.();
    }
  }, [mounted]);

  useEffect(() => {
    if (open) {
      setMounted(true);
      progress.value = withTiming(1, OPEN);
    } else {
      progress.value = withTiming(0, CLOSE, (done) => {
        if (done) scheduleOnRN(setMounted, false);
      });
    }
  }, [open, progress]);

  // Full-screen modal windows don't resize for the keyboard on either platform, so the sheet lifts itself.
  useEffect(() => {
    if (!mounted) return;
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (event) => {
      const next = Math.max(0, window.height - event.endCoordinates.screenY) || event.endCoordinates.height;
      setKeyboard(next);
      lift.value = withTiming(next, { duration: ios ? event.duration || 250 : 160, easing: Easing.out(Easing.cubic) });
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', (event) => {
      setKeyboard(0);
      lift.value = withTiming(0, { duration: ios ? event?.duration || 250 : 160, easing: Easing.out(Easing.cubic) });
    });
    return () => {
      show.remove();
      hide.remove();
      setKeyboard(0);
      lift.value = 0;
    };
  }, [mounted, lift, window.height]);

  const scrim = useAnimatedStyle(() => ({ opacity: progress.value }));
  const dock = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value }] }));
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - progress.value) * height }] }));

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
      onDismiss={Platform.OS === 'ios' ? () => closedRef.current?.() : undefined}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="close" />
      </Animated.View>
      <Animated.View pointerEvents="box-none" style={[styles.dock, dock]}>
        <Animated.View
          onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
          style={[
            styles.panel,
            {
              paddingBottom: keyboard ? 16 : Math.max(insets.bottom, 16) + 16,
              maxHeight: window.height - keyboard - Math.max(insets.top, 20) - 12,
            },
            panel,
          ]}
        >
          <View style={styles.grabber} />
          {children}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  scrim: {
    backgroundColor: c.scrim,
  },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
  },
  panel: {
    width: '100%',
    maxWidth: maxContentWidth,
    backgroundColor: c.surface,
    borderTopLeftRadius: radii.lg + 6,
    borderTopRightRadius: radii.lg + 6,
    paddingHorizontal: gutter,
    paddingTop: 8,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.hairline,
    marginBottom: 16,
  },
}));
