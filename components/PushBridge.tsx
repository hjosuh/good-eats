import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { registerForPush } from '@/lib/push';
import { pushRoute } from '@/lib/scores';

function openFrom(response: Notifications.NotificationResponse | null | undefined) {
  const data = response?.notification.request.content.data;
  const href = pushRoute(data?.url, data?.postId);
  if (href) router.push(href as Href);
}

/**
 * Registers the device for push once signed in (without asking: the feed asks after your first plate, with
 * a word on why) and routes notification taps.
 */
export function PushBridge() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    registerForPush(false);

    openFrom(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(openFrom);
    return () => sub.remove();
  }, []);

  return null;
}
