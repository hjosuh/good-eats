import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

export type ReportType = 'post' | 'comment' | 'reaction' | 'review' | 'list' | 'profile' | 'poll' | 'plan';

/** What can be reported or blocked. For reactions, `id` is the plate's id and `userId` the reactor. */
export type SafetyTarget = {
  type: ReportType;
  id: string;
  userId: string;
  /** The author's display name or username. */
  name: string;
};

export const REPORT_REASONS = [
  { value: 'spam', label: 'spam or scam' },
  { value: 'harassment', label: 'bullying or harassment' },
  { value: 'hate', label: 'hate speech or symbols' },
  { value: 'sexual', label: 'nudity or sexual content' },
  { value: 'child_safety', label: 'puts a child at risk' },
  { value: 'violence', label: 'violence or threats' },
  { value: 'self_harm', label: 'self-harm or suicide' },
  { value: 'other', label: 'something else' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['value'];

export const TARGET_NOUN: Record<ReportType, string> = {
  post: 'plate',
  comment: 'comment',
  reaction: 'reaction',
  review: 'review',
  list: 'list',
  profile: 'foodie',
  poll: 'poll',
  plan: 'plan',
};

export async function reportContent(target: SafetyTarget, reason: ReportReason, details?: string) {
  const { error } = await supabase.rpc('report_content', {
    p_type: target.type,
    p_target: target.id,
    p_reason: reason,
    p_details: details?.trim() || null,
    p_user: target.type === 'reaction' ? target.userId : null,
  });
  if (error) throw error;
}

/** Ends any foodie link first (only the two of you can), then records the block. */
export async function blockFoodie(me: string, other: string) {
  const { error: linkError } = await supabase
    .from('friendships')
    .delete()
    .or(`and(requester_id.eq.${me},addressee_id.eq.${other}),and(requester_id.eq.${other},addressee_id.eq.${me})`);
  if (linkError) throw linkError;
  const { error } = await supabase.rpc('block_foodie', { p_user: other });
  if (error) throw error;
}

export async function unblockFoodie(me: string, other: string) {
  const { error } = await supabase.from('user_blocks').delete().eq('blocker_id', me).eq('blocked_id', other);
  if (error) throw error;
}

export async function isBlocked(me: string, other: string) {
  const { count, error } = await supabase
    .from('user_blocks')
    .select('blocked_id', { count: 'exact', head: true })
    .eq('blocker_id', me)
    .eq('blocked_id', other);
  if (error) throw error;
  return (count ?? 0) > 0;
}

export async function blockedFoodies(me: string) {
  const { data, error } = await supabase
    .from('user_blocks')
    .select('created_at, profile:profiles!user_blocks_blocked_id_fkey(id, username, display_name, avatar_url)')
    .eq('blocker_id', me)
    .order('created_at', { ascending: false })
    .returns<{ created_at: string; profile: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url'> | null }[]>();
  if (error) throw error;
  return data.flatMap((row) => (row.profile ? [row.profile] : []));
}
