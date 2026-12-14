import { describe, it, expect } from 'vitest';
import { computeMissingRecurringTransactions } from './recurrenceEngine';
import { Transaction } from '../types/finance';

describe('recurrenceEngine', () => {
  it('generates pending monthly recurring transaction when month advances without duplicating', () => {
    const baseTx: Transaction = {
      id: 'tx_rent',
      description: 'Aluguel',
      amount: 150000,
      type: 'expense',
      category: 'Moradia',
      date: '2026-11-05',
      paymentMethod: 'pix',
      status: 'paid',
      isRecurring: true,
      recurrenceRule: 'monthly',
      recurrenceGroupId: 'grp_rent',
      createdAt: '2026-11-05T10:00:00.000Z',
      updatedAt: '2026-11-05T10:00:00.000Z',
    };

    const refDate = new Date(2026, 11, 14, 12, 0, 0); // 2026-12-14 local
    const generated = computeMissingRecurringTransactions([baseTx], refDate);

    expect(generated).toHaveLength(1);
    expect(generated[0].date).toBe('2026-12-05');
    expect(generated[0].status).toBe('pending');
    expect(generated[0].amount).toBe(150000);

    // Calling again with the generated transaction present produces zero duplicates
    const secondRun = computeMissingRecurringTransactions([baseTx, ...generated], refDate);
    expect(secondRun).toHaveLength(0);
  });
});
