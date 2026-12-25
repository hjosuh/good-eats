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

/**
 * What is on the clipboard, or null when it is empty or out of reach. Android reads it quietly. An iPhone asks
 * "allow paste?" for this, so iPhones use the system paste button instead (`pasteButton`).
 */
export async function readCopiedText(): Promise<string | null> {
  if (Platform.OS !== 'android') return null;
  const clipboard = loadClipboard();
  if (!clipboard) return null;
  try {
    if (!(await clipboard.hasStringAsync())) return null;
    return (await clipboard.getStringAsync()) || null;
  } catch {
    return null;
  }
}

/** Apple's own paste button, which reads the clipboard on a tap without a prompt. Null where there isn't one. */
export function pasteButton(): ClipboardModule['ClipboardPasteButton'] | null {
  if (Platform.OS !== 'ios') return null;
  const clipboard = loadClipboard();
  return clipboard?.isPasteButtonAvailable ? clipboard.ClipboardPasteButton : null;
}
