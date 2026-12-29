import { avatarUrl } from '@/lib/avatars';
import { signPaths } from '@/lib/photos';
import { reviewPhotoUrl } from '@/lib/recs';
import { supabase } from '@/lib/supabase';

export type ReportGroup = {
  target_type: 'post' | 'comment' | 'review' | 'list' | 'reaction' | 'profile' | 'poll' | 'plan';
  target_id: string;
  reported_user_id: string;
  reported_name: string;
  reasons: string[];
  details: string[];
  reports: number;
  first_reported: string;
  preview: string | null;
  photo: string | null;
  /** A reported plate's selfie. */
  selfie?: string | null;
  photoUrl?: string | null;
  selfieUrl?: string | null;
};

function photoUrl(r: ReportGroup, plates: Map<string, string>, selfies: Map<string, string>) {
  if (!r.photo) return null;
  if (r.target_type === 'review' || r.target_type === 'list') return reviewPhotoUrl(r.photo);
  if (r.target_type === 'profile') return avatarUrl(r.photo);
  return (r.target_type === 'reaction' ? selfies : plates).get(r.photo) ?? null;
}

/** Open reports, most-reported first, with a photo to open where what was reported has one. */
export async function adminReports(): Promise<ReportGroup[]> {
  const { data, error } = await supabase.rpc('admin_reports');
  if (error) throw error;
  const rows = (data ?? []) as ReportGroup[];
  const [plates, selfies] = await Promise.all([
    signPaths(rows.filter((r) => r.target_type === 'post').flatMap((r) => [r.photo, r.selfie])).catch(() => new Map<string, string>()),
    signPaths(
      rows.filter((r) => r.target_type === 'reaction').map((r) => r.photo),
      'post-reactions'
    ).catch(() => new Map<string, string>()),
  ]);
  return rows.map((r) => ({
    ...r,
    photoUrl: photoUrl(r, plates, selfies),
    selfieUrl: r.selfie ? plates.get(r.selfie) ?? null : null,
  }));
}

type Reported = Pick<ReportGroup, 'target_type' | 'target_id' | 'reported_user_id'>;

/** Deletes every photo of what was reported. It works only while the report is open, so it runs before resolving. */
async function removeReportFiles(r: Reported) {
  const { data, error } = await supabase.rpc('admin_report_files', {
    p_type: r.target_type,
    p_target: r.target_id,
    p_user: r.reported_user_id,
  });
  if (error) throw error;
  const byBucket = new Map<string, string[]>();
  for (const { bucket, name } of (data ?? []) as { bucket: string; name: string }[]) {
    byBucket.set(bucket, [...(byBucket.get(bucket) ?? []), name]);
  }
  for (const [bucket, names] of byBucket) {
    const { error: removeError } = await supabase.storage.from(bucket).remove(names);
    if (removeError) throw removeError;
  }
}

/** Closes a report. Removing also deletes the thing and its photos; for a profile it clears the name and photo. */
export async function adminResolve(r: Reported, action: 'dismiss' | 'remove') {
  if (action === 'remove') await removeReportFiles(r);
  const { error } = await supabase.rpc('admin_resolve', {
    p_type: r.target_type,
    p_target: r.target_id,
    p_user: r.reported_user_id,
    p_action: action,
  });
  if (error) throw error;
}

export type Ban = { user_id: string; name: string; username: string; banned_at: string };

/** Signs someone out for good and hides them and everything they posted. Closes every open report on them. */
export async function banFoodie(userId: string) {
  const { error } = await supabase.rpc('admin_ban', { p_user: userId });
  if (error) throw error;
}

export async function unbanFoodie(userId: string) {
  const { error } = await supabase.rpc('admin_unban', { p_user: userId });
  if (error) throw error;
}

export async function bannedFoodies(): Promise<Ban[]> {
  const { data, error } = await supabase.rpc('admin_bans');
  if (error) throw error;
  return (data ?? []) as Ban[];
}
