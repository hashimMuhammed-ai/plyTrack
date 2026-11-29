import { TransactionType } from '@plywood/shared-types';
import { theme } from '../theme';

export const TRANSACTION_TYPE_META: Record<
  TransactionType,
  { label: string; color: string; bg: string }
> = {
  [TransactionType.SALE]: {
    label: 'Sale',
    color: theme.colors.success,
    bg: theme.colors.successBg,
  },
  [TransactionType.EXPENSE]: {
    label: 'Expense',
    color: theme.colors.danger,
    bg: theme.colors.dangerBg,
  },
  [TransactionType.PAYMENT_RECEIVED]: {
    label: 'Received',
    color: theme.colors.info,
    bg: theme.colors.infoBg,
  },
  [TransactionType.PAYMENT_MADE]: {
    label: 'Paid',
    color: theme.colors.warning,
    bg: theme.colors.warningBg,
  },
};

export function formatShortDate(isoDate: string): string {
  const datePart = isoDate.split('T')[0] ?? isoDate;
  const parts = datePart.split('-');
  if (parts.length !== 3) return datePart;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
