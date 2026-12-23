import { signPaths } from '@/lib/photos';
import { supabase } from '@/lib/supabase';

export type ReportGroup = {
  target_type: 'post' | 'comment' | 'review' | 'list' | 'reaction' | 'profile';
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

/** Open reports, most-reported first, with a signed photo where the report is about a plate or selfie. */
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
    photoUrl: r.photo ? (r.target_type === 'reaction' ? selfies : plates).get(r.photo) ?? null : null,
    selfieUrl: r.selfie ? plates.get(r.selfie) ?? null : null,
  }));
}

export async function adminResolve(r: Pick<ReportGroup, 'target_type' | 'target_id' | 'reported_user_id'>, action: 'dismiss' | 'remove') {
  const { error } = await supabase.rpc('admin_resolve', {
    p_type: r.target_type,
    p_target: r.target_id,
    p_user: r.reported_user_id,
    p_action: action,
  });
  if (error) throw error;
}

/** Whether "remove" can apply: profiles are handled by blocking or deleting the account, not from here. */
export function removable(type: ReportGroup['target_type']) {
  return type !== 'profile';
}
