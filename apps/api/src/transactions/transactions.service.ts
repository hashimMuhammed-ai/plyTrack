import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Transaction, TransactionType } from '@plywood/shared-types';
import { z } from 'zod';
import { serializeTransaction, toPaise } from '../common/party.util';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const CreateTransactionSchema = z.object({
  type: z.nativeEnum(TransactionType),
  date: z.string().trim().min(1).optional(),
  amount: z.number().positive('Amount must be greater than 0'),
  amountPaid: z
    .number()
    .nonnegative('Amount paid cannot be negative')
    .optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
  customerId: z.string().trim().min(1).nullable().optional(),
  supplierId: z.string().trim().min(1).nullable().optional(),
  itemName: z.string().trim().max(200).nullable().optional(),
  quantity: z.number().positive('Quantity must be positive').nullable().optional(),
  unit: z.string().trim().max(50).nullable().optional(),
  rawText: z.string().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const UpdateTransactionSchema = z
  .object({
    type: z.nativeEnum(TransactionType).optional(),
    date: z.string().trim().min(1).optional(),
    amount: z.number().positive('Amount must be greater than 0').optional(),
    amountPaid: z
      .number()
      .nonnegative('Amount paid cannot be negative')
      .optional(),
    categoryId: z.string().trim().min(1).nullable().optional(),
    customerId: z.string().trim().min(1).nullable().optional(),
    supplierId: z.string().trim().min(1).nullable().optional(),
    itemName: z.string().trim().max(200).nullable().optional(),
    quantity: z.number().positive('Quantity must be positive').nullable().optional(),
    unit: z.string().trim().max(50).nullable().optional(),
    rawText: z.string().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const ListTransactionsQuerySchema = z.object({
  type: z.nativeEnum(TransactionType).optional(),
  categoryId: z.string().trim().min(1).optional(),
  customerId: z.string().trim().min(1).optional(),
  supplierId: z.string().trim().min(1).optional(),
  from: z.string().trim().min(1).optional(),
  to: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateTransactionInput = z.infer<typeof CreateTransactionSchema>;
export type UpdateTransactionInput = z.infer<typeof UpdateTransactionSchema>;
export type ListTransactionsQuery = z.infer<typeof ListTransactionsQuerySchema>;

export interface PaginatedTransactions {
  data: Transaction[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseTransactionDate(value: string, boundary: 'start' | 'end' = 'start'): Date {
  if (DATE_ONLY_REGEX.test(value)) {
    const suffix =
      boundary === 'start' ? 'T00:00:00.000+05:30' : 'T23:59:59.999+05:30';
    return new Date(`${value}${suffix}`);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`Invalid date: "${value}"`);
  }
  return parsed;
}

function formatDecimalString(value: number, decimals = 2): string {
  return value.toFixed(decimals);
}

interface NormalizedTransactionFields {
  type: TransactionType;
  amountPaise: number;
  amountPaidPaise: number;
  categoryId: string | null;
  customerId: string | null;
  supplierId: string | null;
}

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Lists non-deleted transactions with optional filters and pagination. */
  async findAll(query: ListTransactionsQuery): Promise<PaginatedTransactions> {
    const where: Prisma.TransactionWhereInput = {
      deletedAt: null,
      ...(query.type ? { type: query.type } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
    };

    if (query.from || query.to) {
      where.date = {
        ...(query.from ? { gte: parseTransactionDate(query.from, 'start') } : {}),
        ...(query.to ? { lte: parseTransactionDate(query.to, 'end') } : {}),
      };
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.transaction.count({ where }),
    ]);

    return {
      data: rows.map(serializeTransaction),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  /** Returns a single non-deleted transaction by ID. */
  async findOne(id: string): Promise<Transaction> {
    const tx = await this.prisma.transaction.findFirst({
      where: { id, deletedAt: null },
    });
    if (!tx) {
      throw new NotFoundException('Transaction not found');
    }
    return serializeTransaction(tx);
  }

  /** Creates a new transaction after validating type-specific business rules. */
  async create(input: CreateTransactionInput): Promise<Transaction> {
    const amountPaise = toPaise(input.amount.toFixed(2));
    const amountPaidPaise =
      input.amountPaid !== undefined
        ? toPaise(input.amountPaid.toFixed(2))
        : amountPaise;

    const normalized: NormalizedTransactionFields = {
      type: input.type,
      amountPaise,
      amountPaidPaise,
      categoryId: input.categoryId ?? null,
      customerId: input.customerId ?? null,
      supplierId: input.supplierId ?? null,
    };

    await this.validateTransactionFields(normalized);

    const date = input.date
      ? parseTransactionDate(input.date, 'start')
      : new Date();

    const created = await this.prisma.transaction.create({
      data: {
        type: normalized.type,
        date,
        amount: formatDecimalString(normalized.amountPaise / 100),
        amountPaid: formatDecimalString(normalized.amountPaidPaise / 100),
        categoryId: normalized.categoryId,
        customerId: normalized.customerId,
        supplierId: normalized.supplierId,
        itemName: input.itemName ?? null,
        quantity:
          input.quantity !== undefined && input.quantity !== null
            ? formatDecimalString(input.quantity, 3)
            : null,
        unit: input.unit ?? null,
        rawText: input.rawText ?? '',
        notes: input.notes ?? null,
      },
    });

    return serializeTransaction(created);
  }

  /** Updates an existing non-deleted transaction and re-validates type rules. */
  async update(
    id: string,
    input: UpdateTransactionInput
  ): Promise<Transaction> {
    const existing = await this.prisma.transaction.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Transaction not found');
    }

    const nextType = input.type ?? (existing.type as TransactionType);
    const nextAmountPaise =
      input.amount !== undefined
        ? toPaise(input.amount.toFixed(2))
        : toPaise(existing.amount);

    let nextAmountPaidPaise =
      input.amountPaid !== undefined
        ? toPaise(input.amountPaid.toFixed(2))
        : toPaise(existing.amountPaid);

    if (
      (nextType === TransactionType.PAYMENT_RECEIVED ||
        nextType === TransactionType.PAYMENT_MADE) &&
      input.amount !== undefined &&
      input.amountPaid === undefined
    ) {
      nextAmountPaidPaise = nextAmountPaise;
    }

    const normalized: NormalizedTransactionFields = {
      type: nextType,
      amountPaise: nextAmountPaise,
      amountPaidPaise: nextAmountPaidPaise,
      categoryId:
        input.categoryId !== undefined ? input.categoryId : existing.categoryId,
      customerId:
        input.customerId !== undefined ? input.customerId : existing.customerId,
      supplierId:
        input.supplierId !== undefined ? input.supplierId : existing.supplierId,
    };

    await this.validateTransactionFields(normalized);

    const updated = await this.prisma.transaction.update({
      where: { id },
      data: {
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.date !== undefined
          ? { date: parseTransactionDate(input.date, 'start') }
          : {}),
        ...(input.amount !== undefined
          ? { amount: formatDecimalString(normalized.amountPaise / 100) }
          : {}),
        ...(input.amountPaid !== undefined ||
        ((nextType === TransactionType.PAYMENT_RECEIVED ||
          nextType === TransactionType.PAYMENT_MADE) &&
          input.amount !== undefined)
          ? { amountPaid: formatDecimalString(normalized.amountPaidPaise / 100) }
          : {}),
        ...(input.categoryId !== undefined
          ? { categoryId: input.categoryId }
          : {}),
        ...(input.customerId !== undefined
          ? { customerId: input.customerId }
          : {}),
        ...(input.supplierId !== undefined
          ? { supplierId: input.supplierId }
          : {}),
        ...(input.itemName !== undefined ? { itemName: input.itemName } : {}),
        ...(input.quantity !== undefined
          ? {
              quantity:
                input.quantity !== null
                  ? formatDecimalString(input.quantity, 3)
                  : null,
            }
          : {}),
        ...(input.unit !== undefined ? { unit: input.unit } : {}),
        ...(input.rawText !== undefined ? { rawText: input.rawText } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });

    return serializeTransaction(updated);
  }

  /** Soft-deletes a transaction by setting deletedAt. */
  async remove(id: string): Promise<Transaction> {
    const existing = await this.prisma.transaction.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Transaction not found');
    }

    const deleted = await this.prisma.transaction.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    return serializeTransaction(deleted);
  }

  private async validateTransactionFields(
    fields: NormalizedTransactionFields
  ): Promise<void> {
    if (fields.amountPaise <= 0) {
      throw new BadRequestException('Amount must be greater than 0');
    }
    if (fields.amountPaidPaise < 0) {
      throw new BadRequestException('Amount paid cannot be negative');
    }
    if (fields.amountPaidPaise > fields.amountPaise) {
      throw new BadRequestException('Amount paid cannot exceed total amount');
    }

    const isPartialOrUnpaid = fields.amountPaidPaise < fields.amountPaise;

    switch (fields.type) {
      case TransactionType.EXPENSE:
        if (!fields.categoryId) {
          throw new BadRequestException(
            'Category is required for EXPENSE transactions'
          );
        }
        if (fields.customerId) {
          throw new BadRequestException(
            'Customer cannot be set on EXPENSE transactions'
          );
        }
        if (isPartialOrUnpaid && !fields.supplierId) {
          throw new BadRequestException(
            'Supplier is required when an EXPENSE is not fully paid'
          );
        }
        break;

      case TransactionType.SALE:
        if (fields.categoryId) {
          throw new BadRequestException(
            'Category cannot be set on SALE transactions'
          );
        }
        if (fields.supplierId) {
          throw new BadRequestException(
            'Supplier cannot be set on SALE transactions'
          );
        }
        if (isPartialOrUnpaid && !fields.customerId) {
          throw new BadRequestException(
            'Customer is required when a SALE is not fully paid'
          );
        }
        break;

      case TransactionType.PAYMENT_RECEIVED:
        if (!fields.customerId) {
          throw new BadRequestException(
            'Customer is required for PAYMENT_RECEIVED transactions'
          );
        }
        if (fields.categoryId || fields.supplierId) {
          throw new BadRequestException(
            'Category and supplier cannot be set on PAYMENT_RECEIVED transactions'
          );
        }
        if (fields.amountPaidPaise !== fields.amountPaise) {
          throw new BadRequestException(
            'amountPaid must equal amount for PAYMENT_RECEIVED transactions'
          );
        }
        break;

      case TransactionType.PAYMENT_MADE:
        if (!fields.supplierId) {
          throw new BadRequestException(
            'Supplier is required for PAYMENT_MADE transactions'
          );
        }
        if (fields.categoryId || fields.customerId) {
          throw new BadRequestException(
            'Category and customer cannot be set on PAYMENT_MADE transactions'
          );
        }
        if (fields.amountPaidPaise !== fields.amountPaise) {
          throw new BadRequestException(
            'amountPaid must equal amount for PAYMENT_MADE transactions'
          );
        }
        break;
    }

    await this.assertRelatedEntitiesExist(fields);
  }

  private async assertRelatedEntitiesExist(
    fields: NormalizedTransactionFields
  ): Promise<void> {
    if (fields.categoryId) {
      const category = await this.prisma.category.findUnique({
        where: { id: fields.categoryId },
      });
      if (!category) {
        throw new BadRequestException('Referenced category does not exist');
      }
    }
    if (fields.customerId) {
      const customer = await this.prisma.customer.findUnique({
        where: { id: fields.customerId },
      });
      if (!customer) {
        throw new BadRequestException('Referenced customer does not exist');
      }
    }
    if (fields.supplierId) {
      const supplier = await this.prisma.supplier.findUnique({
        where: { id: fields.supplierId },
      });
      if (!supplier) {
        throw new BadRequestException('Referenced supplier does not exist');
      }
    }
  }
}
