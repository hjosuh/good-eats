/** Error text shown in the UI is lower case, including messages that come from Supabase or the OS. */
export function errorText(err: unknown, fallback: string): string {
  const message = err instanceof Error && err.message ? err.message : fallback;
  return message.toLowerCase();
}
