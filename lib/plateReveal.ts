/**
 * The month a late plate was just filed under. The plate archive opens it on its next load, so the
 * plate is there when you land back on your profile, however far back the day was.
 */
let pending: string | null = null;

export function revealPlateMonth(month: string) {
  pending = month;
}

export function pendingPlateMonth() {
  return pending;
}

/** Only clears the month that was actually shown, so one filed while a load was running isn't lost. */
export function plateMonthRevealed(month: string | null) {
  if (month && pending === month) pending = null;
}
