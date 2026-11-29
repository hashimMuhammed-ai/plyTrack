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
  CustomerLedgerResponse,
  CustomerWithBalance,
} from '@plywood/shared-types';
import { CreatePartySchema, UpdatePartySchema } from '../common/party.util';
import { SearchQuerySchema, validateId } from '../common/validation.util';
import { CustomersService } from './customers.service';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  async findAll(
    @Query('q') q?: string,
    @Query('search') search?: string
  ): Promise<CustomerWithBalance[]> {
    const parsed = SearchQuerySchema.safeParse({ q, search });
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid search query'
      );
    }
    return this.customersService.findAll(parsed.data.q ?? parsed.data.search);
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<CustomerLedgerResponse> {
    return this.customersService.findOne(validateId(id, 'customer ID'));
  }

  @Post()
  async create(@Body() body: unknown): Promise<CustomerWithBalance> {
    const parsed = CreatePartySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid customer payload'
      );
    }
    return this.customersService.create(parsed.data);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: unknown
  ): Promise<CustomerWithBalance> {
    const validId = validateId(id, 'customer ID');
    const parsed = UpdatePartySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid customer update payload'
      );
    }
    return this.customersService.update(validId, parsed.data);
  }
}
