import {
  buildPdfReportPath,
  formatDisplayDate,
  formatDisplayMonth,
  formatShortDayLabel,
  getCurrentISTMonth,
  getMonthDateRange,
  getPdfFilename,
  getTodayISTDate,
  shiftISODate,
  shiftMonth,
} from './reportsHelpers';

describe('reportsHelpers', () => {
  it('computes today date and month in Asia/Kolkata', () => {
    // 2026-11-28 20:00 UTC -> 2026-11-29 01:30 IST
    const utcEvening = new Date('2026-11-28T20:00:00.000Z');
    expect(getTodayISTDate(utcEvening)).toBe('2026-11-29');
    expect(getCurrentISTMonth(utcEvening)).toBe('2026-11');
  });

  it('shifts ISO dates across month and year boundaries', () => {
    expect(shiftISODate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftISODate('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftISODate('2024-03-01', -1)).toBe('2024-02-29');
  });

  it('shifts months across year boundaries', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('returns inclusive month date range including leap February', () => {
    expect(getMonthDateRange('2026-11')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(getMonthDateRange('2024-02')).toEqual({
      from: '2024-02-01',
      to: '2024-02-29',
    });
  });

  it('formats display dates and months', () => {
    expect(formatDisplayDate('2026-11-28', '2026-11-28')).toBe(
      'Today · 28 Nov 2026'
    );
    expect(formatDisplayDate('2026-11-27', '2026-11-28')).toBe('27 Nov 2026');
    expect(formatDisplayMonth('2026-11')).toBe('November 2026');
    expect(formatShortDayLabel('2026-11-05')).toBe('5 Nov');
  });

  it('builds PDF report paths and filenames', () => {
    expect(buildPdfReportPath({ type: 'daily', date: '2026-11-28' })).toBe(
      '/reports/pdf?type=daily&date=2026-11-28'
    );
    expect(buildPdfReportPath({ type: 'monthly', month: '2026-11' })).toBe(
      '/reports/pdf?type=monthly&month=2026-11'
    );
    expect(getPdfFilename({ type: 'daily', date: '2026-11-28' })).toBe(
      'pnl-daily-2026-11-28.pdf'
    );
    expect(getPdfFilename({ type: 'monthly', month: '2026-11' })).toBe(
      'pnl-monthly-2026-11.pdf'
    );
  });
});
