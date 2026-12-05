import { Pressable, Text, View } from 'react-native';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, radii } from '@/constants/theme';
import { buzz } from '@/lib/haptics';

const TABS: Record<string, { label: string; ios: SFSymbol; md: AndroidSymbol }> = {
  index: { label: 'Eat', ios: 'fork.knife.circle.fill', md: 'restaurant' },
  friends: { label: 'Feed', ios: 'square.stack.fill', md: 'dynamic_feed' },
  manage: { label: 'Circle', ios: 'person.2.fill', md: 'group' },
  profile: { label: 'You', ios: 'person.crop.circle.fill', md: 'account_circle' },
};

/** Android + web: floating pill tab bar. iOS uses the native bar (AppTabs.ios.tsx). */
export function AppTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <FloatingTabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Eat' }} />
      <Tabs.Screen name="friends" options={{ title: 'Feed' }} />
      <Tabs.Screen name="manage" options={{ title: 'Circle' }} />
      <Tabs.Screen name="profile" options={{ title: 'You' }} />
    </Tabs>
  );
}

function FloatingTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) + 4 }]}>
      <View style={styles.bar}>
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
                  buzz.select();
                  navigateToTab(route.key);
                }
              }}
              style={styles.slot}
            >
              <Animated.View
                layout={LinearTransition.springify().damping(18)}
                style={[styles.item, focused && styles.itemActive]}
              >
                <Icon ios={tab.ios} md={tab.md} color={focused ? colors.accent : colors.textMuted} size={22} />
                {focused ? <Text style={styles.label}>{tab.label}</Text> : null}
              </Animated.View>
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
    alignItems: 'center',
    gap: 4,
    padding: 6,
    borderRadius: radii.pill,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: c.shadow,
    shadowOpacity: c.scheme === 'dark' ? 0.5 : 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  slot: {
    borderRadius: radii.pill,
  },
  item: {
    height: 52,
    minWidth: 56,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  itemActive: {
    backgroundColor: c.accentSoft,
    paddingHorizontal: 18,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: c.accent,
    letterSpacing: -0.2,
  },
}));
