import {
  CategorySchema,
  CategoryWiseReportResponseSchema,
  CustomerSchema,
  DailyReportResponseSchema,
  DEFAULT_CATEGORIES,
  MonthlyReportResponseSchema,
  ParsedEntrySchema,
  sharedTypes,
  SupplierSchema,
  TransactionSchema,
  TransactionType,
} from '../index';

describe('sharedTypes', () => {
  it('should work', () => {
    expect(sharedTypes()).toEqual('shared-types');
  });

  it('validates ParsedEntry with TransactionType', () => {
    const parsed = ParsedEntrySchema.parse({
      type: TransactionType.SALE,
      amount: 45000,
      amountPaid: 20000,
      quantity: 20,
      unit: 'sheets',
      customerName: 'Ravi',
      customerMatches: [{ id: 'cust-1', name: 'Ravi K' }],
      date: '2026-11-25',
      rawText: 'sold 20 sheets to Ravi 45000 paid 20000',
      needsClarification: true,
      clarificationQuestions: ['Did you mean Ravi K, or is this a new customer?'],
    });
    expect(parsed.type).toBe(TransactionType.SALE);
    expect(parsed.amountPaid).toBe(20000);
  });

  it('validates entity and report schemas', () => {
    expect(DEFAULT_CATEGORIES).toHaveLength(11);
    const category = CategorySchema.parse({
      id: 'cat-1',
      name: 'Wood',
      isActive: true,
    });
    const customer = CustomerSchema.parse({
      id: 'cust-1',
      name: 'Ravi',
      createdAt: '2026-11-25T00:00:00.000Z',
    });
    const supplier = SupplierSchema.parse({
      id: 'sup-1',
      name: 'Suresh',
      createdAt: '2026-11-25T00:00:00.000Z',
    });
    const tx = TransactionSchema.parse({
      id: 'tx-1',
      type: TransactionType.EXPENSE,
      date: '2026-11-25T00:00:00.000Z',
      amount: 100000,
      amountPaid: 100000,
      categoryId: category.id,
      supplierId: supplier.id,
      rawText: 'wood buyed 100000',
      createdAt: '2026-11-25T00:00:00.000Z',
      updatedAt: '2026-11-25T00:00:00.000Z',
    });
    const daily = DailyReportResponseSchema.parse({
      date: '2026-11-25',
      totalSales: 45000,
      totalExpenses: 100000,
      profit: -55000,
      pendingToReceive: 25000,
      pendingToPay: 0,
      transactions: [tx],
    });
    const monthly = MonthlyReportResponseSchema.parse({
      month: '2026-11',
      totalSales: 45000,
      totalExpenses: 100000,
      profit: -55000,
      pendingToReceive: 25000,
      pendingToPay: 0,
      dailyBreakdown: [
        {
          date: '2026-11-25',
          totalSales: 45000,
          totalExpenses: 100000,
          profit: -55000,
        },
      ],
    });
    const categoryWise = CategoryWiseReportResponseSchema.parse({
      from: '2026-11-01',
      to: '2026-11-30',
      totalExpenses: 100000,
      categories: [
        {
          categoryId: category.id,
          categoryName: category.name,
          total: 100000,
          percentage: 100,
        },
      ],
    });

    expect(customer.name).toBe('Ravi');
    expect(daily.transactions).toHaveLength(1);
    expect(monthly.dailyBreakdown).toHaveLength(1);
    expect(categoryWise.categories[0]?.percentage).toBe(100);
  });
});
