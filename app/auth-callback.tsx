import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { colors } from '@/constants/theme';
import { createSessionFromUrl } from '@/lib/auth';

/** Landing route for `goodeats://auth-callback` when the OS hands the OAuth redirect to the app. */
export default function AuthCallback() {
  const url = Linking.useURL();

  useEffect(() => {
    if (!url) return;
    createSessionFromUrl(url)
      .catch((err) => console.warn('OAuth callback failed', err))
      .finally(() => router.replace('/'));
  }, [url]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.charcoal }}>
      <ActivityIndicator color={colors.amber} />
    </View>
  );
}
