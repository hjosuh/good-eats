import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';

const TOKEN_KEY = 'goodeats.pushToken';

export type PushStatus = 'enabled' | 'denied' | 'unavailable';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

function easProjectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/**
 * Asks for permission, gets this device's Expo push token and stores it for the signed-in user.
 * Returns 'unavailable' on web, simulators, Expo Go on Android, or before `eas init` adds a projectId.
 */
export async function registerForPush(ask = true): Promise<PushStatus> {
  if (Platform.OS === 'web') return 'unavailable';

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'good eats',
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#0B5F54',
      });
    }

    let { granted } = await Notifications.getPermissionsAsync();
    if (!granted && ask) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return 'denied';

    const projectId = easProjectId();
    if (!projectId) {
      console.info('Push disabled: run `npx eas init` to add an EAS projectId to app.json.');
      return 'unavailable';
    }

    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    const { error } = await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: Platform.OS,
    });
    if (error) throw error;
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return 'enabled';
  } catch (err) {
    console.info('Push unavailable:', err instanceof Error ? err.message : err);
    return 'unavailable';
  }
}

/** Call while still signed in so the row can be deleted under RLS. */
export async function unregisterPush() {
  const token = await AsyncStorage.getItem(TOKEN_KEY).catch(() => null);
  if (!token) return;
  await supabase.from('push_tokens').delete().eq('token', token);
  await AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});
}
