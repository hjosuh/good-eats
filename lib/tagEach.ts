type Insert = (ids: string[]) => PromiseLike<{ error: { message: string } | null }>;

/**
 * Tags everyone in one go. If that's refused, tries them one at a time, so one person who can't be tagged (say, no
 * longer a foodie) doesn't cost the others theirs. Returns whoever still isn't tagged.
 */
export async function tagEach(ids: string[], insert: Insert, isRetryable: (err: unknown) => boolean): Promise<string[]> {
  if (!ids.length) return [];
  let all = await insert(ids);
  // A lost connection gets one more go for everyone; asking person by person would only wait it out 18 times.
  if (all.error && isRetryable(all.error)) all = await insert(ids);
  if (!all.error) return [];
  console.warn('Could not tag foodies together:', all.error.message);
  if (isRetryable(all.error)) return ids;
  const missed: string[] = [];
  for (const id of ids) {
    const one = await insert([id]);
    if (one.error) missed.push(id);
  }
  return missed;
}

export function missedTagsText(missed: number, tagged: number): string {
  const who = missed === tagged ? 'the foodies you tagged' : missed === 1 ? 'one foodie you tagged' : `${missed} foodies you tagged`;
  return `your plate is up, but ${who} couldn’t be added. open it and choose edit plate to try again.`;
}
