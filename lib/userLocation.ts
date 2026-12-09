import * as Location from 'expo-location';
import { Platform } from 'react-native';
import type { Point } from './places';

export type UserPoint =
  | { ok: true; point: Point }
  // `denied` can still be asked again; `blocked` can only be changed in the system settings.
  | { ok: false; reason: 'denied' | 'blocked' | 'unavailable' };

const RECENT_MS = 10 * 60 * 1000;
const FIX_TIMEOUT_MS = 8000;

function pointOf(position: Location.LocationObject): Point {
  return { lat: position.coords.latitude, lng: position.coords.longitude };
}

// A position fix can hang for a long time indoors, so never wait on one forever.
function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out.')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Where the person is. `open` runs as a screen appears: it asks for permission only the first time and accepts a
 * recent cached position. `locate` answers a button press: it asks again if it still can and wants a fresh fix.
 */
export async function userPoint(mode: 'open' | 'locate'): Promise<UserPoint> {
  if (Platform.OS === 'web') return { ok: false, reason: 'unavailable' };
  try {
    let access = await Location.getForegroundPermissionsAsync();
    const mayAsk =
      access.canAskAgain && (mode === 'locate' || access.status === Location.PermissionStatus.UNDETERMINED);
    if (!access.granted && mayAsk) access = await Location.requestForegroundPermissionsAsync();
    if (!access.granted) return { ok: false, reason: access.canAskAgain ? 'denied' : 'blocked' };

    const cached = await Location.getLastKnownPositionAsync({ maxAge: RECENT_MS });
    if (cached && mode === 'open') return { ok: true, point: pointOf(cached) };

    try {
      const fresh = await within(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        FIX_TIMEOUT_MS
      );
      return { ok: true, point: pointOf(fresh) };
    } catch {
      return cached ? { ok: true, point: pointOf(cached) } : { ok: false, reason: 'unavailable' };
    }
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
