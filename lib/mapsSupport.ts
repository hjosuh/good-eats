import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Whether an in-app map can be drawn here. iPhone always can (Apple Maps). Android draws Google Maps, whose SDK
 * crashes without an API key, so the key must be baked into the build (see app.config.js); Expo Go brings its own.
 * Everywhere else, place screens fall back to search results and an "open in Maps" link.
 */
export const canShowMap: boolean =
  Platform.OS === 'ios' ||
  (Platform.OS === 'android' &&
    (Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
      Constants.expoConfig?.extra?.hasGoogleMapsKey === true));
