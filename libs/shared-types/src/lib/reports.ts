import { z } from 'zod';
import { TransactionSchema } from './entities';

export const DailyReportResponseSchema = z.object({
  date: z.string(),
  totalSales: z.number(),
  totalExpenses: z.number(),
  profit: z.number(),
  pendingToReceive: z.number(),
  pendingToPay: z.number(),
  transactions: z.array(TransactionSchema),
});
export type DailyReportResponse = z.infer<typeof DailyReportResponseSchema>;

export const MonthlyReportDaySchema = z.object({
  date: z.string(),
  totalSales: z.number(),
  totalExpenses: z.number(),
  profit: z.number(),
});
export type MonthlyReportDay = z.infer<typeof MonthlyReportDaySchema>;

export const MonthlyReportResponseSchema = z.object({
  month: z.string(),
  totalSales: z.number(),
  totalExpenses: z.number(),
  profit: z.number(),
  pendingToReceive: z.number(),
  pendingToPay: z.number(),
  dailyBreakdown: z.array(MonthlyReportDaySchema),
});
export type MonthlyReportResponse = z.infer<typeof MonthlyReportResponseSchema>;

export const CategoryWiseExpenseItemSchema = z.object({
  categoryId: z.string(),
  categoryName: z.string(),
  total: z.number(),
  percentage: z.number(),
});
export type CategoryWiseExpenseItem = z.infer<
  typeof CategoryWiseExpenseItemSchema
>;

export const CategoryWiseReportResponseSchema = z.object({
  from: z.string(),
  to: z.string(),
  totalExpenses: z.number(),
  categories: z.array(CategoryWiseExpenseItemSchema),
});
export type CategoryWiseReportResponse = z.infer<
  typeof CategoryWiseReportResponseSchema
>;
