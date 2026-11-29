import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ConfirmEntryRequest,
  ParsedEntry,
  Transaction,
} from '@plywood/shared-types';
import { CategoriesService } from '../categories/categories.service';
import { CustomersService } from '../customers/customers.service';
import { SuppliersService } from '../suppliers/suppliers.service';
import { TransactionsService } from '../transactions/transactions.service';
import { LlmService } from './llm.service';
import { PartyMatcherService } from './party-matcher.service';

@Injectable()
export class EntriesService {
  constructor(
    private readonly categoriesService: CategoriesService,
    private readonly customersService: CustomersService,
    private readonly suppliersService: SuppliersService,
    private readonly transactionsService: TransactionsService,
    private readonly llmService: LlmService,
    private readonly partyMatcherService: PartyMatcherService
  ) {}

  /**
   * Parses a natural-language sentence into a validated ParsedEntry draft
   * with party match suggestions. Does not persist anything to the database.
   */
  async parse(text: string): Promise<ParsedEntry> {
    const activeCategories = await this.categoriesService.findAll(false);
    const categoryOptions = activeCategories.map((c) => ({
      id: c.id,
      name: c.name,
    }));

    const llmDraft = await this.llmService.parseEntry(text, categoryOptions);
    return this.partyMatcherService.matchDraftParties(llmDraft);
  }

  /**
   * Confirms a (possibly edited) draft, creates a new customer/supplier if requested,
   * and saves the resulting transaction.
   */
  async confirm(input: ConfirmEntryRequest): Promise<Transaction> {
    if (input.amount <= 0) {
      throw new BadRequestException('Amount must be greater than 0');
    }
    if (input.amountPaid > input.amount) {
      throw new BadRequestException('Amount paid cannot exceed total amount');
    }

    const customerId = await this.resolvePartyId({
      partyKind: 'customer',
      partyId: input.customerId,
      partyName: input.customerName,
      createNew: input.createNewCustomer,
      createParty: (name) => this.customersService.create({ name, phone: null }),
    });

    const supplierId = await this.resolvePartyId({
      partyKind: 'supplier',
      partyId: input.supplierId,
      partyName: input.supplierName,
      createNew: input.createNewSupplier,
      createParty: (name) => this.suppliersService.create({ name, phone: null }),
    });

    return this.transactionsService.create({
      type: input.type,
      date: input.date,
      amount: input.amount,
      amountPaid: input.amountPaid,
      categoryId: input.categoryId,
      customerId,
      supplierId,
      itemName: input.itemName,
      quantity: input.quantity,
      unit: input.unit,
      rawText: input.rawText,
      notes: input.notes,
    });
  }

  private async resolvePartyId(options: {
    partyKind: 'customer' | 'supplier';
    partyId?: string;
    partyName?: string;
    createNew?: boolean;
    createParty: (name: string) => Promise<{ id: string }>;
  }): Promise<string | undefined> {
    const trimmedId = options.partyId?.trim();
    if (trimmedId && options.createNew) {
      const flag =
        options.partyKind === 'customer'
          ? 'createNewCustomer'
          : 'createNewSupplier';
      throw new BadRequestException(
        `Cannot specify both ${options.partyKind}Id and ${flag}`
      );
    }
    if (trimmedId) {
      return trimmedId;
    }
    if (options.createNew) {
      const label =
        options.partyKind === 'customer' ? 'Customer' : 'Supplier';
      const trimmedName = options.partyName?.trim();
      if (!trimmedName) {
        throw new BadRequestException(
          `${label} name is required to create a new ${options.partyKind}`
        );
      }
      const created = await options.createParty(trimmedName);
      return created.id;
    }
    return undefined;
  }
}
