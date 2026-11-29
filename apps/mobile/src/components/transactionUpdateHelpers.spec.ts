import { TransactionType } from '@plywood/shared-types';
import { validateAndBuildUpdatePayload } from './transactionUpdateHelpers';

describe('transactionUpdateHelpers', () => {
  it('validates and builds update payload for a partial sale', () => {
    const result = validateAndBuildUpdatePayload({
      type: TransactionType.SALE,
      amountText: '45000',
      amountPaidText: '20000',
      categoryId: 'cat-ignored',
      customerId: 'cust-1',
      supplierId: 'sup-ignored',
      itemName: 'Plywood',
      quantityText: '20',
      unit: 'sheets',
      date: '2026-11-28',
      notes: 'Updated note',
    });

    expect(result.error).toBeUndefined();
    expect(result.payload).toEqual({
      type: TransactionType.SALE,
      date: '2026-11-28',
      amount: 45000,
      amountPaid: 20000,
      categoryId: null,
      customerId: 'cust-1',
      supplierId: null,
      itemName: 'Plywood',
      quantity: 20,
      unit: 'sheets',
      notes: 'Updated note',
    });
  });

  it('rejects partial sale without customer', () => {
    const result = validateAndBuildUpdatePayload({
      type: TransactionType.SALE,
      amountText: '45000',
      amountPaidText: '20000',
      categoryId: null,
      customerId: null,
      supplierId: null,
      itemName: '',
      quantityText: '',
      unit: '',
      date: '2026-11-28',
      notes: '',
    });

    expect(result.error).toBe(
      'Customer is required when a sale is not fully paid.'
    );
  });

  it('syncs amountPaid to amount for payment types and clears item fields', () => {
    const result = validateAndBuildUpdatePayload({
      type: TransactionType.PAYMENT_MADE,
      amountText: '15000',
      amountPaidText: '0',
      categoryId: 'cat-1',
      customerId: 'cust-1',
      supplierId: 'sup-1',
      itemName: 'Wood',
      quantityText: '5',
      unit: 'cft',
      date: '2026-11-28',
      notes: '',
    });

    expect(result.payload).toEqual({
      type: TransactionType.PAYMENT_MADE,
      date: '2026-11-28',
      amount: 15000,
      amountPaid: 15000,
      categoryId: null,
      customerId: null,
      supplierId: 'sup-1',
      itemName: null,
      quantity: null,
      unit: null,
      notes: null,
    });
  });
});
