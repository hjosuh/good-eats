import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';
import { refreshRequests } from '@/lib/foodieRequests';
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
  const userId = useAuth().user?.id;
  useEffect(() => {
    if (Platform.OS === 'web') return;
    registerForPush(false);

    openFrom(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(openFrom);
    return () => sub.remove();
  }, []);

  // A request that lands while the app is open shows up on the feed and the Circle tab right away.
  useEffect(() => {
    if (Platform.OS === 'web' || !userId) return;
    const sub = Notifications.addNotificationReceivedListener((notification) => {
      if (notification.request.content.data?.url === '/manage') refreshRequests(userId);
    });
    return () => sub.remove();
  }, [userId]);

  return null;
}
