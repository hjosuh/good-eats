import { Platform } from 'react-native';

/**
 * Whether an in-app map can be drawn here. iPhone uses Apple Maps; Android uses an OpenStreetMap map in a web view
 * (components/MapWebView), which needs no Google Maps key. On web, place screens fall back to search results and an
 * "open in Maps" link.
 */
export const canShowMap: boolean = Platform.OS === 'ios' || Platform.OS === 'android';
