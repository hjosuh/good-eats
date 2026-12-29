/** How many foodies can add spots to a list besides whoever made it. The database holds the same limit. */
export const MAX_COLLABORATORS = 2;

/** Whoever made a list can take off any spot; a collaborator only the ones they added. */
export function canRemoveSpot(list: { owner_id: string }, item: { added_by: string }, me: string | undefined) {
  return !!me && (list.owner_id === me || item.added_by === me);
}

/** "1 of 2 added", for the top of the collaborators sheet. */
export function collaboratorCount(count: number) {
  return `${Math.min(count, MAX_COLLABORATORS)} of ${MAX_COLLABORATORS} added`;
}

/** The people to pick from: who's on the list already (even if you're no longer foodies), then everyone else. */
export function peopleToPick<T extends { id: string }>(members: T[], foodies: T[]): T[] {
  const on = new Set(members.map((m) => m.id));
  return [...members, ...foodies.filter((f) => !on.has(f.id))];
}
