export type PickedContact = { name: string; number: string | null };

// Browsers can't read a phone's contacts.
export async function pickContact(): Promise<PickedContact | 'denied' | null> {
  return 'denied';
}
