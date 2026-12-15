import { activityText, type ActivityItem } from '@/lib/activityFormat';
import { supabase } from '@/lib/supabase';
import { NUDGES } from '@/lib/types';

export { activityHref, activitySections, type ActivityItem, type ActivityKind } from '@/lib/activityFormat';

export async function loadActivity(limit = 80): Promise<ActivityItem[]> {
  const { data, error } = await supabase.rpc('my_activity', { p_limit: limit });
  if (error) throw error;
  return (data ?? []) as ActivityItem[];
}

export async function unreadActivity(): Promise<number> {
  const { data, error } = await supabase.rpc('activity_unread');
  if (error) throw error;
  return typeof data === 'number' ? data : 0;
}

export async function markActivitySeen(userId: string) {
  const { error } = await supabase
    .from('activity_reads')
    .upsert({ user_id: userId, seen_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
}

/** An inbox row's text, nudges included. */
export function describeActivity(item: Pick<ActivityItem, 'kind' | 'title' | 'body' | 'emoji'>) {
  return activityText(item, NUDGES);
}
