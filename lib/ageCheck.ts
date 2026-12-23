/** The youngest age the terms allow. */
export const MIN_AGE = 13;

export type AgeVerdict = 'allowed' | 'too_young' | 'unknown';

type Range = { lowerBound: number | null; upperBound: number | null };

/** The parts of expo-age-range this uses, passed in so it can be tested. */
export type AgeSource = {
  isEligibleForAgeFeaturesAsync: () => Promise<boolean | null>;
  requestAgeSignalsAccessAsync: () => Promise<string | null>;
  requestAgeRangeAsync: (gates: { threshold1: number; threshold2?: number; threshold3?: number }) => Promise<Range>;
};

/** What an age range means here. "Under 13" comes back with a top of 12 or 13, depending on who is counting. */
export function verdictFor({ lowerBound, upperBound }: Range): AgeVerdict {
  if (lowerBound !== null && lowerBound >= MIN_AGE) return 'allowed';
  if (upperBound !== null && upperBound <= MIN_AGE) return 'too_young';
  return 'unknown';
}

/**
 * Asks the phone for the person's age range: Apple's Declared Age Range on iPhone, Play Age Signals on Android. The
 * system decides whether to show its own prompt. Not sharing, an old phone or a failure is "unknown", never a lockout.
 */
export async function checkAge(source: AgeSource, os: string): Promise<AgeVerdict> {
  try {
    if (os === 'ios') {
      // False means Apple says no age law covers this person, so they aren't asked. A failure here means "unknown".
      if ((await source.isEligibleForAgeFeaturesAsync().catch(() => null)) === false) return 'unknown';
    } else if (os === 'android') {
      if ((await source.requestAgeSignalsAccessAsync()) !== 'SHARED') return 'unknown';
    } else {
      return 'unknown';
    }
    // Apple wants the ages at least two years apart; these match Google's own bands.
    return verdictFor(await source.requestAgeRangeAsync({ threshold1: MIN_AGE, threshold2: 16, threshold3: 18 }));
  } catch {
    return 'unknown';
  }
}
