import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { fonts, gutter, imageFade, radii, space, type } from '@/constants/theme';
import { timeAgo } from '@/lib/meals';
import { signedSource } from '@/lib/imageSource';

/** Window rect of the tapped reaction bubble, so the circle can grow out of it and shrink back into it. */
export type PeekOrigin = { x: number; y: number; size: number };

export type ReactionPeekData = {
  photoUrl: string;
  emoji: string;
  name: string;
  createdAt: string;
  own: boolean;
  userId: string;
  origin: PeekOrigin | null;
};

const OPEN = { damping: 18, stiffness: 200, mass: 0.85 };
const BADGE_IN = { damping: 10, stiffness: 280, mass: 0.6 };
const CLOSE = { duration: 210, easing: Easing.inOut(Easing.cubic) };
const CLAMP = Extrapolation.CLAMP;
/** How long to wait after closing before presenting or leaving: the zoom-out plus iOS finishing the dismissal. */
export const PEEK_CLOSE_MS = 320;

function reactedAgo(iso: string) {
  const ago = timeAgo(iso);
  return ago === 'now' ? 'reacted just now' : `reacted ${ago} ago`;
}

/** Circular lightbox for a reaction selfie: springs out of its bubble, pops the emoji in, and zooms back on close. */
export function ReactionPeek({
  peek,
  onClose,
  onEdit,
  onReport,
  onProfile,
}: {
  peek: ReactionPeekData | null;
  onClose: () => void;
  /** Shown as "change reaction" on your own reaction. */
  onEdit?: () => void;
  /** Shown as "report" on someone else's reaction. */
  onReport?: (peek: ReactionPeekData) => void;
  /** Makes someone else's name open their profile. */
  onProfile?: (peek: ReactionPeekData) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [mounted, setMounted] = useState(!!peek);
  const [shown, setShown] = useState<ReactionPeekData | null>(peek);
  const progress = useSharedValue(0);
  const badge = useSharedValue(0);

  useEffect(() => {
    if (peek) {
      setShown(peek);
      setMounted(true);
      progress.value = 0;
      badge.value = 0;
      progress.value = withSpring(1, OPEN);
      badge.value = withDelay(160, withSpring(1, BADGE_IN));
    } else {
      badge.value = withTiming(0, { duration: 110 });
      progress.value = withTiming(0, CLOSE, (done) => {
        if (done) scheduleOnRN(setMounted, false);
      });
    }
  }, [peek, progress, badge]);

  const usable = height - insets.top - insets.bottom;
  const size = Math.round(Math.min(width - 72, usable * 0.46, 340));
  const centerX = width / 2;
  const centerY = insets.top + usable * 0.42;
  const origin = shown?.origin ?? null;
  const fromX = origin ? origin.x + origin.size / 2 - centerX : 0;
  const fromY = origin ? origin.y + origin.size / 2 - centerY : 36;
  const fromScale = origin ? Math.max(origin.size / size, 0.05) : 0.6;
  const badgeSize = Math.round(size * 0.22);
  const badgeOffset = size * 0.8536 - badgeSize / 2;

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0, 1], CLAMP),
  }));
  const circleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, origin ? 0.06 : 0.5], [0, 1], CLAMP),
    transform: [
      { translateX: interpolate(progress.value, [0, 1], [fromX, 0], CLAMP) },
      { translateY: interpolate(progress.value, [0, 1], [fromY, 0], CLAMP) },
      { scale: interpolate(progress.value, [0, 1], [fromScale, 1]) },
    ],
  }));
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(badge.value, [0, 0.4], [0, 1], CLAMP),
    transform: [{ scale: badge.value }, { rotate: `${interpolate(badge.value, [0, 1], [-24, 0])}deg` }],
  }));
  const detailsStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.55, 1], [0, 1], CLAMP),
    transform: [{ translateY: interpolate(progress.value, [0, 1], [14, 0], CLAMP) }],
  }));

  if (!mounted || !shown) return null;

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="close reaction" />
      </Animated.View>

      <Animated.View
        pointerEvents="box-none"
        style={[styles.topBar, { paddingTop: Math.max(insets.top, 14) + 8 }, backdropStyle]}
      >
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="close reaction"
          pressedScale={0.9}
          onPress={onClose}
          style={styles.closeBtn}
        >
          <Icon ios="xmark" md="close" color="#fff" size={16} />
        </PressableScale>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.circleShadow,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            left: centerX - size / 2,
            top: centerY - size / 2,
          },
          circleStyle,
        ]}
      >
        <View style={[styles.circle, { borderRadius: size / 2 }]}>
          <Image
            source={signedSource(shown.photoUrl)}
            style={styles.fill}
            contentFit="cover"
            transition={imageFade(120)}
            accessibilityLabel={`${shown.name}'s reaction selfie`}
          />
        </View>
        <Animated.View
          style={[
            styles.badge,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius: badgeSize / 2,
              left: badgeOffset,
              top: badgeOffset,
            },
            badgeStyle,
          ]}
        >
          <Text style={{ fontSize: Math.round(badgeSize * 0.54) }}>{shown.emoji}</Text>
        </Animated.View>
      </Animated.View>

      <Animated.View pointerEvents="box-none" style={[styles.details, { top: centerY + size / 2 + 26 }, detailsStyle]}>
        {!shown.own && onProfile ? (
          <PressableScale
            accessibilityRole="link"
            accessibilityLabel={`open ${shown.name}'s profile`}
            pressedScale={0.96}
            hitSlop={8}
            onPress={() => onProfile(shown)}
            style={styles.nameLink}
          >
            <Text style={styles.name} numberOfLines={1}>
              {shown.name}
            </Text>
            <Icon ios="chevron.right" md="chevron_right" color="rgba(255,255,255,0.6)" size={13} />
          </PressableScale>
        ) : (
          <Text style={styles.name} numberOfLines={1}>
            {shown.name}
          </Text>
        )}
        <Text style={styles.meta}>{reactedAgo(shown.createdAt)}</Text>
        {shown.own && onEdit ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="change reaction"
            pressedScale={0.95}
            onPress={onEdit}
            style={styles.editPill}
          >
            <Icon ios="face.smiling" md="sentiment_satisfied" color="rgba(255,255,255,0.85)" size={14} />
            <Text style={styles.editText}>change reaction</Text>
          </PressableScale>
        ) : null}
        {!shown.own && onReport ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`report or block ${shown.name}`}
            pressedScale={0.95}
            onPress={() => onReport(shown)}
            style={styles.editPill}
          >
            <Icon ios="flag" md="flag" color="rgba(255,255,255,0.85)" size={13} />
            <Text style={styles.editText}>report</Text>
          </PressableScale>
        ) : null}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(5,7,8,0.9)',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    right: 0,
    paddingHorizontal: gutter,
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
  circleShadow: {
    position: 'absolute',
    backgroundColor: '#121617',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  circle: {
    flex: 1,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.88)',
  },
  fill: {
    width: '100%',
    height: '100%',
  },
  badge: {
    position: 'absolute',
    backgroundColor: '#1A1F21',
    borderWidth: 3,
    borderColor: '#050708',
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: {
    position: 'absolute',
    left: gutter,
    right: gutter,
    alignItems: 'center',
    gap: 3,
  },
  name: {
    ...type.name,
    fontSize: 17,
    color: '#fff',
    flexShrink: 1,
  },
  nameLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  meta: {
    ...type.meta,
    color: 'rgba(255,255,255,0.6)',
  },
  editPill: {
    marginTop: space.md,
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
  editText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
  },
});
