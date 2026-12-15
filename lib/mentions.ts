// Pure helpers for @mentions in comments. No imports, so `node --test` can load this file directly.
// The handle rules match the database trigger (private.record_comment_mentions) and the username
// format: 3 to 24 letters, digits or underscores, not glued to a word before the @.

export type MentionPart = { text: string; handle?: string };

const MENTION = /(^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]{3,24})(?![a-zA-Z0-9_])/g;

/** Splits a comment into plain runs and @handle runs, in order, so the handles can be styled and tapped. */
export function mentionParts(body: string): MentionPart[] {
  const parts: MentionPart[] = [];
  let last = 0;
  for (const match of body.matchAll(MENTION)) {
    const start = (match.index ?? 0) + match[1].length;
    if (start > last) parts.push({ text: body.slice(last, start) });
    parts.push({ text: `@${match[2]}`, handle: match[2].toLowerCase() });
    last = start + 1 + match[2].length;
  }
  if (last < body.length) parts.push({ text: body.slice(last) });
  return parts;
}

/** The handle being typed at the end of the draft (`"nice @ma"` gives `{ start: 5, query: "ma" }`), if any. */
export function mentionQuery(draft: string): { start: number; query: string } | null {
  const match = /(^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]{0,24})$/.exec(draft);
  if (!match) return null;
  return { start: match.index + match[1].length, query: match[2].toLowerCase() };
}

/** Replaces the handle being typed with the chosen one, followed by a space. */
export function completeMention(draft: string, start: number, username: string): string {
  return `${draft.slice(0, start)}@${username} `;
}

type Person = { username: string; display_name: string | null };

/** People whose handle or name starts with (then contains) the query; at most `limit`, no placeholder accounts. */
export function mentionMatches<T extends Person>(people: T[], query: string, limit = 4): T[] {
  const q = query.toLowerCase();
  const seen = new Set<string>();
  const ranked: { person: T; rank: number }[] = [];
  for (const person of people) {
    const handle = person.username.toLowerCase();
    if (seen.has(handle) || handle.startsWith('eater_')) continue;
    seen.add(handle);
    const name = (person.display_name ?? '').toLowerCase();
    const words = name.split(/\s+/);
    const rank = !q
      ? 2
      : handle.startsWith(q)
        ? 0
        : words.some((word) => word.startsWith(q))
          ? 1
          : handle.includes(q) || name.includes(q)
            ? 2
            : -1;
    if (rank >= 0) ranked.push({ person, rank });
  }
  return ranked
    .sort((a, b) => a.rank - b.rank || a.person.username.localeCompare(b.person.username))
    .slice(0, limit)
    .map((entry) => entry.person);
}
