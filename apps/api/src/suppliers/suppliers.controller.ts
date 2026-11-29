import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  SupplierLedgerResponse,
  SupplierWithBalance,
} from '@plywood/shared-types';
import { CreatePartySchema, UpdatePartySchema } from '../common/party.util';
import { SearchQuerySchema, validateId } from '../common/validation.util';
import { SuppliersService } from './suppliers.service';

@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  async findAll(
    @Query('q') q?: string,
    @Query('search') search?: string
  ): Promise<SupplierWithBalance[]> {
    const parsed = SearchQuerySchema.safeParse({ q, search });
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid search query'
      );
    }
    return this.suppliersService.findAll(parsed.data.q ?? parsed.data.search);
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<SupplierLedgerResponse> {
    return this.suppliersService.findOne(validateId(id, 'supplier ID'));
  }

  @Post()
  async create(@Body() body: unknown): Promise<SupplierWithBalance> {
    const parsed = CreatePartySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid supplier payload'
      );
    }
    return this.suppliersService.create(parsed.data);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: unknown
  ): Promise<SupplierWithBalance> {
    const validId = validateId(id, 'supplier ID');
    const parsed = UpdatePartySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid supplier update payload'
      );
    }
    return this.suppliersService.update(validId, parsed.data);
  }
}
