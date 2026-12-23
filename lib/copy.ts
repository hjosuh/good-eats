/** Where people reach us, in the app and on the policy pages. */
export const SUPPORT_EMAIL = 'jhou@hourobotics.dev';

/** Our own database functions raise this code with a message written for people; other codes carry Postgres's wording. */
const WRITTEN_FOR_PEOPLE = 'P0001';

/** Error text shown in the UI is lower case, including messages that come from Supabase or the OS. */
export function errorText(err: unknown, fallback: string): string {
  const { message, code } = (err ?? {}) as { message?: unknown; code?: unknown };
  // Database errors are plain objects, not Error instances.
  const readable = err instanceof Error || code === WRITTEN_FOR_PEOPLE;
  if (!readable || typeof message !== 'string' || !message) return fallback.toLowerCase();
  if (/user is banned/i.test(message)) {
    return `this account was removed for breaking our rules. questions? email ${SUPPORT_EMAIL}`;
  }
  return message.toLowerCase();
}
