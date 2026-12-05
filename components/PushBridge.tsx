import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { registerForPush } from '@/lib/push';

const ROUTES: Record<string, Href> = {
  '/': '/(tabs)',
  '/friends': '/(tabs)',
  '/capture': '/capture',
  '/manage': '/(tabs)/manage',
};

function openFrom(response: Notifications.NotificationResponse | null | undefined) {
  const url = response?.notification.request.content.data?.url;
  const href = typeof url === 'string' ? ROUTES[url] : undefined;
  if (href) router.push(href);
}

/** Registers the device for push once signed in and routes notification taps. */
export function PushBridge() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    registerForPush();

    openFrom(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(openFrom);
    return () => sub.remove();
  }, []);

  return null;
}
