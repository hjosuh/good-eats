/** Where people reach us, in the app and on the policy pages. */
export const SUPPORT_EMAIL = 'jhou@hourobotics.dev';

/** Our own database functions raise this code with a message written for people; other codes carry Postgres's wording. */
const WRITTEN_FOR_PEOPLE = 'P0001';

/** What to say when a sign-in code couldn't be sent, or null when the error's own words will do. */
export function textingProblem(err: { message: string; code?: string; status?: number }): string | null {
  // Our texting function's failures arrive as "unexpected status code returned from hook: 500".
  if (/hook/i.test(err.message) || err.code === 'unexpected_failure') {
    return 'we couldn’t text that number. check it, or sign in with apple or google.';
  }
  if (/provider/i.test(err.message) || (err.status ?? 0) >= 500) {
    return 'we couldn’t text that number right now. try again in a bit.';
  }
  return null;
}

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
