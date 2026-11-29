import { Injectable } from '@nestjs/common';
import {
  Category,
  Customer,
  DailyReportResponse,
  ParsedEntry,
  sharedTypes,
  Supplier,
  Transaction,
  TransactionType,
} from '@plywood/shared-types';

export type ApiSharedTypesSmoke = {
  type: TransactionType;
  parsed: ParsedEntry;
  tx: Transaction;
  customer: Customer;
  supplier: Supplier;
  category: Category;
  report: DailyReportResponse;
};

@Injectable()
export class AppService {
  getData(): { message: string } {
    return { message: `Hello API (${sharedTypes()})` };
  }
}
