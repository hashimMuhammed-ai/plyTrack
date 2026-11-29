import { BadRequestException, StreamableFile } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CategoryWiseReportResponseSchema,
  DailyReportResponseSchema,
  MonthlyReportResponseSchema,
  TransactionType,
} from '@plywood/shared-types';
import type { Response } from 'express';
import { inflateSync } from 'node:zlib';
import { BalanceService } from '../balance/balance.service';
import { TransactionRecord } from '../common/party.util';
import { PrismaService } from '../prisma/prisma.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

describe('ReportsService & ReportsController', () => {
  let service: ReportsService;
  let controller: ReportsController;
  let storedTransactions: TransactionRecord[];

  const makeTx = (
    overrides: Partial<TransactionRecord> &
      Pick<TransactionRecord, 'id' | 'type' | 'date' | 'amount' | 'amountPaid'>
  ): TransactionRecord => ({
    categoryId: null,
    customerId: null,
    supplierId: null,
    itemName: null,
    quantity: null,
    unit: null,
    rawText: 'sample entry',
    notes: null,
    createdAt: overrides.date,
    updatedAt: overrides.date,
    deletedAt: null,
    ...overrides,
  });

  beforeEach(async () => {
    storedTransactions = [];

    const categoryNames: Record<string, string> = {
      'cat-wood': 'Wood',
      'cat-veneer': 'Veneer',
      'cat-labour': 'Labour',
      'cat-transport': 'Transport',
    };

    const prismaMock = {
      transaction: {
        findMany: jest.fn(
          ({
            where,
            orderBy,
          }: {
            where?: {
              deletedAt?: null;
              type?: TransactionType;
              date?: { gte?: Date; lt?: Date };
            };
            orderBy?: Array<Record<string, 'asc' | 'desc'>>;
          }) => {
            const filtered = storedTransactions.filter((tx) => {
              if (where?.deletedAt === null && tx.deletedAt !== null) {
                return false;
              }
              if (where?.type !== undefined && tx.type !== where.type) {
                return false;
              }
              if (where?.date?.gte && tx.date < where.date.gte) {
                return false;
              }
              if (where?.date?.lt && tx.date >= where.date.lt) {
                return false;
              }
              return true;
            });

            if (orderBy?.some((o) => o['date'] === 'desc')) {
              filtered.sort((a, b) => b.date.getTime() - a.date.getTime());
            } else if (orderBy?.some((o) => o['date'] === 'asc')) {
              filtered.sort((a, b) => a.date.getTime() - b.date.getTime());
            }

            return Promise.resolve(
              filtered.map((tx) => ({
                ...tx,
                category: tx.categoryId
                  ? {
                      id: tx.categoryId,
                      name: categoryNames[tx.categoryId] ?? tx.categoryId,
                    }
                  : null,
              }))
            );
          }
        ),
      },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [ReportsController],
      providers: [
        ReportsService,
        BalanceService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = moduleRef.get(ReportsService);
    controller = moduleRef.get(ReportsController);
  });

  it('computes daily P&L matching manual calculation on sample data and excludes payments from profit', async () => {
    storedTransactions = [
      // Nov 15 IST (10:00 IST) -> Sale 45,000, paid 20,000 (pending receive: 25,000)
      makeTx({
        id: 'tx-1',
        type: TransactionType.SALE,
        date: new Date('2026-11-15T10:00:00.000+05:30'),
        amount: '45000.00',
        amountPaid: '20000.00',
        customerId: 'cust-ravi',
      }),
      // Nov 15 IST (14:00 IST) -> Expense 100,000, fully paid
      makeTx({
        id: 'tx-2',
        type: TransactionType.EXPENSE,
        date: new Date('2026-11-15T14:00:00.000+05:30'),
        amount: '100000.00',
        amountPaid: '100000.00',
        categoryId: 'cat-wood',
      }),
      // Nov 15 IST (16:00 IST) -> Supplier credit expense 60,000, paid 10,000 (pending pay: 50,000)
      makeTx({
        id: 'tx-3',
        type: TransactionType.EXPENSE,
        date: new Date('2026-11-15T16:00:00.000+05:30'),
        amount: '60000.00',
        amountPaid: '10000.00',
        categoryId: 'cat-veneer',
        supplierId: 'sup-suresh',
      }),
      // Nov 15 IST -> Payment received 5,000 (reduces pendingToReceive to 20,000, must NOT affect sales/profit)
      makeTx({
        id: 'tx-4',
        type: TransactionType.PAYMENT_RECEIVED,
        date: new Date('2026-11-15T18:00:00.000+05:30'),
        amount: '5000.00',
        amountPaid: '5000.00',
        customerId: 'cust-ravi',
      }),
      // Nov 15 IST -> Payment made 15,000 (reduces pendingToPay to 35,000, must NOT affect expenses/profit)
      makeTx({
        id: 'tx-5',
        type: TransactionType.PAYMENT_MADE,
        date: new Date('2026-11-15T19:00:00.000+05:30'),
        amount: '15000.00',
        amountPaid: '15000.00',
        supplierId: 'sup-suresh',
      }),
      // Soft-deleted sale on Nov 15 -> must be ignored
      makeTx({
        id: 'tx-deleted',
        type: TransactionType.SALE,
        date: new Date('2026-11-15T12:00:00.000+05:30'),
        amount: '99999.00',
        amountPaid: '99999.00',
        customerId: 'cust-ravi',
        deletedAt: new Date('2026-11-15T13:00:00.000+05:30'),
      }),
    ];

    const report = await controller.getDaily({ date: '2026-11-15' });
    expect(() => DailyReportResponseSchema.parse(report)).not.toThrow();

    expect(report.date).toBe('2026-11-15');
    expect(report.totalSales).toBe(45000);
    expect(report.totalExpenses).toBe(160000);
    expect(report.profit).toBe(-115000);
    expect(report.pendingToReceive).toBe(20000);
    expect(report.pendingToPay).toBe(35000);
    expect(report.transactions.map((t) => t.id)).toEqual([
      'tx-5',
      'tx-4',
      'tx-3',
      'tx-2',
      'tx-1',
    ]);
  });

  it('respects Asia/Kolkata day boundaries around 18:30 UTC (midnight IST)', async () => {
    storedTransactions = [
      // 2026-11-15 18:29:59.999 UTC === 2026-11-15 23:59:59.999 +05:30 (belongs to Nov 15)
      makeTx({
        id: 'nov-15-last-ms',
        type: TransactionType.SALE,
        date: new Date('2026-11-15T18:29:59.999Z'),
        amount: '1000.50',
        amountPaid: '1000.50',
      }),
      // 2026-11-15 18:30:00.000 UTC === 2026-11-16 00:00:00.000 +05:30 (belongs to Nov 16)
      makeTx({
        id: 'nov-16-first-ms',
        type: TransactionType.SALE,
        date: new Date('2026-11-15T18:30:00.000Z'),
        amount: '2500.25',
        amountPaid: '2500.25',
      }),
    ];

    const nov15 = await service.getDailyReport('2026-11-15');
    expect(nov15.totalSales).toBe(1000.5);
    expect(nov15.transactions.map((t) => t.id)).toEqual(['nov-15-last-ms']);

    const nov16 = await service.getDailyReport('2026-11-16');
    expect(nov16.totalSales).toBe(2500.25);
    expect(nov16.transactions.map((t) => t.id)).toEqual(['nov-16-first-ms']);
  });

  it('computes monthly P&L with day-by-day breakdown and Asia/Kolkata month boundaries', async () => {
    storedTransactions = [
      // Oct 31 23:59:59 IST -> outside Nov
      makeTx({
        id: 'oct-31',
        type: TransactionType.SALE,
        date: new Date('2026-10-31T23:59:59.000+05:30'),
        amount: '5000.00',
        amountPaid: '5000.00',
      }),
      // Nov 1 00:00:00 IST (which is Oct 31 18:30:00 UTC!) -> inside Nov 1
      makeTx({
        id: 'nov-01',
        type: TransactionType.SALE,
        date: new Date('2026-10-31T18:30:00.000Z'),
        amount: '12000.40',
        amountPaid: '10000.40',
        customerId: 'cust-1',
      }),
      // Nov 10 expense
      makeTx({
        id: 'nov-10-exp',
        type: TransactionType.EXPENSE,
        date: new Date('2026-11-10T11:15:00.000+05:30'),
        amount: '3500.15',
        amountPaid: '1500.15',
        supplierId: 'sup-1',
      }),
      // Nov 10 payment received -> must not affect sales/profit
      makeTx({
        id: 'nov-10-pay',
        type: TransactionType.PAYMENT_RECEIVED,
        date: new Date('2026-11-10T15:00:00.000+05:30'),
        amount: '1000.00',
        amountPaid: '1000.00',
        customerId: 'cust-1',
      }),
      // Dec 1 00:00:00 IST -> outside Nov
      makeTx({
        id: 'dec-01',
        type: TransactionType.EXPENSE,
        date: new Date('2026-12-01T00:00:00.000+05:30'),
        amount: '9000.00',
        amountPaid: '9000.00',
      }),
    ];

    const report = await controller.getMonthly({ month: '2026-11' });
    expect(() => MonthlyReportResponseSchema.parse(report)).not.toThrow();

    expect(report.month).toBe('2026-11');
    expect(report.totalSales).toBe(12000.4);
    expect(report.totalExpenses).toBe(3500.15);
    expect(report.profit).toBe(8500.25);
    expect(report.pendingToReceive).toBe(1000);
    expect(report.pendingToPay).toBe(2000);

    expect(report.dailyBreakdown).toHaveLength(30);
    expect(report.dailyBreakdown[0]).toEqual({
      date: '2026-11-01',
      totalSales: 12000.4,
      totalExpenses: 0,
      profit: 12000.4,
    });
    expect(report.dailyBreakdown[9]).toEqual({
      date: '2026-11-10',
      totalSales: 0,
      totalExpenses: 3500.15,
      profit: -3500.15,
    });
    expect(report.dailyBreakdown[29]).toEqual({
      date: '2026-11-30',
      totalSales: 0,
      totalExpenses: 0,
      profit: 0,
    });
  });

  it('rejects invalid date and month query parameters', async () => {
    await expect(controller.getDaily({ date: '2026-02-30' })).rejects.toThrow(
      BadRequestException
    );
    await expect(controller.getDaily({ date: 'invalid' })).rejects.toThrow(
      BadRequestException
    );
    await expect(controller.getMonthly({ month: '2026-13' })).rejects.toThrow(
      BadRequestException
    );
    await expect(controller.getMonthly({ month: '2026-1' })).rejects.toThrow(
      BadRequestException
    );
  });

  it('computes category-wise expenses with percentages summing to exactly 100%', async () => {
    storedTransactions = [
      // Three equal expenses (10,000 each) -> 33.333...% each, must sum to 100%
      makeTx({
        id: 'exp-wood',
        type: TransactionType.EXPENSE,
        date: new Date('2026-11-05T10:00:00.000+05:30'),
        amount: '10000.00',
        amountPaid: '10000.00',
        categoryId: 'cat-wood',
      }),
      makeTx({
        id: 'exp-veneer',
        type: TransactionType.EXPENSE,
        date: new Date('2026-11-06T12:00:00.000+05:30'),
        amount: '10000.00',
        amountPaid: '10000.00',
        categoryId: 'cat-veneer',
      }),
      makeTx({
        id: 'exp-labour',
        type: TransactionType.EXPENSE,
        date: new Date('2026-11-07T15:00:00.000+05:30'),
        amount: '10000.00',
        amountPaid: '10000.00',
        categoryId: 'cat-labour',
      }),
      // Non-expense & soft-deleted & out-of-range transactions must be ignored
      makeTx({
        id: 'sale-1',
        type: TransactionType.SALE,
        date: new Date('2026-11-06T12:00:00.000+05:30'),
        amount: '50000.00',
        amountPaid: '50000.00',
      }),
      makeTx({
        id: 'exp-deleted',
        type: TransactionType.EXPENSE,
        date: new Date('2026-11-06T12:00:00.000+05:30'),
        amount: '25000.00',
        amountPaid: '25000.00',
        categoryId: 'cat-transport',
        deletedAt: new Date('2026-11-06T13:00:00.000+05:30'),
      }),
      makeTx({
        id: 'exp-outside',
        type: TransactionType.EXPENSE,
        date: new Date('2026-11-08T00:00:00.000+05:30'),
        amount: '5000.00',
        amountPaid: '5000.00',
        categoryId: 'cat-transport',
      }),
    ];

    const report = await controller.getCategoryWise({
      from: '2026-11-01',
      to: '2026-11-07',
    });
    expect(() => CategoryWiseReportResponseSchema.parse(report)).not.toThrow();

    expect(report.from).toBe('2026-11-01');
    expect(report.to).toBe('2026-11-07');
    expect(report.totalExpenses).toBe(30000);
    expect(report.categories).toHaveLength(3);

    const percentageSum =
      report.categories.reduce(
        (sum, item) => sum + Math.round(item.percentage * 100),
        0
      ) / 100;
    expect(percentageSum).toBe(100);
  });

  it('returns empty categories when no expenses exist in range and rejects invalid ranges', async () => {
    const empty = await controller.getCategoryWise({
      from: '2026-11-01',
      to: '2026-11-07',
    });
    expect(empty).toEqual({
      from: '2026-11-01',
      to: '2026-11-07',
      totalExpenses: 0,
      categories: [],
    });

    await expect(
      controller.getCategoryWise({ from: '2026-11-10', to: '2026-11-05' })
    ).rejects.toThrow(BadRequestException);
    await expect(
      controller.getCategoryWise({ from: 'bad-date', to: '2026-11-05' })
    ).rejects.toThrow(BadRequestException);
  });

  function extractPdfText(pdfBuffer: Buffer): string {
    const raw = pdfBuffer.toString('latin1');
    const chunks: string[] = [raw];
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match: RegExpExecArray | null;
    while ((match = streamRegex.exec(raw)) !== null) {
      try {
        const inflated = inflateSync(Buffer.from(match[1], 'latin1')).toString(
          'latin1'
        );
        chunks.push(inflated);
        const tjRegex = /\[([^\]]+)\]\s*TJ/g;
        let tjMatch: RegExpExecArray | null;
        while ((tjMatch = tjRegex.exec(inflated)) !== null) {
          const hexParts = tjMatch[1].match(/<([0-9a-fA-F]+)>/g) ?? [];
          const decoded = hexParts
            .map((h) => Buffer.from(h.slice(1, -1), 'hex').toString('latin1'))
            .join('');
          chunks.push(decoded);
        }
      } catch {
        // Non-deflate stream; already included in raw
      }
    }
    return chunks.join('\n');
  }

  it('generates a valid daily P&L PDF matching the JSON reports', async () => {
    storedTransactions = [
      makeTx({
        id: 'tx-sale',
        type: TransactionType.SALE,
        date: new Date('2026-11-15T10:00:00.000+05:30'),
        amount: '45000.00',
        amountPaid: '20000.00',
        customerId: 'cust-ravi',
        itemName: '20 plywood sheets',
      }),
      makeTx({
        id: 'tx-exp',
        type: TransactionType.EXPENSE,
        date: new Date('2026-11-15T14:00:00.000+05:30'),
        amount: '100000.00',
        amountPaid: '100000.00',
        categoryId: 'cat-wood',
        itemName: 'Timber logs',
      }),
    ];

    const headers: Record<string, string> = {};
    const mockRes = {
      setHeader: jest.fn((name: string, value: string) => {
        headers[name] = value;
      }),
    } as unknown as Response;

    const file = await controller.getPdf(
      { type: 'daily', date: '2026-11-15' },
      mockRes
    );

    expect(file).toBeInstanceOf(StreamableFile);
    expect(headers['Content-Type']).toBe('application/pdf');
    expect(headers['Content-Disposition']).toBe(
      'attachment; filename="pnl-daily-2026-11-15.pdf"'
    );

    const buffer = file.getStream().read() as Buffer;
    const raw = buffer.toString('latin1');
    expect(raw.startsWith('%PDF-1.')).toBe(true);
    expect(raw.trimEnd().endsWith('%%EOF')).toBe(true);

    const text = extractPdfText(buffer);
    expect(text).toContain('Daily Profit & Loss Report');
    expect(text).toContain('2026-11-15');
    expect(text).toContain('45,000.00');
    expect(text).toContain('1,00,000.00');
    expect(text).toContain('Wood');
    expect(text).toContain('100.00%');
  });

  it('generates a valid monthly P&L PDF and rejects invalid PDF queries', async () => {
    storedTransactions = [
      makeTx({
        id: 'nov-sale',
        type: TransactionType.SALE,
        date: new Date('2026-11-01T10:00:00.000+05:30'),
        amount: '12000.00',
        amountPaid: '12000.00',
      }),
      makeTx({
        id: 'nov-exp',
        type: TransactionType.EXPENSE,
        date: new Date('2026-11-10T11:00:00.000+05:30'),
        amount: '3500.00',
        amountPaid: '3500.00',
        categoryId: 'cat-labour',
      }),
    ];

    const headers: Record<string, string> = {};
    const mockRes = {
      setHeader: jest.fn((name: string, value: string) => {
        headers[name] = value;
      }),
    } as unknown as Response;

    const file = await controller.getPdf(
      { type: 'monthly', month: '2026-11' },
      mockRes
    );

    expect(headers['Content-Type']).toBe('application/pdf');
    expect(headers['Content-Disposition']).toBe(
      'attachment; filename="pnl-monthly-2026-11.pdf"'
    );

    const buffer = file.getStream().read() as Buffer;
    const raw = buffer.toString('latin1');
    expect(raw.startsWith('%PDF-1.')).toBe(true);
    expect(raw.trimEnd().endsWith('%%EOF')).toBe(true);

    const text = extractPdfText(buffer);
    expect(text).toContain('Monthly Profit & Loss Report');
    expect(text).toContain('2026-11');
    expect(text).toContain('12,000.00');
    expect(text).toContain('3,500.00');
    expect(text).toContain('8,500.00');
    expect(text).toContain('Labour');

    await expect(
      controller.getPdf({ type: 'weekly' }, mockRes)
    ).rejects.toThrow(BadRequestException);
    await expect(
      controller.getPdf({ type: 'daily', date: 'invalid-date' }, mockRes)
    ).rejects.toThrow(BadRequestException);
  });
});
