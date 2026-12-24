import AsyncStorage from '@react-native-async-storage/async-storage';
import { keepInvitesWith, readSavedInvite, restorePendingInvite } from './invite';

const KEY = 'goodeats.invite.pending';
let started = false;

/**
 * Makes an opened invite survive the app closing, so someone who taps "add @maya", then signs up tomorrow, still
 * finds maya waiting. Only the username and when it was opened are kept, on this phone.
 */
export function startInviteStore() {
  if (started) return;
  started = true;
  keepInvitesWith({
    save: (username) => {
      AsyncStorage.setItem(KEY, JSON.stringify({ username, at: Date.now() })).catch(() => undefined);
    },
    clear: () => {
      AsyncStorage.removeItem(KEY).catch(() => undefined);
    },
  });
  AsyncStorage.getItem(KEY)
    .then((raw) => {
      const username = readSavedInvite(raw, Date.now());
      if (username) restorePendingInvite(username);
      else if (raw) AsyncStorage.removeItem(KEY).catch(() => undefined);
    })
    .catch(() => undefined);
}
