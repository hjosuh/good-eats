import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readPrefs, type NotificationKind, type NotificationPrefs } from '@/lib/notificationPrefs';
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

/** Whether the system will still show its permission prompt. Once it has been refused, only Settings can undo that. */
export async function canPromptForPush(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
    return !granted && canAskAgain;
  } catch {
    return true;
  }
}

/** The signed-in user's notification switches. The server enforces them, so they hold on every device. */
export async function loadNotificationPrefs(userId: string): Promise<NotificationPrefs> {
  const { data, error } = await supabase
    .from('notification_prefs')
    .select('posts, nudges, responses, recs, circle')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return readPrefs(data);
}

/** Saves one switch. Only that column is sent, so the others keep their values. */
export async function saveNotificationPref(userId: string, kind: NotificationKind, enabled: boolean) {
  const { error } = await supabase
    .from('notification_prefs')
    .upsert({ user_id: userId, [kind]: enabled }, { onConflict: 'user_id' });
  if (error) throw error;
}

/** Call while still signed in so the row can be deleted under RLS. */
export async function unregisterPush() {
  const token = await AsyncStorage.getItem(TOKEN_KEY).catch(() => null);
  if (!token) return;
  await supabase.from('push_tokens').delete().eq('token', token);
  await AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});
}
