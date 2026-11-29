import { Injectable } from '@nestjs/common';
import { TransactionType } from '@plywood/shared-types';
import {
  computeCustomerBalance,
  computeSupplierBalance,
  TransactionRecord,
} from '../common/party.util';
import { PrismaService } from '../prisma/prisma.service';

export type BalanceTransactionInput = Pick<
  TransactionRecord,
  'type' | 'amount' | 'amountPaid' | 'deletedAt'
>;

export interface PendingTotals {
  pendingToReceive: number;
  pendingToPay: number;
}

@Injectable()
export class BalanceService {
  constructor(private readonly prisma: PrismaService) {}

  /** Computes customer balance: Σ(SALE.amount − SALE.amountPaid) − Σ(PAYMENT_RECEIVED.amount). */
  calculateCustomerBalance(transactions: BalanceTransactionInput[]): number {
    return computeCustomerBalance(transactions);
  }

  /** Computes supplier balance: Σ(EXPENSE.amount − EXPENSE.amountPaid) − Σ(PAYMENT_MADE.amount). */
  calculateSupplierBalance(transactions: BalanceTransactionInput[]): number {
    return computeSupplierBalance(transactions);
  }

  /** Queries non-deleted transactions for a customer and returns their computed balance. */
  async getCustomerBalance(customerId: string): Promise<number> {
    const transactions = await this.prisma.transaction.findMany({
      where: {
        customerId,
        deletedAt: null,
        type: { in: [TransactionType.SALE, TransactionType.PAYMENT_RECEIVED] },
      },
      select: {
        type: true,
        amount: true,
        amountPaid: true,
        deletedAt: true,
      },
    });
    return this.calculateCustomerBalance(transactions);
  }

  /** Queries non-deleted transactions for a supplier and returns their computed balance. */
  async getSupplierBalance(supplierId: string): Promise<number> {
    const transactions = await this.prisma.transaction.findMany({
      where: {
        supplierId,
        deletedAt: null,
        type: { in: [TransactionType.EXPENSE, TransactionType.PAYMENT_MADE] },
      },
      select: {
        type: true,
        amount: true,
        amountPaid: true,
        deletedAt: true,
      },
    });
    return this.calculateSupplierBalance(transactions);
  }

  /** Computes overall pending-to-receive (customers) and pending-to-pay (suppliers). */
  async getPendingTotals(): Promise<PendingTotals> {
    const transactions = await this.prisma.transaction.findMany({
      where: { deletedAt: null },
      select: {
        type: true,
        amount: true,
        amountPaid: true,
        customerId: true,
        supplierId: true,
        deletedAt: true,
      },
    });

    const customerTxs = transactions.filter((tx) => tx.customerId !== null);
    const supplierTxs = transactions.filter((tx) => tx.supplierId !== null);

    return {
      pendingToReceive: this.calculateCustomerBalance(customerTxs),
      pendingToPay: this.calculateSupplierBalance(supplierTxs),
    };
  }
}
