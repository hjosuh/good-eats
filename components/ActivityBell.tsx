import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { useAuth } from '@/contexts/AuthContext';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts } from '@/constants/theme';
import { unreadActivity } from '@/lib/activity';
import { buzz } from '@/lib/haptics';

/** The feed header's bell: opens the activity inbox and shows how many things are new. */
export function ActivityBell() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const userId = user?.id;
  const [unread, setUnread] = useState(0);

  useFocusEffect(
    useCallback(() => {
      // The feed is mounted for a moment before sign-in opens over it.
      if (!userId) return;
      let alive = true;
      unreadActivity().then(
        (n) => alive && setUnread(n),
        () => undefined
      );
      return () => {
        alive = false;
      };
    }, [userId])
  );

  const label = unread ? `activity, ${unread} new` : 'activity';
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      pressedScale={0.9}
      onPress={() => {
        buzz.tick();
        setUnread(0);
        router.push('/activity');
      }}
      style={styles.bell}
    >
      <Icon ios={unread ? 'bell.badge' : 'bell'} md="notifications" size={20} color={colors.text} />
      {unread ? (
        <View style={styles.badge} importantForAccessibility="no-hide-descendants">
          <Text maxFontSizeMultiplier={1.2} style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
        </View>
      ) : null}
    </PressableScale>
  );
}

const useStyles = makeStyles((c) => ({
  bell: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.fill,
  },
  badge: {
    position: 'absolute',
    top: 0,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.accent,
    borderWidth: 2,
    borderColor: c.bg,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: c.onAccent,
  },
}));
