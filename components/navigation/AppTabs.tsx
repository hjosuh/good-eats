import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { barFill, fonts, radii } from '@/constants/theme';
import { useFoodieRequests } from '@/lib/foodieRequests';
import { buzz } from '@/lib/haptics';

type Tab = { label: string; ios: SFSymbol; md: AndroidSymbol; action?: boolean };

const TABS: Record<string, Tab> = {
  index: { label: 'feed', ios: 'fork.knife', md: 'restaurant' },
  manage: { label: 'circle', ios: 'person.2.fill', md: 'group' },
  eats: { label: 'eats', ios: 'camera.fill', md: 'photo_camera', action: true },
  recs: { label: 'recs', ios: 'star.fill', md: 'star' },
  profile: { label: 'you', ios: 'person.crop.circle.fill', md: 'account_circle' },
};

const MAX_SLOT = 64;
const SLOT_HEIGHT = 50;
const PAD = 4;
const SIDE_MARGIN = 16;

/** Android + web: compact floating pill. iOS uses the native bar (AppTabs.ios.tsx). */
export function AppTabs() {
  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: 'fade' }}
      tabBar={(props) => <PillTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'feed' }} />
      <Tabs.Screen name="manage" options={{ title: 'circle' }} />
      <Tabs.Screen
        name="eats"
        options={{ title: 'eats' }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            buzz.tap();
            router.push('/capture');
          },
        }}
      />
      <Tabs.Screen name="recs" options={{ title: 'recs' }} />
      <Tabs.Screen name="profile" options={{ title: 'you' }} />
    </Tabs>
  );
}

function PillTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const waiting = useFoodieRequests().length;
  const count = state.routes.filter((route) => TABS[route.name]).length;
  // Five 64pt slots overflow small phones (320pt), so shrink to fit.
  const slot = Math.min(MAX_SLOT, Math.floor((width - SIDE_MARGIN * 2 - PAD * 2 - 2) / Math.max(count, 1)));

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) + 4 }]}>
      <View style={styles.bar}>
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const focused = state.index === index;
          const badge = route.name === 'manage' ? waiting : 0;
          const tint = focused ? colors.accent : colors.textMuted;
          return (
            <Pressable
              key={route.key}
              accessibilityRole={tab.action ? 'button' : 'tab'}
              accessibilityState={tab.action ? undefined : { selected: focused }}
              accessibilityLabel={
                tab.action
                  ? 'eats, open camera'
                  : badge
                    ? `${tab.label}, ${badge} ${badge === 1 ? 'request' : 'requests'}`
                    : tab.label
              }
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) {
                  buzz.tick();
                  navigateToTab(route.key);
                }
              }}
              style={({ pressed }) => [styles.slot, { width: slot }, pressed && styles.pressed]}
            >
              {tab.action ? (
                <View style={styles.action}>
                  <Icon ios={tab.ios} md={tab.md} color={colors.onAccent} size={21} />
                </View>
              ) : (
                <>
                  <Icon ios={tab.ios} md={tab.md} color={tint} size={21} />
                  <Text maxFontSizeMultiplier={1.3} style={[styles.label, { color: tint }]} numberOfLines={1}>
                    {tab.label}
                  </Text>
                  {badge ? (
                    <View style={styles.badge}>
                      <Text maxFontSizeMultiplier={1.2} style={styles.badgeText}>
                        {badge > 9 ? '9+' : badge}
                      </Text>
                    </View>
                  ) : null}
                </>
              )}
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
  // No active pill: the accent tint alone marks the current tab.
  bar: {
    flexDirection: 'row',
    padding: PAD,
    borderRadius: radii.pill,
    backgroundColor: barFill(c),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.scheme === 'dark' ? 'rgba(243,245,244,0.12)' : 'rgba(13,20,18,0.10)',
    shadowColor: '#000',
    shadowOpacity: c.scheme === 'dark' ? 0.45 : 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(24px)' } as object) : null),
  },
  slot: {
    height: SLOT_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  pressed: {
    opacity: 0.7,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    letterSpacing: 0.1,
  },
  badge: {
    position: 'absolute',
    top: 2,
    left: '50%',
    marginLeft: 5,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.accent,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: c.onAccent,
  },
  action: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
