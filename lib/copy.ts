/** Where people reach us, in the app and on the policy pages. */
export const SUPPORT_EMAIL = 'jhou@hourobotics.dev';

/** Our own database functions raise this code with a message written for people; other codes carry Postgres's wording. */
const WRITTEN_FOR_PEOPLE = 'P0001';

/** A request that never got an answer. lib/sessionFetch's own version of this reaches us as "offline: can't reach…". */
const NO_CONNECTION =
  /network request failed|failed to fetch|network ?error|internet connection appears to be offline|network connection was lost|^load failed|^typeerror: load failed|could not connect|^offline:/i;
const SIGNED_OUT = /^signed out:/i;
/** The database's or storage's own wording, which can arrive as an Error too. */
const TECHNICAL = /row-level security|violates|permission denied|\bjwt\b/i;

export const OFFLINE_TEXT = "can't reach good eats right now. check your connection and try again.";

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
  if (typeof message !== 'string' || !message) return fallback.toLowerCase();
  if (NO_CONNECTION.test(message)) return OFFLINE_TEXT;
  if (SIGNED_OUT.test(message)) return 'sign in again to keep going.';
  if (!readable || TECHNICAL.test(message)) return fallback.toLowerCase();
  if (/user is banned/i.test(message)) {
    return `this account was removed for breaking our rules. questions? email ${SUPPORT_EMAIL}`;
  }
  return message.toLowerCase();
}
