import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { radii } from '@/constants/theme';
import { buzz } from '@/lib/haptics';

const TABS: Record<string, { label: string; ios: SFSymbol; md: AndroidSymbol }> = {
  index: { label: 'Feed', ios: 'fork.knife', md: 'restaurant' },
  manage: { label: 'Circle', ios: 'person.2.fill', md: 'group' },
  profile: { label: 'You', ios: 'person.crop.circle.fill', md: 'account_circle' },
};

const SLOT = 64;
const PAD = 4;

/** Android + web: compact floating pill. iOS uses the native bar (AppTabs.ios.tsx). */
export function AppTabs() {
  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: 'fade' }}
      tabBar={(props) => <PillTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'Feed' }} />
      <Tabs.Screen name="manage" options={{ title: 'Circle' }} />
      <Tabs.Screen name="profile" options={{ title: 'You' }} />
    </Tabs>
  );
}

function PillTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const x = useSharedValue(state.index * SLOT);

  useEffect(() => {
    x.value = withTiming(state.index * SLOT, { duration: 240, easing: Easing.out(Easing.cubic) });
  }, [state.index, x]);

  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) + 4 }]}>
      <View style={styles.bar}>
        <Animated.View style={[styles.indicator, indicator]} />
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const focused = state.index === index;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={tab.label}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) {
                  buzz.tick();
                  navigateToTab(route.key);
                }
              }}
              style={styles.slot}
            >
              <Icon ios={tab.ios} md={tab.md} color={focused ? colors.accent : colors.textMuted} size={22} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  bar: {
    flexDirection: 'row',
    padding: PAD,
    borderRadius: radii.pill,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.hairline,
    shadowColor: '#000',
    shadowOpacity: c.scheme === 'dark' ? 0.4 : 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  indicator: {
    position: 'absolute',
    top: PAD,
    left: PAD,
    width: SLOT,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: c.accentSoft,
  },
  slot: {
    width: SLOT,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
