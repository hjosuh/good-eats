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
