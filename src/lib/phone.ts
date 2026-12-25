export interface CountryCodeOption {
  code: string;
  label: string;
  iso: string;
  minDigits: number;
  maxDigits: number;
}

export const COUNTRY_CODES: CountryCodeOption[] = [
  { code: '+91', label: 'India (+91)', iso: 'IN', minDigits: 10, maxDigits: 10 },
  { code: '+1', label: 'USA / Canada (+1)', iso: 'US', minDigits: 10, maxDigits: 10 },
  { code: '+44', label: 'UK (+44)', iso: 'GB', minDigits: 10, maxDigits: 11 },
  { code: '+971', label: 'UAE (+971)', iso: 'AE', minDigits: 9, maxDigits: 9 },
  { code: '+61', label: 'Australia (+61)', iso: 'AU', minDigits: 9, maxDigits: 9 },
  { code: '+65', label: 'Singapore (+65)', iso: 'SG', minDigits: 8, maxDigits: 8 },
  { code: '+977', label: 'Nepal (+977)', iso: 'NP', minDigits: 10, maxDigits: 10 },
  { code: '+880', label: 'Bangladesh (+880)', iso: 'BD', minDigits: 10, maxDigits: 10 },
  { code: '+94', label: 'Sri Lanka (+94)', iso: 'LK', minDigits: 9, maxDigits: 9 },
];

export interface NormalizedPhoneResult {
  valid: boolean;
  countryCode: string;
  nationalDigits: string;
  e164Digits: string;
  display: string;
  error?: string;
}

export function normalizeMobileNumber(
  rawMobile: string,
  countryCode: string = '+91'
): NormalizedPhoneResult {
  const cleanCC = COUNTRY_CODES.some((c) => c.code === countryCode) ? countryCode : '+91';
  const ccDigits = cleanCC.replace(/\D/g, '');
  let digits = String(rawMobile || '').replace(/\D/g, '');

  // Strip leading country code if user pasted full international number
  if (digits.startsWith(ccDigits) && digits.length > ccDigits.length + 7) {
    digits = digits.slice(ccDigits.length);
  }
  // Strip leading 0 for Indian local format e.g. 09876543210
  if (cleanCC === '+91' && digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  const rule = COUNTRY_CODES.find((c) => c.code === cleanCC) || COUNTRY_CODES[0];

  if (!digits) {
    return {
      valid: false,
      countryCode: cleanCC,
      nationalDigits: '',
      e164Digits: '',
      display: '',
      error: 'Mobile number is required.',
    };
  }

  if (digits.length < rule.minDigits || digits.length > rule.maxDigits) {
    const expected =
      rule.minDigits === rule.maxDigits
        ? `${rule.minDigits} digits`
        : `${rule.minDigits}–${rule.maxDigits} digits`;
    return {
      valid: false,
      countryCode: cleanCC,
      nationalDigits: digits,
      e164Digits: `${ccDigits}${digits}`,
      display: `${cleanCC} ${digits}`,
      error: `Enter a valid ${expected} mobile number for ${rule.iso}.`,
    };
  }

  // Indian mobile numbers start with 6-9
  if (cleanCC === '+91' && !/^[6-9]\d{9}$/.test(digits)) {
    return {
      valid: false,
      countryCode: cleanCC,
      nationalDigits: digits,
      e164Digits: `${ccDigits}${digits}`,
      display: `${cleanCC} ${digits}`,
      error: 'Indian mobile number must be 10 digits starting with 6, 7, 8, or 9.',
    };
  }

  return {
    valid: true,
    countryCode: cleanCC,
    nationalDigits: digits,
    e164Digits: `${ccDigits}${digits}`,
    display: `${cleanCC} ${digits}`,
  };
}

export function formatStoredMobile(mobile?: string, countryCode?: string): string {
  const cc = countryCode || '+91';
  const digits = String(mobile || '').replace(/\D/g, '');
  if (!digits) return '—';
  return `${cc} ${digits}`;
}

export function getCanonicalPhoneKey(mobile?: string, countryCode?: string): string {
  const normalized = normalizeMobileNumber(mobile || '', countryCode || '+91');
  return normalized.e164Digits;
}
