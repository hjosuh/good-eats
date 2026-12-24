/** The push categories a foodie can switch on or off. Keep in step with `private.send_push_to` in Supabase. */
export type NotificationKind = 'posts' | 'nudges' | 'responses' | 'recs' | 'circle' | 'plans' | 'reviews' | 'digest';

export type NotificationPrefs = Record<NotificationKind, boolean>;

export const NOTIFICATION_KINDS: readonly { kind: NotificationKind; label: string; detail: string }[] = [
  { kind: 'posts', label: 'new plates', detail: 'when a foodie posts what they are eating' },
  { kind: 'nudges', label: 'nudges', detail: 'when a foodie nudges you' },
  {
    kind: 'responses',
    label: 'comments, reactions & tags',
    detail: 'on your plates, plus @mentions and plates you were tagged in',
  },
  { kind: 'recs', label: 'recs & lists', detail: 'spots and lists your foodies send you' },
  { kind: 'circle', label: 'foodie requests', detail: 'new requests, and when someone accepts yours' },
  { kind: 'plans', label: 'plans & polls', detail: 'when a foodie invites you to a plan or a poll' },
  { kind: 'reviews', label: 'helpful reviews', detail: 'once a day, when people find your reviews helpful' },
  { kind: 'digest', label: 'weekly digest', detail: 'sundays: what your circle ate and loved this week' },
];

/** What to ask the server for: one column per switch, so a new kind can't be saved but never read back. */
export const PREF_COLUMNS = NOTIFICATION_KINDS.map(({ kind }) => kind).join(', ');

export const DEFAULT_PREFS: NotificationPrefs = {
  posts: true,
  nudges: true,
  responses: true,
  recs: true,
  circle: true,
  plans: true,
  reviews: true,
  digest: true,
};

/** Everything is on until a switch is explicitly turned off, so a missing row or column never mutes anyone. */
export function readPrefs(row: unknown): NotificationPrefs {
  const source = row && typeof row === 'object' ? (row as Record<string, unknown>) : {};
  return {
    posts: source.posts !== false,
    nudges: source.nudges !== false,
    responses: source.responses !== false,
    recs: source.recs !== false,
    circle: source.circle !== false,
    plans: source.plans !== false,
    reviews: source.reviews !== false,
    digest: source.digest !== false,
  };
}

export function prefsSummary(prefs: NotificationPrefs): string {
  const on = NOTIFICATION_KINDS.filter(({ kind }) => prefs[kind]).length;
  if (on === NOTIFICATION_KINDS.length) return 'all on';
  return on === 0 ? 'all off' : `${on} of ${NOTIFICATION_KINDS.length} on`;
}
