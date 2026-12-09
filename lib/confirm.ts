import { Alert, Platform } from 'react-native';

/** Asks before something can't be undone: a native alert on phones, the browser's confirm on web. */
export function confirmDestructive(title: string, body: string, action: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (typeof globalThis.confirm !== 'function' || globalThis.confirm(`${title}\n\n${body}`)) onConfirm();
    return;
  }
  Alert.alert(title, body, [
    { text: 'keep it', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}
