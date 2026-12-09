/** The push categories a foodie can switch on or off. Keep in step with `private.send_push_to` in Supabase. */
export type NotificationKind = 'posts' | 'nudges' | 'responses' | 'recs';

export type NotificationPrefs = Record<NotificationKind, boolean>;

export const NOTIFICATION_KINDS: readonly { kind: NotificationKind; label: string; detail: string }[] = [
  { kind: 'posts', label: 'new plates', detail: 'when a foodie posts what they are eating' },
  { kind: 'nudges', label: 'nudges', detail: 'when a foodie nudges you' },
  { kind: 'responses', label: 'comments & reactions', detail: 'on your plates, selfie reactions included' },
  { kind: 'recs', label: 'recs & lists', detail: 'spots and lists your foodies send you' },
];

export const DEFAULT_PREFS: NotificationPrefs = { posts: true, nudges: true, responses: true, recs: true };

/** Everything is on until a switch is explicitly turned off, so a missing row or column never mutes anyone. */
export function readPrefs(row: unknown): NotificationPrefs {
  const source = row && typeof row === 'object' ? (row as Record<string, unknown>) : {};
  return {
    posts: source.posts !== false,
    nudges: source.nudges !== false,
    responses: source.responses !== false,
    recs: source.recs !== false,
  };
}

export function prefsSummary(prefs: NotificationPrefs): string {
  const on = NOTIFICATION_KINDS.filter(({ kind }) => prefs[kind]).length;
  if (on === NOTIFICATION_KINDS.length) return 'all on';
  return on === 0 ? 'all off' : `${on} of ${NOTIFICATION_KINDS.length} on`;
}
