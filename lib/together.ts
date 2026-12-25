/** Pure helpers for "where should we eat?" polls and group plans. No app imports, so tests can load this file. */

export type PlanStatus = 'invited' | 'going' | 'maybe' | 'out';

export const POLL_MIN_SPOTS = 2;
export const POLL_MAX_SPOTS = 4;
export const GROUP_MAX_FOODIES = 20;
export const POLL_HOURS = [2, 6, 24, 72] as const;
export const QUESTION_MAX = 80;
export const DEFAULT_QUESTION = 'where should we eat?';

export type OptionTally = { optionId: string; votes: number; voters: string[]; share: number; leading: boolean };

/**
 * Counts votes per option, in the options' own order. `share` is 0–1 of all votes; `leading` marks every option tied
 * for the most votes once at least one vote is in.
 */
export function tallyPoll(optionIds: string[], votes: { option_id: string; user_id: string }[]): OptionTally[] {
  const byOption = new Map<string, string[]>(optionIds.map((id) => [id, []]));
  for (const v of votes) byOption.get(v.option_id)?.push(v.user_id);
  const total = votes.filter((v) => byOption.has(v.option_id)).length;
  const top = Math.max(0, ...[...byOption.values()].map((v) => v.length));
  return optionIds.map((id) => {
    const voters = byOption.get(id) ?? [];
    return {
      optionId: id,
      votes: voters.length,
      voters,
      share: total ? voters.length / total : 0,
      leading: top > 0 && voters.length === top,
    };
  });
}

/** The single winning option, or null while nobody voted or the top is tied. */
export function pollWinner(tally: OptionTally[]): string | null {
  const leaders = tally.filter((t) => t.leading);
  return leaders.length === 1 ? leaders[0].optionId : null;
}

/** "closes in 3h", "closes in 12m", "closed". */
export function closesLabel(closesAt: string, now = Date.now()) {
  const ms = new Date(closesAt).getTime() - now;
  if (!(ms > 0)) return 'closed';
  const mins = Math.ceil(ms / 60_000);
  if (mins < 60) return `closes in ${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `closes in ${hours}h`;
  return `closes in ${Math.round(hours / 24)}d`;
}

export function isOpen(closesAt: string, now = Date.now()) {
  return new Date(closesAt).getTime() > now;
}

/** Counts each answer, so a plan can say "3 going · 1 maybe". */
export function planCounts(statuses: PlanStatus[]) {
  const counts: Record<PlanStatus, number> = { invited: 0, going: 0, maybe: 0, out: 0 };
  for (const s of statuses) if (s in counts) counts[s] += 1;
  return counts;
}

export function planCountLabel(statuses: PlanStatus[]) {
  const c = planCounts(statuses);
  const parts = [
    c.going ? `${c.going} going` : null,
    c.maybe ? `${c.maybe} maybe` : null,
    c.invited ? `${c.invited} invited` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'nobody’s in yet';
}

/** The YYYY-MM-DD local day a plan happens on, to find the plates people posted there. */
export function planDay(startsAt: string) {
  const d = new Date(startsAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** How long after it starts a plan nobody has ended still counts as going on. */
const PLAN_LASTS_MS = 6 * 3600_000;

export type PlanTiming = { starts_at: string; ended_at: string | null };

/** Whether a plan has begun, which is when whoever made it can end it. */
export function planStarted(plan: PlanTiming, now = Date.now()) {
  return new Date(plan.starts_at).getTime() <= now;
}

/** Whether a plan was ended, or started so long ago that it must be over. */
export function planOver(plan: PlanTiming, now = Date.now()) {
  return !!plan.ended_at || new Date(plan.starts_at).getTime() < now - PLAN_LASTS_MS;
}

/** Splits plans into upcoming (soonest first, including ones going on now) and past (latest first). */
export function splitPlans<T extends PlanTiming>(plans: T[], now = Date.now()) {
  const upcoming = plans.filter((p) => !planOver(p, now)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const past = plans.filter((p) => planOver(p, now)).sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  return { upcoming, past };
}

/** The database's limits on plus ones, the people typed in when a plan ends. */
export const PLUS_ONES_MAX = 10;
export const PLUS_ONE_MAX_LETTERS = 40;

/** The list with a typed name added. Blanks, repeats and names past the limit leave it as it was. */
export function addPlusOne(names: string[], typed: string) {
  const name = typed.trim().replace(/\s+/g, ' ').slice(0, PLUS_ONE_MAX_LETTERS);
  if (!name || names.length >= PLUS_ONES_MAX) return names;
  return names.some((n) => n.toLowerCase() === name.toLowerCase()) ? names : [...names, name];
}

/** A starting time on the next quarter hour at least an hour out, as a default for new plans. */
export function defaultPlanTime(now = new Date()) {
  const d = new Date(now.getTime() + 60 * 60_000);
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15);
  return d;
}

/** Plans can be made this many days ahead; the server's limit is 180, less a day for time zones. */
export const PLAN_MAX_DAYS = 179;
/** The time wheel's step. */
export const MINUTE_STEP = 5;

/** The same clock time on another local day (YYYY-MM-DD). */
export function onDay(at: Date, day: string) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, at.getHours(), at.getMinutes());
}

/** Another clock time on the same local day. */
export function atTime(at: Date, hour: number, minute: number) {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate(), hour, minute);
}

/** The hour of the day (0–23) for a 12-hour wheel's row, where row 0 reads "12". */
export function hourOf(row: number, pm: boolean) {
  return (row % 12) + (pm ? 12 : 0);
}

/** "today · 7:00 pm", "tomorrow · 7:00 pm", "fri, dec 25 · 7:00 pm". */
export function planWhen(at: Date | string, now = new Date(), locales: Intl.LocalesArgument = []) {
  const d = new Date(at);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const day =
    d.toDateString() === now.toDateString()
      ? 'today'
      : d.toDateString() === tomorrow.toDateString()
        ? 'tomorrow'
        : d.toLocaleDateString(locales, { weekday: 'short', month: 'short', day: 'numeric' });
  return `${day} · ${d.toLocaleTimeString(locales, { hour: 'numeric', minute: '2-digit' })}`.toLowerCase();
}

/** Whether times here read 15:00 rather than 3 pm. Looks for 15 in the locale's own numerals, so it matches the labels. */
export function uses24Hours(locales: Intl.LocalesArgument = []) {
  const threePm = new Date(2020, 0, 1, 15).toLocaleTimeString(locales, { hour: 'numeric' });
  return threePm.includes((15).toLocaleString(locales));
}
