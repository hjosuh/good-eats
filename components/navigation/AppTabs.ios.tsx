import { router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useTheme } from '@/contexts/ThemeContext';
import { fonts } from '@/constants/theme';
import { useFoodieRequests } from '@/lib/foodieRequests';
import { buzz } from '@/lib/haptics';

/** The system bar has no haptics of its own. */
const tick = { tabPress: () => buzz.tick() };

/** iOS: system tab bar (Liquid Glass on iOS 26+). */
export function AppTabs() {
  const { colors } = useTheme();
  const waiting = useFoodieRequests().length;
  return (
    <NativeTabs
      tintColor={colors.accent}
      labelStyle={{ fontFamily: fonts.semibold, fontSize: 10 }}
      minimizeBehavior="onScrollDown"
    >
      <NativeTabs.Trigger name="index" listeners={tick}>
        <NativeTabs.Trigger.Icon sf={{ default: 'fork.knife', selected: 'fork.knife' }} />
        <NativeTabs.Trigger.Label>feed</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="manage" listeners={tick}>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} />
        <NativeTabs.Trigger.Label>circle</NativeTabs.Trigger.Label>
        {/* Left out at zero: the bar shows any text a badge is given, even with `hidden` set. */}
        {waiting ? <NativeTabs.Trigger.Badge>{String(waiting)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      {/* `disabled` keeps the native bar from selecting it; the press still arrives here. */}
      <NativeTabs.Trigger
        name="eats"
        disabled
        listeners={{
          tabPress: () => {
            buzz.tap();
            router.push('/capture');
          },
        }}
      >
        <NativeTabs.Trigger.Icon sf={{ default: 'camera', selected: 'camera.fill' }} />
        <NativeTabs.Trigger.Label>eats</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="recs" listeners={tick}>
        <NativeTabs.Trigger.Icon sf={{ default: 'star', selected: 'star.fill' }} />
        <NativeTabs.Trigger.Label>recs</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile" listeners={tick}>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} />
        <NativeTabs.Trigger.Label>you</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
