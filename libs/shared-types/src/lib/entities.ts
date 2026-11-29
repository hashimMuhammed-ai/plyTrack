import { z } from 'zod';
import { TransactionTypeSchema } from './enums';

export const PartyMatchSchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type PartyMatch = z.infer<typeof PartyMatchSchema>;

export const CategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  isActive: z.boolean(),
});
export type Category = z.infer<typeof CategorySchema>;

export const CustomerSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type Customer = z.infer<typeof CustomerSchema>;

export const CustomerWithBalanceSchema = CustomerSchema.extend({
  balance: z.number(),
});
export type CustomerWithBalance = z.infer<typeof CustomerWithBalanceSchema>;

export const SupplierSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type Supplier = z.infer<typeof SupplierSchema>;

export const SupplierWithBalanceSchema = SupplierSchema.extend({
  balance: z.number(),
});
export type SupplierWithBalance = z.infer<typeof SupplierWithBalanceSchema>;

export const TransactionSchema = z.object({
  id: z.string(),
  type: TransactionTypeSchema,
  date: z.string(),
  amount: z.number().nonnegative(),
  amountPaid: z.number().nonnegative(),
  categoryId: z.string().nullable().optional(),
  customerId: z.string().nullable().optional(),
  supplierId: z.string().nullable().optional(),
  itemName: z.string().nullable().optional(),
  quantity: z.number().positive().nullable().optional(),
  unit: z.string().nullable().optional(),
  rawText: z.string(),
  notes: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable().optional(),
});
export type Transaction = z.infer<typeof TransactionSchema>;

export const CustomerLedgerResponseSchema = z.object({
  customer: CustomerWithBalanceSchema,
  transactions: z.array(TransactionSchema),
});
export type CustomerLedgerResponse = z.infer<typeof CustomerLedgerResponseSchema>;

export const SupplierLedgerResponseSchema = z.object({
  supplier: SupplierWithBalanceSchema,
  transactions: z.array(TransactionSchema),
});
export type SupplierLedgerResponse = z.infer<typeof SupplierLedgerResponseSchema>;
