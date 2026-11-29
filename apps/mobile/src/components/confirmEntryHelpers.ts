import {
  ConfirmEntryRequest,
  ParsedEntry,
  PartyMatch,
  TransactionType,
} from '@plywood/shared-types';

export type PartySelectionMode = 'none' | 'existing' | 'new';

export interface PartyState {
  mode: PartySelectionMode;
  id?: string;
  name: string;
}

export interface ConfirmDraftFormState {
  type: TransactionType;
  amountText: string;
  amountPaidText: string;
  categoryId?: string;
  customer: PartyState;
  supplier: PartyState;
  itemName: string;
  quantityText: string;
  unit: string;
  date: string;
  notes: string;
}

export function getInitialPartyState(
  rawName: string | undefined,
  matches: PartyMatch[] | undefined,
  needsClarification: boolean
): PartyState {
  const trimmedName = rawName?.trim() ?? '';
  if (matches && matches.length === 1 && !needsClarification) {
    return {
      mode: 'existing',
      id: matches[0].id,
      name: matches[0].name,
    };
  }
  if (trimmedName && (!matches || matches.length === 0)) {
    return {
      mode: 'new',
      name: trimmedName,
    };
  }
  return {
    mode: 'none',
    name: trimmedName,
  };
}

export function parsePositiveNumber(text: string): number | null {
  const cleaned = text.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function computePaymentSummary(
  type: TransactionType,
  amountText: string,
  amountPaidText: string
): { amount: number; amountPaid: number; pending: number } {
  const isPaymentType =
    type === TransactionType.PAYMENT_RECEIVED ||
    type === TransactionType.PAYMENT_MADE;
  const amount = parsePositiveNumber(amountText) ?? 0;
  const amountPaid = isPaymentType
    ? amount
    : parsePositiveNumber(amountPaidText) ?? 0;
  const pending = Math.max(0, amount - amountPaid);
  return { amount, amountPaid, pending };
}

export function validateAndBuildConfirmPayload(
  draft: ParsedEntry,
  form: ConfirmDraftFormState
): { payload?: ConfirmEntryRequest; error?: string } {
  const isPaymentType =
    form.type === TransactionType.PAYMENT_RECEIVED ||
    form.type === TransactionType.PAYMENT_MADE;
  const usesCustomer =
    form.type === TransactionType.SALE ||
    form.type === TransactionType.PAYMENT_RECEIVED;
  const usesSupplier =
    form.type === TransactionType.EXPENSE ||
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

  let quantity: number | undefined;
  if (form.quantityText.trim()) {
    const q = parsePositiveNumber(form.quantityText);
    if (q === null || q <= 0) {
      return { error: 'Quantity must be a positive number.' };
    }
    quantity = q;
  }

  if (form.type === TransactionType.EXPENSE && !form.categoryId) {
    return { error: 'Select an expense category.' };
  }

  const isPartial = amountPaid < amount;

  if (usesCustomer) {
    const hasMatches = (draft.customerMatches?.length ?? 0) > 0;
    if (hasMatches && form.customer.mode === 'none') {
      return { error: 'Please select a matching customer or tap "Create new".' };
    }
    if (
      (form.type === TransactionType.PAYMENT_RECEIVED || isPartial) &&
      form.customer.mode === 'none'
    ) {
      return { error: 'Customer is required for this transaction.' };
    }
    if (form.customer.mode === 'new' && !form.customer.name.trim()) {
      return { error: 'Enter a customer name or clear the selection.' };
    }
  }

  if (usesSupplier) {
    const hasMatches = (draft.supplierMatches?.length ?? 0) > 0;
    if (hasMatches && form.supplier.mode === 'none' && isPartial) {
      return { error: 'Please select a matching supplier or tap "Create new".' };
    }
    if (
      (form.type === TransactionType.PAYMENT_MADE || isPartial) &&
      form.supplier.mode === 'none'
    ) {
      return { error: 'Supplier is required for this transaction.' };
    }
    if (form.supplier.mode === 'new' && !form.supplier.name.trim()) {
      return { error: 'Enter a supplier name or clear the selection.' };
    }
  }

  const payload: ConfirmEntryRequest = {
    type: form.type,
    amount,
    amountPaid,
    date: trimmedDate,
    rawText: draft.rawText,
    needsClarification: false,
    clarificationQuestions: [],
    ...(form.type === TransactionType.EXPENSE && form.categoryId
      ? { categoryId: form.categoryId }
      : {}),
    ...(!isPaymentType && form.itemName.trim()
      ? { itemName: form.itemName.trim() }
      : {}),
    ...(!isPaymentType && quantity !== undefined ? { quantity } : {}),
    ...(!isPaymentType && form.unit.trim() ? { unit: form.unit.trim() } : {}),
    ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
  };

  if (usesCustomer) {
    if (form.customer.mode === 'existing' && form.customer.id) {
      payload.customerId = form.customer.id;
      payload.customerName = form.customer.name;
    } else if (form.customer.mode === 'new' && form.customer.name.trim()) {
      payload.customerName = form.customer.name.trim();
      payload.createNewCustomer = true;
    }
  }

  if (usesSupplier) {
    if (form.supplier.mode === 'existing' && form.supplier.id) {
      payload.supplierId = form.supplier.id;
      payload.supplierName = form.supplier.name;
    } else if (form.supplier.mode === 'new' && form.supplier.name.trim()) {
      payload.supplierName = form.supplier.name.trim();
      payload.createNewSupplier = true;
    }
  }

  return { payload };
}
