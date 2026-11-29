import { Module } from '@nestjs/common';
import { CategoriesModule } from '../categories/categories.module';
import { CustomersModule } from '../customers/customers.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { EntriesController } from './entries.controller';
import { EntriesService } from './entries.service';
import { LlmService } from './llm.service';
import { ParseRateLimitGuard } from './parse-rate-limit.guard';
import { PartyMatcherService } from './party-matcher.service';

@Module({
  imports: [
    CategoriesModule,
    CustomersModule,
    SuppliersModule,
    TransactionsModule,
  ],
  controllers: [EntriesController],
  providers: [LlmService, PartyMatcherService, EntriesService, ParseRateLimitGuard],
  exports: [LlmService, PartyMatcherService, EntriesService],
})
export class EntriesModule {}
