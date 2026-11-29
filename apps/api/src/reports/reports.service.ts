import { BadRequestException, Injectable } from '@nestjs/common';
import {
  CategoryWiseExpenseItem,
  CategoryWiseReportResponse,
  DailyReportResponse,
  MonthlyReportDay,
  MonthlyReportResponse,
  TransactionType,
} from '@plywood/shared-types';
import { z } from 'zod';
import { BalanceService } from '../balance/balance.service';
import {
  paiseToRupees,
  serializeTransaction,
  toPaise,
} from '../common/party.util';
import { getTodayKolkataIso } from '../entries/normalization.util';
import { PrismaService } from '../prisma/prisma.service';
import { buildDailyPnlPdf, buildMonthlyPnlPdf } from './reports-pdf.util';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_REGEX = /^\d{4}-\d{2}$/;

export const DailyReportQuerySchema = z.object({
  date: z.string().trim().optional(),
});

export const MonthlyReportQuerySchema = z.object({
  month: z.string().trim().optional(),
});

export const CategoryWiseReportQuerySchema = z.object({
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
});

export const PdfReportQuerySchema = z.object({
  type: z.enum(['daily', 'monthly']).default('daily'),
  date: z.string().trim().optional(),
  month: z.string().trim().optional(),
});

export type DailyReportQuery = z.infer<typeof DailyReportQuerySchema>;
export type MonthlyReportQuery = z.infer<typeof MonthlyReportQuerySchema>;
export type CategoryWiseReportQuery = z.infer<
  typeof CategoryWiseReportQuerySchema
>;
export type PdfReportQuery = z.infer<typeof PdfReportQuerySchema>;

export interface GeneratedPdfReport {
  buffer: Buffer;
  filename: string;
}

function parseValidDate(dateStr: string): {
  isoDate: string;
  start: Date;
  endExclusive: Date;
} {
  if (!DATE_REGEX.test(dateStr)) {
    throw new BadRequestException(
      `Invalid date "${dateStr}". Expected YYYY-MM-DD.`
    );
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new BadRequestException(`Invalid calendar date "${dateStr}".`);
  }

  const nextProbe = new Date(Date.UTC(year, month - 1, day + 1));
  const nextIso = nextProbe.toISOString().slice(0, 10);

  return {
    isoDate: dateStr,
    start: new Date(`${dateStr}T00:00:00.000+05:30`),
    endExclusive: new Date(`${nextIso}T00:00:00.000+05:30`),
  };
}

function parseValidMonth(monthStr: string): {
  monthKey: string;
  daysInMonth: number;
  start: Date;
  endExclusive: Date;
} {
  if (!MONTH_REGEX.test(monthStr)) {
    throw new BadRequestException(
      `Invalid month "${monthStr}". Expected YYYY-MM.`
    );
  }
  const [year, month] = monthStr.split('-').map(Number);
  if (month < 1 || month > 12) {
    throw new BadRequestException(`Invalid calendar month "${monthStr}".`);
  }

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextMonthKey = `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}`;

  return {
    monthKey: monthStr,
    daysInMonth,
    start: new Date(`${monthStr}-01T00:00:00.000+05:30`),
    endExclusive: new Date(`${nextMonthKey}-01T00:00:00.000+05:30`),
  };
}

function accumulateSalesAndExpenses(
  transactions: Array<{ type: string; amount: unknown }>
): { salesPaise: number; expensesPaise: number } {
  let salesPaise = 0;
  let expensesPaise = 0;

  for (const tx of transactions) {
    if (tx.type === TransactionType.SALE) {
      salesPaise += toPaise(tx.amount);
    } else if (tx.type === TransactionType.EXPENSE) {
      expensesPaise += toPaise(tx.amount);
    }
  }

  return { salesPaise, expensesPaise };
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balanceService: BalanceService
  ) {}

  /** Computes daily P&L report using Asia/Kolkata day boundaries. */
  async getDailyReport(dateParam?: string): Promise<DailyReportResponse> {
    const targetDate = dateParam?.trim() || getTodayKolkataIso();
    const { isoDate, start, endExclusive } = parseValidDate(targetDate);

    const [transactions, pending] = await Promise.all([
      this.prisma.transaction.findMany({
        where: {
          deletedAt: null,
          date: {
            gte: start,
            lt: endExclusive,
          },
        },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      }),
      this.balanceService.getPendingTotals(),
    ]);

    const { salesPaise, expensesPaise } =
      accumulateSalesAndExpenses(transactions);

    return {
      date: isoDate,
      totalSales: paiseToRupees(salesPaise),
      totalExpenses: paiseToRupees(expensesPaise),
      profit: paiseToRupees(salesPaise - expensesPaise),
      pendingToReceive: pending.pendingToReceive,
      pendingToPay: pending.pendingToPay,
      transactions: transactions.map(serializeTransaction),
    };
  }

  /** Computes monthly P&L report with a day-by-day breakdown in Asia/Kolkata. */
  async getMonthlyReport(monthParam?: string): Promise<MonthlyReportResponse> {
    const targetMonth =
      monthParam?.trim() || getTodayKolkataIso().slice(0, 7);
    const { monthKey, daysInMonth, start, endExclusive } =
      parseValidMonth(targetMonth);

    const [transactions, pending] = await Promise.all([
      this.prisma.transaction.findMany({
        where: {
          deletedAt: null,
          date: {
            gte: start,
            lt: endExclusive,
          },
        },
        select: {
          type: true,
          date: true,
          amount: true,
        },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      }),
      this.balanceService.getPendingTotals(),
    ]);

    const dayBuckets = new Map<
      string,
      { salesPaise: number; expensesPaise: number }
    >();
    for (let day = 1; day <= daysInMonth; day++) {
      const dayIso = `${monthKey}-${String(day).padStart(2, '0')}`;
      dayBuckets.set(dayIso, { salesPaise: 0, expensesPaise: 0 });
    }

    let totalSalesPaise = 0;
    let totalExpensesPaise = 0;

    for (const tx of transactions) {
      const dayIso = getTodayKolkataIso(tx.date);
      const bucket = dayBuckets.get(dayIso);
      const amountPaise = toPaise(tx.amount);

      if (tx.type === TransactionType.SALE) {
        totalSalesPaise += amountPaise;
        if (bucket) bucket.salesPaise += amountPaise;
      } else if (tx.type === TransactionType.EXPENSE) {
        totalExpensesPaise += amountPaise;
        if (bucket) bucket.expensesPaise += amountPaise;
      }
    }

    const dailyBreakdown: MonthlyReportDay[] = Array.from(
      dayBuckets.entries()
    ).map(([date, bucket]) => ({
      date,
      totalSales: paiseToRupees(bucket.salesPaise),
      totalExpenses: paiseToRupees(bucket.expensesPaise),
      profit: paiseToRupees(bucket.salesPaise - bucket.expensesPaise),
    }));

    return {
      month: monthKey,
      totalSales: paiseToRupees(totalSalesPaise),
      totalExpenses: paiseToRupees(totalExpensesPaise),
      profit: paiseToRupees(totalSalesPaise - totalExpensesPaise),
      pendingToReceive: pending.pendingToReceive,
      pendingToPay: pending.pendingToPay,
      dailyBreakdown,
    };
  }

  /**
   * Computes category-wise expense totals and percentages for an Asia/Kolkata date range.
   * Uses the largest-remainder method in basis points so percentages sum to 100%.
   */
  async getCategoryWiseReport(
    fromParam?: string,
    toParam?: string
  ): Promise<CategoryWiseReportResponse> {
    const todayIso = getTodayKolkataIso();
    const resolvedTo = toParam?.trim() || todayIso;
    const resolvedFrom = fromParam?.trim() || `${resolvedTo.slice(0, 7)}-01`;

    const fromParsed = parseValidDate(resolvedFrom);
    const toParsed = parseValidDate(resolvedTo);

    if (fromParsed.isoDate > toParsed.isoDate) {
      throw new BadRequestException(
        `"from" date (${fromParsed.isoDate}) cannot be after "to" date (${toParsed.isoDate}).`
      );
    }

    const expenses = await this.prisma.transaction.findMany({
      where: {
        deletedAt: null,
        type: TransactionType.EXPENSE,
        date: {
          gte: fromParsed.start,
          lt: toParsed.endExclusive,
        },
      },
      select: {
        amount: true,
        categoryId: true,
        category: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    const buckets = new Map<
      string,
      { categoryId: string; categoryName: string; totalPaise: number }
    >();
    let grandTotalPaise = 0;

    for (const tx of expenses) {
      const amountPaise = toPaise(tx.amount);
      if (amountPaise <= 0) continue;

      const categoryId = tx.category?.id ?? tx.categoryId ?? 'uncategorized';
      const categoryName = tx.category?.name ?? 'Uncategorized';

      grandTotalPaise += amountPaise;
      const existing = buckets.get(categoryId);
      if (existing) {
        existing.totalPaise += amountPaise;
      } else {
        buckets.set(categoryId, {
          categoryId,
          categoryName,
          totalPaise: amountPaise,
        });
      }
    }

    const sorted = Array.from(buckets.values()).sort(
      (a, b) =>
        b.totalPaise - a.totalPaise ||
        a.categoryName.localeCompare(b.categoryName)
    );

    const categories = allocatePercentages(sorted, grandTotalPaise);

    return {
      from: fromParsed.isoDate,
      to: toParsed.isoDate,
      totalExpenses: paiseToRupees(grandTotalPaise),
      categories,
    };
  }

  /** Generates a daily or monthly P&L PDF with category-wise expense breakdown. */
  async getPdfReport(query: PdfReportQuery): Promise<GeneratedPdfReport> {
    const companyName = process.env['COMPANY_NAME']?.trim() || 'PlyTrack';

    if (query.type === 'monthly') {
      const monthly = await this.getMonthlyReport(query.month);
      const { daysInMonth } = parseValidMonth(monthly.month);
      const from = `${monthly.month}-01`;
      const to = `${monthly.month}-${String(daysInMonth).padStart(2, '0')}`;
      const categoryWise = await this.getCategoryWiseReport(from, to);
      const buffer = await buildMonthlyPnlPdf(
        monthly,
        categoryWise,
        companyName
      );
      return {
        buffer,
        filename: `pnl-monthly-${monthly.month}.pdf`,
      };
    }

    const daily = await this.getDailyReport(query.date);
    const categoryWise = await this.getCategoryWiseReport(
      daily.date,
      daily.date
    );
    const buffer = await buildDailyPnlPdf(daily, categoryWise, companyName);
    return {
      buffer,
      filename: `pnl-daily-${daily.date}.pdf`,
    };
  }
}

function allocatePercentages(
  items: Array<{
    categoryId: string;
    categoryName: string;
    totalPaise: number;
  }>,
  grandTotalPaise: number
): CategoryWiseExpenseItem[] {
  if (items.length === 0 || grandTotalPaise <= 0) {
    return [];
  }

  const TOTAL_BASIS_POINTS = 10_000; // 100.00%
  const allocations = items.map((item, index) => {
    const exactBp = (item.totalPaise * TOTAL_BASIS_POINTS) / grandTotalPaise;
    const floorBp = Math.floor(exactBp);
    return {
      index,
      item,
      bp: floorBp,
      remainder: exactBp - floorBp,
    };
  });

  const allocatedSum = allocations.reduce((sum, entry) => sum + entry.bp, 0);
  const remainingBp = TOTAL_BASIS_POINTS - allocatedSum;

  const byRemainder = [...allocations].sort(
    (a, b) =>
      b.remainder - a.remainder ||
      b.item.totalPaise - a.item.totalPaise ||
      a.item.categoryName.localeCompare(b.item.categoryName)
  );

  for (let i = 0; i < remainingBp; i++) {
    byRemainder[i].bp += 1;
  }

  return allocations.map(({ item, bp }) => ({
    categoryId: item.categoryId,
    categoryName: item.categoryName,
    total: paiseToRupees(item.totalPaise),
    percentage: bp / 100,
  }));
}
