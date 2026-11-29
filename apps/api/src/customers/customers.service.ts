import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CustomerLedgerResponse,
  CustomerWithBalance,
} from '@plywood/shared-types';
import {
  computeCustomerBalance,
  CreatePartyInput,
  filterAndRankByName,
  serializePartyWithBalance,
  serializeTransaction,
  UpdatePartyInput,
} from '../common/party.util';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Lists customers with their computed balances, optionally filtered by fuzzy name search. */
  async findAll(query?: string): Promise<CustomerWithBalance[]> {
    const customers = await this.prisma.customer.findMany({
      orderBy: { name: 'asc' },
      include: {
        transactions: {
          where: { deletedAt: null },
          select: {
            type: true,
            amount: true,
            amountPaid: true,
            deletedAt: true,
          },
        },
      },
    });

    const filtered = query ? filterAndRankByName(customers, query) : customers;
    return filtered.map((c) =>
      serializePartyWithBalance(c, computeCustomerBalance(c.transactions))
    );
  }

  /** Finds customers matching a name (case-insensitive, fuzzy). */
  async findByName(name: string): Promise<CustomerWithBalance[]> {
    return this.findAll(name);
  }

  /** Returns a single customer with computed balance and non-deleted transaction ledger. */
  async findOne(id: string): Promise<CustomerLedgerResponse> {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        transactions: {
          where: { deletedAt: null },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        },
      },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const balance = computeCustomerBalance(customer.transactions);
    return {
      customer: serializePartyWithBalance(customer, balance),
      transactions: customer.transactions.map(serializeTransaction),
    };
  }

  /** Creates a new customer, rejecting case-insensitive duplicate names. */
  async create(input: CreatePartyInput): Promise<CustomerWithBalance> {
    const trimmed = input.name.trim();
    const existing = await this.prisma.customer.findFirst({
      where: { name: { equals: trimmed, mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException(`Customer "${existing.name}" already exists`);
    }

    const created = await this.prisma.customer.create({
      data: {
        name: trimmed,
        phone: input.phone ?? null,
      },
    });

    return serializePartyWithBalance(created, 0);
  }

  /** Updates a customer's name and/or phone, rejecting case-insensitive duplicate names. */
  async update(
    id: string,
    input: UpdatePartyInput
  ): Promise<CustomerWithBalance> {
    const existing = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        transactions: {
          where: { deletedAt: null },
          select: {
            type: true,
            amount: true,
            amountPaid: true,
            deletedAt: true,
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Customer not found');
    }

    const nextName = input.name?.trim();
    if (nextName !== undefined) {
      const duplicate = await this.prisma.customer.findFirst({
        where: {
          id: { not: id },
          name: { equals: nextName, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          `Customer "${duplicate.name}" already exists`
        );
      }
    }

    const updated = await this.prisma.customer.update({
      where: { id },
      data: {
        ...(nextName !== undefined ? { name: nextName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      },
    });

    return serializePartyWithBalance(
      updated,
      computeCustomerBalance(existing.transactions)
    );
  }
}
