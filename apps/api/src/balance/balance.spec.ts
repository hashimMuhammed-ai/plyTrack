import { Test } from '@nestjs/testing';
import { TransactionType } from '@plywood/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { BalanceService, BalanceTransactionInput } from './balance.service';

interface MockStoredTx extends BalanceTransactionInput {
  customerId: string | null;
  supplierId: string | null;
}

describe('BalanceService', () => {
  let service: BalanceService;
  let storedTransactions: MockStoredTx[];

  beforeEach(async () => {
    storedTransactions = [];

    const prismaMock = {
      transaction: {
        findMany: jest.fn(
          ({
            where,
          }: {
            where?: {
              customerId?: string;
              supplierId?: string;
              deletedAt?: null;
              type?: { in: TransactionType[] };
            };
          }) => {
            const filtered = storedTransactions.filter((tx) => {
              if (where?.deletedAt === null && tx.deletedAt !== null)
                return false;
              if (
                where?.customerId !== undefined &&
                tx.customerId !== where.customerId
              )
                return false;
              if (
                where?.supplierId !== undefined &&
                tx.supplierId !== where.supplierId
              )
                return false;
              if (
                where?.type?.in &&
                !where.type.in.includes(tx.type as TransactionType)
              )
                return false;
              return true;
            });
            return Promise.resolve(filtered);
          }
        ),
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        BalanceService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = moduleRef.get(BalanceService);
  });

  it('computes customer balance for a credit sale', async () => {
    storedTransactions.push({
      type: TransactionType.SALE,
      amount: '45000.00',
      amountPaid: '0.00',
      customerId: 'cust-1',
      supplierId: null,
      deletedAt: null,
    });

    expect(await service.getCustomerBalance('cust-1')).toBe(45000);
  });

  it('computes customer balance for partial payment and subsequent payment received', async () => {
    storedTransactions.push(
      {
        type: TransactionType.SALE,
        amount: '45000.00',
        amountPaid: '20000.00',
        customerId: 'cust-1',
        supplierId: null,
        deletedAt: null,
      },
      {
        type: TransactionType.PAYMENT_RECEIVED,
        amount: '15000.00',
        amountPaid: '15000.00',
        customerId: 'cust-1',
        supplierId: null,
        deletedAt: null,
      }
    );

    // (45000 - 20000) - 15000 = 10000
    expect(await service.getCustomerBalance('cust-1')).toBe(10000);
  });

  it('computes zero customer balance for full payment', async () => {
    storedTransactions.push({
      type: TransactionType.SALE,
      amount: '30000.00',
      amountPaid: '30000.00',
      customerId: 'cust-1',
      supplierId: null,
      deletedAt: null,
    });

    expect(await service.getCustomerBalance('cust-1')).toBe(0);

    // Also test credit sale settled in full by a later PAYMENT_RECEIVED
    storedTransactions.push(
      {
        type: TransactionType.SALE,
        amount: '12500.50',
        amountPaid: '2500.50',
        customerId: 'cust-1',
        supplierId: null,
        deletedAt: null,
      },
      {
        type: TransactionType.PAYMENT_RECEIVED,
        amount: '10000.00',
        amountPaid: '10000.00',
        customerId: 'cust-1',
        supplierId: null,
        deletedAt: null,
      }
    );

    expect(await service.getCustomerBalance('cust-1')).toBe(0);
  });

  it('computes supplier balance for a supplier credit purchase', async () => {
    storedTransactions.push({
      type: TransactionType.EXPENSE,
      amount: '60000.00',
      amountPaid: '10000.00',
      customerId: null,
      supplierId: 'sup-1',
      deletedAt: null,
    });

    // 60000 - 10000 = 50000
    expect(await service.getSupplierBalance('sup-1')).toBe(50000);
  });

  it('reduces supplier balance when payment is made', async () => {
    storedTransactions.push(
      {
        type: TransactionType.EXPENSE,
        amount: '60000.00',
        amountPaid: '10000.00',
        customerId: null,
        supplierId: 'sup-1',
        deletedAt: null,
      },
      {
        type: TransactionType.PAYMENT_MADE,
        amount: '25000.00',
        amountPaid: '25000.00',
        customerId: null,
        supplierId: 'sup-1',
        deletedAt: null,
      }
    );

    // (60000 - 10000) - 25000 = 25000
    expect(await service.getSupplierBalance('sup-1')).toBe(25000);
  });

  it('ignores soft-deleted transactions and preserves decimal precision', async () => {
    storedTransactions.push(
      {
        type: TransactionType.SALE,
        amount: '100.10',
        amountPaid: '0.00',
        customerId: 'cust-1',
        supplierId: null,
        deletedAt: null,
      },
      {
        type: TransactionType.SALE,
        amount: '200.20',
        amountPaid: '0.00',
        customerId: 'cust-1',
        supplierId: null,
        deletedAt: null,
      },
      {
        type: TransactionType.SALE,
        amount: '9999.00',
        amountPaid: '0.00',
        customerId: 'cust-1',
        supplierId: null,
        deletedAt: new Date('2026-01-12T00:00:00.000Z'),
      },
      {
        type: TransactionType.EXPENSE,
        amount: '500.75',
        amountPaid: '100.25',
        customerId: null,
        supplierId: 'sup-1',
        deletedAt: null,
      }
    );

    const totals = await service.getPendingTotals();
    expect(totals.pendingToReceive).toBe(300.3);
    expect(totals.pendingToPay).toBe(400.5);
  });
});
