import { z } from 'zod';
import { PartyMatchSchema } from './entities';
import { TransactionTypeSchema } from './enums';

export const ParsedEntrySchema = z.object({
  type: TransactionTypeSchema,
  amount: z.number().finite().nonnegative(),
  amountPaid: z.number().finite().nonnegative(),
  categoryId: z.string().optional(),
  itemName: z.string().max(200).optional(),
  quantity: z.number().finite().positive().optional(),
  unit: z.string().max(50).optional(),
  customerName: z.string().max(120).optional(),
  supplierName: z.string().max(120).optional(),
  customerMatches: z.array(PartyMatchSchema).optional(),
  supplierMatches: z.array(PartyMatchSchema).optional(),
  date: z.string().min(1).max(64),
  rawText: z.string().max(1000),
  needsClarification: z.boolean(),
  clarificationQuestions: z.array(z.string()),
});
export type ParsedEntry = z.infer<typeof ParsedEntrySchema>;

export const ParseEntryRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Entry text is required')
    .max(500, 'Entry text must be 500 characters or fewer'),
});
export type ParseEntryRequest = z.infer<typeof ParseEntryRequestSchema>;

export const ConfirmEntryRequestSchema = ParsedEntrySchema.extend({
  customerId: z.string().optional(),
  supplierId: z.string().optional(),
  createNewCustomer: z.boolean().optional(),
  createNewSupplier: z.boolean().optional(),
  notes: z.string().max(500).optional(),
});
export type ConfirmEntryRequest = z.infer<typeof ConfirmEntryRequestSchema>;
