const KOLKATA_TIME_ZONE = 'Asia/Kolkata';

const MULTIPLIERS: Record<string, number> = {
  k: 1_000,
  thousand: 1_000,
  thousands: 1_000,
  l: 100_000,
  lac: 100_000,
  lacs: 100_000,
  lakh: 100_000,
  lakhs: 100_000,
  cr: 10_000_000,
  crore: 10_000_000,
  crores: 10_000_000,
};

/**
 * Formats a Date as YYYY-MM-DD in the Asia/Kolkata timezone.
 */
export function getTodayKolkataIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: KOLKATA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Shifts a YYYY-MM-DD calendar date by `offsetDays` without local-timezone drift. */
function shiftIsoDate(isoDate: string, offsetDays: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return shifted.toISOString().slice(0, 10);
}

/** Validates that year/month/day form a real Gregorian calendar date and returns YYYY-MM-DD. */
function toValidIsoDate(
  year: number,
  month: number,
  day: number
): string | null {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Normalizes an Indian currency/shorthand amount into a non-negative rupee number.
 * Supports `1 lakh`, `1L`, `50k`, `1,00,000`, commas, `₹`, `Rs.`, `INR`, and `/-`.
 * Returns `null` if the input cannot be parsed as a valid non-negative number.
 */
export function normalizeAmount(input: number | string): number | null {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) {
      return null;
    }
    return Math.round(input * 100) / 100;
  }

  if (typeof input !== 'string') {
    return null;
  }

  const cleaned = input
    .trim()
    .replace(/^(?:₹|rs\.?|inr)\s*/i, '')
    .replace(/\/-\s*$/, '')
    .replace(/,/g, '')
    .trim();

  if (!cleaned) {
    return null;
  }

  const match = cleaned.match(
    /^(\d+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|l|thousands?|k)?$/i
  );
  if (!match) {
    return null;
  }

  const baseValue = Number(match[1]);
  if (!Number.isFinite(baseValue) || baseValue < 0) {
    return null;
  }

  const suffix = match[2]?.toLowerCase();
  const multiplier = suffix ? MULTIPLIERS[suffix] : 1;
  if (!multiplier) {
    return null;
  }

  return Math.round(baseValue * multiplier * 100) / 100;
}

/**
 * Resolves a date expression (`today`, `yesterday`, `tomorrow`, `YYYY-MM-DD`,
 * `DD/MM/YYYY`, `DD-MM-YYYY`, or ISO timestamp) into `YYYY-MM-DD` in `Asia/Kolkata`.
 * Empty or omitted input defaults to today in `Asia/Kolkata`.
 * Returns `null` for invalid or unrecognized date strings.
 */
export function normalizeDateKolkata(
  input?: string | null,
  referenceNow: Date = new Date()
): string | null {
  const todayIso = getTodayKolkataIso(referenceNow);

  if (input === undefined || input === null) {
    return todayIso;
  }

  const trimmed = input.trim();
  if (!trimmed) {
    return todayIso;
  }

  const lower = trimmed.toLowerCase();
  if (lower === 'today') {
    return todayIso;
  }
  if (lower === 'yesterday') {
    return shiftIsoDate(todayIso, -1);
  }
  if (lower === 'day before yesterday') {
    return shiftIsoDate(todayIso, -2);
  }
  if (lower === 'tomorrow') {
    return shiftIsoDate(todayIso, 1);
  }

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return toValidIsoDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3])
    );
  }

  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    return toValidIsoDate(
      Number(dmyMatch[3]),
      Number(dmyMatch[2]),
      Number(dmyMatch[1])
    );
  }

  // ISO-8601 datetime with time/timezone component
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return getTodayKolkataIso(parsed);
    }
  }

  return null;
}
