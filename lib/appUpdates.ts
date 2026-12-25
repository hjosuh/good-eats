import { useEffect, useRef } from 'react';
import { AppState, Image, Keyboard, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Updates from 'expo-updates';
import { brand } from '@/constants/theme';
import { reportError } from '@/lib/monitoring';
import { mayRestart, MIN_AWAY_MS } from '@/lib/updateTiming';

const MARK = require('../assets/images/splash-icon.png');

/**
 * Opening the app from scratch already lands on the newest update: app.json's `fallbackToCacheTimeout` holds the
 * launch screen while it downloads. This covers the app being left open in the background, which would otherwise
 * stay on an old update until the phone closed it.
 */
let holds = 0;

/** Keeps the app from restarting into an update while `active`, for anything that could hold unsaved work. */
export function useHoldUpdates(active: boolean) {
  useEffect(() => {
    if (!active) return;
    holds += 1;
    return () => {
      holds -= 1;
    };
  }, [active]);
}

/** Downloads the newest update, if there is one. True once a newer one than what's running is on the phone. */
async function download(): Promise<boolean> {
  const found = await Updates.checkForUpdateAsync();
  if (!found.isAvailable && !found.isRollBackToEmbedded) return false;
  const got = await Updates.fetchUpdateAsync();
  return got.isNew || got.isRollBackToEmbedded;
}

/** Checks for a newer update whenever someone comes back to the app, and restarts into it if nothing is lost. */
export function useUpdateOnReturn(onTabs: boolean) {
  const tabs = useRef(onTabs);
  tabs.current = onTabs;

  useEffect(() => {
    if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
    let leftAt: number | null = null;
    let backAt = 0;
    let awayMs = 0;
    let ready = false;
    let checking = false;

    async function check() {
      if (checking) return;
      checking = true;
      try {
        // Always asks again, even with one already downloaded, so it goes straight to the newest.
        ready = await download();
      } catch {
        // Offline or a slow connection: an update downloaded on an earlier return can still be used.
      }
      checking = false;
      const busy = holds > 0 || Keyboard.isVisible();
      if (!ready || AppState.currentState !== 'active') return;
      if (!mayRestart({ awayMs, backMs: Date.now() - backAt, onTabs: tabs.current, busy })) return;
      try {
        // Otherwise the restarted app would open the last tapped notification again.
        Notifications.clearLastNotificationResponse();
        await Updates.reloadAsync({
          reloadScreenOptions: {
            backgroundColor: brand.teal,
            // The same size as the launch screen's mark in app.json.
            image: { url: Image.resolveAssetSource(MARK)?.uri, width: 200, height: 200, scale: 1 },
            imageResizeMode: 'contain',
            spinner: { enabled: false },
          },
        });
      } catch (err) {
        reportError(err, { doing: 'restart into update' });
      }
    }

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        leftAt ??= Date.now();
      } else if (state === 'active' && leftAt !== null) {
        backAt = Date.now();
        awayMs = backAt - leftAt;
        leftAt = null;
        if (awayMs >= MIN_AWAY_MS) check();
      }
    });
    return () => sub.remove();
  }, []);
}
