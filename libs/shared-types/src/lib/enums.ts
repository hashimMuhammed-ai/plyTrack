import { z } from 'zod';

export enum TransactionType {
  EXPENSE = 'EXPENSE',
  SALE = 'SALE',
  PAYMENT_RECEIVED = 'PAYMENT_RECEIVED',
  PAYMENT_MADE = 'PAYMENT_MADE',
}

export const TransactionTypeSchema = z.nativeEnum(TransactionType);

export const DEFAULT_CATEGORIES = [
  'Wood',
  'Veneer',
  'Labour',
  'Transport',
  'Glue & Chemicals',
  'Electricity',
  'Rent',
  'Fuel',
  'Maintenance',
  'Salary',
  'Other',
] as const;
