import { supabase } from '@/lib/supabase';
import type { MiniProfile } from '@/lib/recs';

export type ContactsResult =
  | { status: 'denied' }
  | { status: 'ok'; checked: number; matches: MiniProfile[] };

// Browsers can't read a phone's contacts.
export async function findFriendsInContacts(_ownNumber: string | null | undefined): Promise<ContactsResult> {
  return { status: 'denied' };
}

export async function setFindableByPhone(userId: string, findable: boolean) {
  const { error } = await supabase.from('profiles').update({ findable_by_phone: findable }).eq('id', userId);
  if (error) throw error;
}

export async function findableByPhone(userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('profiles').select('findable_by_phone').eq('id', userId).maybeSingle();
  if (error) throw error;
  return (data as { findable_by_phone?: boolean } | null)?.findable_by_phone !== false;
}
