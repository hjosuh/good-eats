import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type ClipboardModule = typeof import('expo-clipboard');

// Builds made before expo-clipboard was added have no native module, so load it only when present.
function loadClipboard(): ClipboardModule | null {
  try {
    if (Platform.OS !== 'web' && !requireOptionalNativeModule('ExpoClipboard')) return null;
    return require('expo-clipboard') as ClipboardModule;
  } catch {
    return null;
  }
}

/** Copies `text`; resolves false when this build cannot reach the clipboard. */
export async function copyText(text: string): Promise<boolean> {
  const clipboard = loadClipboard();
  if (!clipboard) return false;
  try {
    return (await clipboard.setStringAsync(text)) !== false;
  } catch {
    return false;
  }
}
