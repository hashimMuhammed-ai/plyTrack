import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  SupplierLedgerResponse,
  SupplierWithBalance,
} from '@plywood/shared-types';
import {
  computeSupplierBalance,
  CreatePartyInput,
  filterAndRankByName,
  serializePartyWithBalance,
  serializeTransaction,
  UpdatePartyInput,
} from '../common/party.util';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Lists suppliers with their computed balances, optionally filtered by fuzzy name search. */
  async findAll(query?: string): Promise<SupplierWithBalance[]> {
    const suppliers = await this.prisma.supplier.findMany({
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

    const filtered = query ? filterAndRankByName(suppliers, query) : suppliers;
    return filtered.map((s) =>
      serializePartyWithBalance(s, computeSupplierBalance(s.transactions))
    );
  }

  /** Finds suppliers matching a name (case-insensitive, fuzzy). */
  async findByName(name: string): Promise<SupplierWithBalance[]> {
    return this.findAll(name);
  }

  /** Returns a single supplier with computed balance and non-deleted transaction ledger. */
  async findOne(id: string): Promise<SupplierLedgerResponse> {
    const supplier = await this.prisma.supplier.findUnique({
      where: { id },
      include: {
        transactions: {
          where: { deletedAt: null },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        },
      },
    });

    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    const balance = computeSupplierBalance(supplier.transactions);
    return {
      supplier: serializePartyWithBalance(supplier, balance),
      transactions: supplier.transactions.map(serializeTransaction),
    };
  }

  /** Creates a new supplier, rejecting case-insensitive duplicate names. */
  async create(input: CreatePartyInput): Promise<SupplierWithBalance> {
    const trimmed = input.name.trim();
    const existing = await this.prisma.supplier.findFirst({
      where: { name: { equals: trimmed, mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException(`Supplier "${existing.name}" already exists`);
    }

    const created = await this.prisma.supplier.create({
      data: {
        name: trimmed,
        phone: input.phone ?? null,
      },
    });

    return serializePartyWithBalance(created, 0);
  }

  /** Updates a supplier's name and/or phone, rejecting case-insensitive duplicate names. */
  async update(
    id: string,
    input: UpdatePartyInput
  ): Promise<SupplierWithBalance> {
    const existing = await this.prisma.supplier.findUnique({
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
      throw new NotFoundException('Supplier not found');
    }

    const nextName = input.name?.trim();
    if (nextName !== undefined) {
      const duplicate = await this.prisma.supplier.findFirst({
        where: {
          id: { not: id },
          name: { equals: nextName, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          `Supplier "${duplicate.name}" already exists`
        );
      }
    }

    const updated = await this.prisma.supplier.update({
      where: { id },
      data: {
        ...(nextName !== undefined ? { name: nextName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      },
    });

    return serializePartyWithBalance(
      updated,
      computeSupplierBalance(existing.transactions)
    );
  }
}
