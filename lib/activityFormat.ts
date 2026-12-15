// Pure helpers for the activity inbox (no app imports, so they run under node --test).

export type ActivityKind = 'reaction' | 'comment' | 'mention' | 'tag' | 'request' | 'accepted' | 'rec' | 'list' | 'nudge';

export type ActivityItem = {
  kind: ActivityKind;
  key: string;
  actor_id: string;
  actor_username: string;
  actor_name: string;
  actor_avatar: string | null;
  post_id: string | null;
  place_id: string | null;
  list_id: string | null;
  title: string | null;
  body: string | null;
  emoji: string | null;
  created_at: string;
};

/** What an inbox row says after the person's name, in the app's lower-case voice. */
export function activityText(
  item: Pick<ActivityItem, 'kind' | 'title' | 'body' | 'emoji'>,
  nudges: readonly { kind: string; emoji: string; label: string }[] = []
): string {
  switch (item.kind) {
    case 'reaction':
      return `reacted ${item.emoji ?? ''} to your plate${item.body ? ' with a selfie' : ''}`.replace('  ', ' ');
    case 'comment':
      return `commented: ${quote(item.body)}`;
    case 'mention':
      return `mentioned you: ${quote(item.body)}`;
    case 'tag':
      return 'tagged you in a plate you ate together';
    case 'request':
      return 'wants to be foodies';
    case 'accepted':
      return 'accepted your foodie request';
    case 'rec':
      return `sent you a rec: ${(item.title ?? 'a spot').toLowerCase()}${item.body ? ` · ${quote(item.body)}` : ''}`;
    case 'list':
      return `shared a list with you: ${`${item.emoji ? `${item.emoji} ` : ''}${item.title ?? ''}`.trim().toLowerCase()}`;
    case 'nudge': {
      const nudge = nudges.find((n) => n.kind === item.body);
      return nudge ? `nudged you: ${nudge.label} ${nudge.emoji}` : 'nudged you';
    }
    default:
      return '';
  }
}

function quote(text: string | null) {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  return `“${clean.length > 90 ? `${clean.slice(0, 89)}…` : clean}”`;
}

/** Where tapping an inbox row goes. */
export function activityHref(item: Pick<ActivityItem, 'kind' | 'actor_id' | 'post_id' | 'place_id' | 'list_id'>) {
  if (item.post_id) return `/post/${item.post_id}`;
  if (item.place_id) return `/place/${item.place_id}`;
  if (item.list_id) return `/list/${item.list_id}`;
  if (item.kind === 'nudge') return '/capture';
  return `/foodie/${item.actor_id}`;
}

/** Groups rows under today / yesterday / this week / earlier headings. */
export function activitySections<T extends { created_at: string }>(items: T[], now = new Date()) {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86_400_000;
  const label = (at: string) => {
    const t = new Date(at).getTime();
    if (t >= startOfToday) return 'today';
    if (t >= startOfToday - day) return 'yesterday';
    if (t >= startOfToday - 6 * day) return 'this week';
    return 'earlier';
  };
  const sections: { title: string; items: T[] }[] = [];
  for (const item of items) {
    const title = label(item.created_at);
    const last = sections.at(-1);
    if (last?.title === title) last.items.push(item);
    else sections.push({ title, items: [item] });
  }
  return sections;
}
