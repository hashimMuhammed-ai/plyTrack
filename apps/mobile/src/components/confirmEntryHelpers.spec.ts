import { ParsedEntry, TransactionType } from '@plywood/shared-types';
import {
  computePaymentSummary,
  getInitialPartyState,
  validateAndBuildConfirmPayload,
} from './confirmEntryHelpers';

describe('confirmEntryHelpers', () => {
  it('auto-selects a single exact party match when no clarification is needed', () => {
    const state = getInitialPartyState(
      'Ravi K',
      [{ id: 'cust-1', name: 'Ravi K' }],
      false
    );
    expect(state).toEqual({
      mode: 'existing',
      id: 'cust-1',
      name: 'Ravi K',
    });
  });

  it('requires explicit user choice when clarification is needed for fuzzy or multiple matches', () => {
    const state = getInitialPartyState(
      'Ravi',
      [
        { id: 'cust-1', name: 'Ravi K' },
        { id: 'cust-2', name: 'Ravi Kumar' },
      ],
      true
    );
    expect(state).toEqual({
      mode: 'none',
      name: 'Ravi',
    });
  });

  it('defaults to new party mode when no matches exist for a named party', () => {
    const state = getInitialPartyState('Anil Traders', [], true);
    expect(state).toEqual({
      mode: 'new',
      name: 'Anil Traders',
    });
  });

  it('computes Paid and Pending amounts accurately', () => {
    expect(
      computePaymentSummary(TransactionType.SALE, '45000', '20000')
    ).toEqual({
      amount: 45000,
      amountPaid: 20000,
      pending: 25000,
    });

    // Payment types always have amountPaid === amount and pending === 0
    expect(
      computePaymentSummary(TransactionType.PAYMENT_RECEIVED, '20000', '0')
    ).toEqual({
      amount: 20000,
      amountPaid: 20000,
      pending: 0,
    });
  });

  it('rejects ambiguous customer selection until user taps a match or create-new', () => {
    const draft: ParsedEntry = {
      type: TransactionType.SALE,
      amount: 45000,
      amountPaid: 45000,
      customerName: 'Ravi',
      customerMatches: [
        { id: 'cust-1', name: 'Ravi K' },
        { id: 'cust-2', name: 'Ravi Kumar' },
      ],
      date: '2026-11-28',
      rawText: 'sold to Ravi 45000',
      needsClarification: true,
      clarificationQuestions: ['Which Ravi?'],
    };

    const unresolved = validateAndBuildConfirmPayload(draft, {
      type: TransactionType.SALE,
      amountText: '45000',
      amountPaidText: '45000',
      customer: { mode: 'none', name: 'Ravi' },
      supplier: { mode: 'none', name: '' },
      itemName: '',
      quantityText: '',
      unit: '',
      date: '2026-11-28',
      notes: '',
    });
    expect(unresolved.error).toBe(
      'Please select a matching customer or tap "Create new".'
    );

    const resolvedExisting = validateAndBuildConfirmPayload(draft, {
      type: TransactionType.SALE,
      amountText: '45000',
      amountPaidText: '45000',
      customer: { mode: 'existing', id: 'cust-2', name: 'Ravi Kumar' },
      supplier: { mode: 'none', name: '' },
      itemName: '',
      quantityText: '',
      unit: '',
      date: '2026-11-28',
      notes: '',
    });
    expect(resolvedExisting.payload).toEqual(
      expect.objectContaining({
        type: TransactionType.SALE,
        amount: 45000,
        amountPaid: 45000,
        customerId: 'cust-2',
        customerName: 'Ravi Kumar',
      })
    );

    const resolvedNew = validateAndBuildConfirmPayload(draft, {
      type: TransactionType.SALE,
      amountText: '45000',
      amountPaidText: '0',
      customer: { mode: 'new', name: 'Ravi New' },
      supplier: { mode: 'none', name: '' },
      itemName: 'Plywood',
      quantityText: '20',
      unit: 'sheets',
      date: '2026-11-28',
      notes: 'Credit sale',
    });
    expect(resolvedNew.payload).toEqual(
      expect.objectContaining({
        customerName: 'Ravi New',
        createNewCustomer: true,
        amountPaid: 0,
        itemName: 'Plywood',
        quantity: 20,
        unit: 'sheets',
        notes: 'Credit sale',
      })
    );
  });

  it('requires supplier when an EXPENSE is not fully paid', () => {
    const draft: ParsedEntry = {
      type: TransactionType.EXPENSE,
      amount: 60000,
      amountPaid: 10000,
      categoryId: 'cat-veneer',
      date: '2026-11-28',
      rawText: 'bought veneer 60000 paid 10000',
      needsClarification: false,
      clarificationQuestions: [],
    };

    const result = validateAndBuildConfirmPayload(draft, {
      type: TransactionType.EXPENSE,
      amountText: '60000',
      amountPaidText: '10000',
      categoryId: 'cat-veneer',
      customer: { mode: 'none', name: '' },
      supplier: { mode: 'none', name: '' },
      itemName: '',
      quantityText: '',
      unit: '',
      date: '2026-11-28',
      notes: '',
    });
    expect(result.error).toBe('Supplier is required for this transaction.');
  });
});
