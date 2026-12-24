/** Calling codes for the regions most Good Eats users are in, by ISO region. Others still match in full +E.164 form. */
const CALLING_CODES: Record<string, string> = {
  US: '1', CA: '1', PR: '1', GB: '44', IE: '353', AU: '61', NZ: '64', IN: '91', DE: '49', FR: '33', ES: '34',
  IT: '39', NL: '31', BE: '32', CH: '41', AT: '43', SE: '46', NO: '47', DK: '45', FI: '358', PT: '351',
  PL: '48', MX: '52', BR: '55', AR: '54', CO: '57', CL: '56', PH: '63', SG: '65', MY: '60', TH: '66', VN: '84',
  ID: '62', JP: '81', KR: '82', CN: '86', HK: '852', TW: '886', AE: '971', SA: '966', IL: '972', ZA: '27',
  NG: '234', KE: '254', EG: '20', TR: '90',
};
const KNOWN_CODES = [...new Set(Object.values(CALLING_CODES))].sort((a, b) => b.length - a.length);

/** The calling code ("1", "44"…) for a region like "US", or for the start of a full number like "447700900123". */
export function callingCode({ region, ownNumber }: { region?: string | null; ownNumber?: string | null }): string | null {
  const own = (ownNumber ?? '').replace(/\D/g, '');
  if (own.length >= 8) {
    const match = KNOWN_CODES.find((code) => own.startsWith(code));
    if (match) return match;
  }
  return region ? (CALLING_CODES[region.toUpperCase()] ?? null) : null;
}

/**
 * The full international forms (digits only, with country code, no +) a contact's number could be. Supabase
 * stores sign-in numbers that way, so these are what get hashed and compared. Numbers written without a
 * country code are read as local to `code`.
 */
export function phoneCandidates(raw: string, code: string | null): string[] {
  const trimmed = raw.trim();
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return [];
  const out = new Set<string>();
  if (trimmed.startsWith('+')) {
    out.add(digits);
  } else if (digits.startsWith('00')) {
    out.add(digits.slice(2));
  } else if (digits.startsWith('011') && code === '1') {
    out.add(digits.slice(3));
  } else {
    if (code === '1') {
      if (digits.length === 10) out.add(`1${digits}`);
      else if (digits.length === 11 && digits.startsWith('1')) out.add(digits);
      else out.add(digits);
    } else if (code) {
      // Most other countries dial a leading 0 (the trunk prefix) inside the country.
      if (digits.startsWith(code) && digits.length > code.length + 7) out.add(digits);
      digits = digits.replace(/^0+/, '');
      out.add(`${code}${digits}`);
    } else {
      out.add(digits);
    }
  }
  return [...out].filter((n) => n.length >= 8 && n.length <= 15);
}

/** Italy, San Marino, Ivory Coast, Benin, Gabon and the Republic of the Congo keep the leading 0 in international form. */
const KEEPS_LEADING_ZERO = new Set(['39', '378', '225', '229', '241', '242']);

/**
 * The most digits a mobile number has after its calling code. Anything longer that starts with the code was typed with
 * it. Length has to decide, because a local number can start with the same digits: 91234 56789 is a whole Indian number.
 */
const LONGEST_MOBILE: Record<string, number> = {
  '44': 10, '353': 9, '61': 9, '64': 10, '91': 10, '49': 11, '33': 9, '34': 9, '39': 10, '31': 9, '32': 9, '41': 9,
  '43': 11, '46': 9, '47': 8, '45': 8, '358': 10, '351': 9, '48': 9, '52': 10, '55': 11, '54': 11, '57': 10, '56': 9,
  '63': 10, '65': 8, '60': 10, '66': 9, '84': 9, '62': 10, '81': 10, '82': 10, '86': 11, '852': 8, '886': 9, '971': 9,
  '966': 9, '972': 9, '27': 9, '234': 10, '254': 9, '20': 10, '90': 10,
};

/**
 * The +E.164 number to sign in with, or null if it can't be one. Phones often fill in the whole number, country code
 * and all, so a number that already carries its code must not get it a second time: that would be a different account.
 */
export function toE164(countryCode: string, number: string): string | null {
  const cc = countryCode.replace(/\D/g, '');
  const typed = number.trim();
  let digits = typed.replace(/\D/g, '');
  if (!cc || digits.length < 6) return null;
  if (typed.replace(/^[^\d+]+/, '').startsWith('+')) {
    // Already in full.
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (cc === '1') {
    if (digits.startsWith('011')) digits = digits.slice(3);
    // No area code starts with 1, so a leading 1 is always the country code.
    else digits = digits.startsWith('1') ? digits : `1${digits}`;
  } else if (!digits.startsWith(cc) || digits.length <= (LONGEST_MOBILE[cc] ?? Infinity)) {
    digits = cc + (KEEPS_LEADING_ZERO.has(cc) ? digits : digits.replace(/^0/, ''));
  }
  // US and Canadian numbers are always 10 digits after the 1. A code sent to anything else can't arrive.
  if (digits.startsWith('1') && digits.length !== 11) return null;
  return /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : null;
}
