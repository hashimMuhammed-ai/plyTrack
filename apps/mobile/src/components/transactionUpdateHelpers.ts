import { TransactionType } from '@plywood/shared-types';
import { UpdateTransactionPayload } from '../services/transactionsApi';
import { parsePositiveNumber } from './confirmEntryHelpers';

export interface EditTransactionFormState {
  type: TransactionType;
  amountText: string;
  amountPaidText: string;
  categoryId: string | null;
  customerId: string | null;
  supplierId: string | null;
  itemName: string;
  quantityText: string;
  unit: string;
  date: string;
  notes: string;
}

export function validateAndBuildUpdatePayload(
  form: EditTransactionFormState
): { payload?: UpdateTransactionPayload; error?: string } {
  const isPaymentType =
    form.type === TransactionType.PAYMENT_RECEIVED ||
    form.type === TransactionType.PAYMENT_MADE;

  const amount = parsePositiveNumber(form.amountText);
  if (amount === null || amount <= 0) {
    return { error: 'Enter a valid amount greater than 0.' };
  }

  const amountPaid = isPaymentType
    ? amount
    : parsePositiveNumber(form.amountPaidText);
  if (amountPaid === null || amountPaid < 0) {
    return { error: 'Enter a valid paid amount (0 or more).' };
  }
  if (amountPaid > amount) {
    return { error: 'Paid amount cannot exceed total amount.' };
  }

  const trimmedDate = form.date.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
    return { error: 'Date must be in YYYY-MM-DD format.' };
  }

  let quantity: number | null = null;
  if (form.quantityText.trim()) {
    const q = parsePositiveNumber(form.quantityText);
    if (q === null || q <= 0) {
      return { error: 'Quantity must be a positive number.' };
    }
    quantity = q;
  }

  const isPartial = amountPaid < amount;

  if (form.type === TransactionType.EXPENSE) {
    if (!form.categoryId) {
      return { error: 'Select an expense category.' };
    }
    if (isPartial && !form.supplierId) {
      return { error: 'Supplier is required when an expense is not fully paid.' };
    }
  }

  if (form.type === TransactionType.SALE && isPartial && !form.customerId) {
    return { error: 'Customer is required when a sale is not fully paid.' };
  }

  if (form.type === TransactionType.PAYMENT_RECEIVED && !form.customerId) {
    return { error: 'Customer is required for a payment received.' };
  }

  if (form.type === TransactionType.PAYMENT_MADE && !form.supplierId) {
    return { error: 'Supplier is required for a payment made.' };
  }

  return {
    payload: {
      type: form.type,
      date: trimmedDate,
      amount,
      amountPaid,
      categoryId: form.type === TransactionType.EXPENSE ? form.categoryId : null,
      customerId:
        form.type === TransactionType.SALE ||
        form.type === TransactionType.PAYMENT_RECEIVED
          ? form.customerId
          : null,
      supplierId:
        form.type === TransactionType.EXPENSE ||
        form.type === TransactionType.PAYMENT_MADE
          ? form.supplierId
          : null,
      itemName: !isPaymentType && form.itemName.trim() ? form.itemName.trim() : null,
      quantity: !isPaymentType ? quantity : null,
      unit: !isPaymentType && form.unit.trim() ? form.unit.trim() : null,
      notes: form.notes.trim() ? form.notes.trim() : null,
    },
  };
}
