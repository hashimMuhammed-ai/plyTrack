import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Transaction } from '@plywood/shared-types';
import { validateId } from '../common/validation.util';
import {
  CreateTransactionSchema,
  ListTransactionsQuerySchema,
  PaginatedTransactions,
  TransactionsService,
  UpdateTransactionSchema,
} from './transactions.service';

@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Get()
  async findAll(
    @Query() rawQuery: Record<string, unknown>
  ): Promise<PaginatedTransactions> {
    const normalizedQuery = {
      ...rawQuery,
      categoryId: rawQuery['categoryId'] ?? rawQuery['category'],
      customerId: rawQuery['customerId'] ?? rawQuery['customer'],
      supplierId: rawQuery['supplierId'] ?? rawQuery['supplier'],
    };
    const parsed = ListTransactionsQuerySchema.safeParse(normalizedQuery);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid transaction filter query'
      );
    }
    return this.transactionsService.findAll(parsed.data);
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<Transaction> {
    return this.transactionsService.findOne(validateId(id, 'transaction ID'));
  }

  @Post()
  async create(@Body() body: unknown): Promise<Transaction> {
    const parsed = CreateTransactionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid transaction payload'
      );
    }
    return this.transactionsService.create(parsed.data);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: unknown
  ): Promise<Transaction> {
    const validId = validateId(id, 'transaction ID');
    const parsed = UpdateTransactionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid transaction update payload'
      );
    }
    return this.transactionsService.update(validId, parsed.data);
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<Transaction> {
    return this.transactionsService.remove(validateId(id, 'transaction ID'));
  }
}
