import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';

/** Opens the share sheet with a picture of a view. */
export async function shareView(view: RefObject<ComponentRef<typeof View> | null>, dialogTitle: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('sharing is not available on this device.');
  const uri = await captureRef(view, { format: 'png', quality: 1, result: 'tmpfile' });
  await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle, UTI: 'public.png' });
}
