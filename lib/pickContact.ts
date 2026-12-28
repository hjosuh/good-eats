import { Platform } from 'react-native';
import * as Contacts from 'expo-contacts/legacy';

export type PickedContact = { name: string; number: string | null };

/**
 * Opens the phone's own contact picker and gives back the one person chosen, or null when it was closed. An iPhone
 * hands over just that person without asking for contacts access. Android asks first. Nothing here leaves the phone.
 */
export async function pickContact(): Promise<PickedContact | 'denied' | null> {
  if (Platform.OS === 'android') {
    const permission = await Contacts.requestPermissionsAsync();
    if (permission.status !== 'granted') return 'denied';
  }
  const contact = await Contacts.presentContactPickerAsync();
  if (!contact) return null;
  const phones = (contact.phoneNumbers ?? []).filter((phone) => phone.number);
  // Mobile first, since a landline can't get a text. Messages shows who it's to, so a wrong pick is easy to see.
  const phone = phones.find((p) => /mobile|iphone|cell/i.test(p.label ?? '')) ?? phones[0];
  return { name: (contact.firstName || contact.name || '').trim(), number: phone?.number ?? null };
}
