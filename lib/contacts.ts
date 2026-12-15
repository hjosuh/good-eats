import * as Crypto from 'expo-crypto';
import * as Contacts from 'expo-contacts/legacy';
import { callingCode, phoneCandidates } from '@/lib/phoneNumbers';
import { supabase } from '@/lib/supabase';
import type { MiniProfile } from '@/lib/recs';

export type ContactsResult =
  | { status: 'denied' }
  | { status: 'ok'; checked: number; matches: MiniProfile[] };

const BATCH = 1000;
const MAX_NUMBERS = 3000;

function deviceRegion() {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    return /[-_]([A-Z]{2})\b/.exec(locale)?.[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * Asks for contacts, scrambles every number on the phone (SHA-256 of the full international number) and asks
 * Good Eats which accounts signed up with one of them. Names and numbers never leave the phone; the server
 * only sees the hashes and keeps none of them.
 */
export async function findFriendsInContacts(ownNumber: string | null | undefined): Promise<ContactsResult> {
  const permission = await Contacts.requestPermissionsAsync();
  if (permission.status !== 'granted') return { status: 'denied' };
  const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.PhoneNumbers] });
  const code = callingCode({ ownNumber, region: deviceRegion() });
  const own = (ownNumber ?? '').replace(/\D/g, '');
  const numbers = new Set<string>();
  for (const contact of data) {
    for (const phone of contact.phoneNumbers ?? []) {
      const raw = phone.number ?? phone.digits ?? '';
      const local = phone.countryCode ? callingCode({ region: phone.countryCode }) ?? code : code;
      for (const candidate of phoneCandidates(raw, local)) {
        if (candidate !== own) numbers.add(candidate);
      }
    }
  }
  const list = [...numbers].slice(0, MAX_NUMBERS);
  const hashes = await Promise.all(
    list.map((n) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, n))
  );
  const matches = new Map<string, MiniProfile>();
  for (let i = 0; i < hashes.length; i += BATCH) {
    const { data: rows, error } = await supabase.rpc('find_foodies_by_phone', { p_hashes: hashes.slice(i, i + BATCH) });
    if (error) throw error;
    for (const row of (rows ?? []) as MiniProfile[]) matches.set(row.id, row);
  }
  return { status: 'ok', checked: list.length, matches: [...matches.values()] };
}

/** Whether people who have your number can find you this way. */
export async function setFindableByPhone(userId: string, findable: boolean) {
  const { error } = await supabase.from('profiles').update({ findable_by_phone: findable }).eq('id', userId);
  if (error) throw error;
}

export async function findableByPhone(userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('profiles').select('findable_by_phone').eq('id', userId).maybeSingle();
  if (error) throw error;
  return (data as { findable_by_phone?: boolean } | null)?.findable_by_phone !== false;
}
