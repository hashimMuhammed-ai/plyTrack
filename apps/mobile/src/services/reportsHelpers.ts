const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export type PdfReportParams =
  | { type: 'daily'; date: string }
  | { type: 'monthly'; month: string };

/** Returns today's YYYY-MM-DD date string in Asia/Kolkata (UTC+5:30). */
export function getTodayISTDate(now: Date = new Date()): string {
  const istTime = new Date(now.getTime() + IST_OFFSET_MS);
  const year = istTime.getUTCFullYear();
  const month = String(istTime.getUTCMonth() + 1).padStart(2, '0');
  const day = String(istTime.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Returns the current YYYY-MM month string in Asia/Kolkata (UTC+5:30). */
export function getCurrentISTMonth(now: Date = new Date()): string {
  return getTodayISTDate(now).slice(0, 7);
}

/** Shifts a YYYY-MM-DD date string by deltaDays using calendar UTC math. */
export function shiftISODate(dateStr: string, deltaDays: number): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return shifted.toISOString().slice(0, 10);
}

/** Shifts a YYYY-MM month string by deltaMonths using calendar UTC math. */
export function shiftMonth(monthStr: string, deltaMonths: number): string {
  const [year, month] = monthStr.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  const y = String(shifted.getUTCFullYear()).padStart(4, '0');
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/** Returns the inclusive first and last YYYY-MM-DD dates for a YYYY-MM month. */
export function getMonthDateRange(monthStr: string): { from: string; to: string } {
  const [year, month] = monthStr.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${monthStr}-01`,
    to: `${monthStr}-${String(lastDay).padStart(2, '0')}`,
  };
}

/** Formats YYYY-MM-DD as "28 Nov 2026" (or "Today · 28 Nov 2026" when matching today). */
export function formatDisplayDate(dateStr: string, todayStr?: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const monthLabel = SHORT_MONTHS[(month ?? 1) - 1] ?? '';
  const base = `${day} ${monthLabel} ${year}`;
  if (todayStr && dateStr === todayStr) {
    return `Today · ${base}`;
  }
  return base;
}

/** Formats YYYY-MM as "November 2026". */
export function formatDisplayMonth(monthStr: string): string {
  const [year, month] = monthStr.split('-').map(Number);
  const monthLabel = FULL_MONTHS[(month ?? 1) - 1] ?? monthStr;
  return `${monthLabel} ${year}`;
}

/** Formats YYYY-MM-DD as "28 Nov". */
export function formatShortDayLabel(dateStr: string): string {
  const [, month, day] = dateStr.split('-').map(Number);
  const monthLabel = SHORT_MONTHS[(month ?? 1) - 1] ?? '';
  return `${day} ${monthLabel}`;
}

export function buildPdfReportPath(params: PdfReportParams): string {
  const search = new URLSearchParams();
  search.set('type', params.type);
  if (params.type === 'daily') {
    search.set('date', params.date);
  } else {
    search.set('month', params.month);
  }
  return `/reports/pdf?${search.toString()}`;
}

export function getPdfFilename(params: PdfReportParams): string {
  return params.type === 'daily'
    ? `pnl-daily-${params.date}.pdf`
    : `pnl-monthly-${params.month}.pdf`;
}
