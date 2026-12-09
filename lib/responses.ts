/** A plate's reactions as a count and its few most-used emojis, leaving out the owner (who can't react). */
export function reactionSummary(
  reactions: { emoji: string; user_id: string }[],
  ownerId: string,
  max = 3
): { count: number; emojis: string[] } {
  const tally = new Map<string, number>();
  let count = 0;
  for (const { emoji, user_id } of reactions) {
    if (user_id === ownerId) continue;
    count += 1;
    tally.set(emoji, (tally.get(emoji) ?? 0) + 1);
  }
  // Sorting is stable, so emojis used equally often keep the order they first appeared in.
  const emojis = [...tally.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([emoji]) => emoji);
  return { count, emojis };
}
