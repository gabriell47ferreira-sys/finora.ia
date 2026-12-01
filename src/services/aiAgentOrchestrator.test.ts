import { describe, it, expect, vi } from 'vitest';
import {
  executeApprovedPendingAction,
  executeReadOnlyTool,
  preparePendingAction,
  AgentContextInput,
} from './aiAgentOrchestrator';
import { toCentsSafe } from './aiTools';

const mockContext: AgentContextInput = {
  profile: {
    id: 'user_profile',
    name: 'Gabriel',
    initialBalance: 100000,
    currency: 'BRL',
    aiExternalConsent: true,
    hasCompletedOnboarding: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  summary: {
    initialBalance: 100000,
    currentBalance: 485000,
    projectedBalance: 450000,
    monthIncomePaid: 500000,
    monthIncomePending: 0,
    monthIncomeTotal: 500000,
    monthExpensePaid: 115000,
    monthExpensePending: 35000,
    monthExpenseTotal: 150000,
    monthNetResult: 385000,
    previousMonthExpensePaid: 100000,
    previousMonthIncomePaid: 500000,
    expenseGrowthRate: 15,
    incomeGrowthRate: 0,
    categoryExpenses: [
      {
        category: 'Alimentação',
        amount: 65000,
        percentage: 56,
        color: '#B7FF35',
        budgetLimit: 80000,
        isOverBudget: false,
      },
    ],
    pendingBillsCount: 1,
    pendingBillsTotal: 35000,
  },
  goals: [
    {
      id: 'goal_1',
      title: 'Reserva de Emergência',
      targetAmount: 500000,
      currentAmount: 150000,
      deadline: '2026-12-31',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  transactions: [
    {
      id: 'tx_1',
      description: 'Internet Fibra',
      amount: 35000,
      type: 'expense',
      category: 'Moradia',
      date: '2026-12-10',
      paymentMethod: 'pix',
      status: 'pending',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  budgets: [],
};

describe('aiAgentOrchestrator & aiTools', () => {
  it('converts BRL to integer cents safely without float drift', () => {
    expect(toCentsSafe(19.99)).toBe(1999);
    expect(toCentsSafe(45.5)).toBe(4550);
    expect(toCentsSafe(0.1 + 0.2)).toBe(30);
  });

  it('prepares a create_transaction pending action without persisting directly', () => {
    const res = preparePendingAction(
      'create_transaction',
      {
        description: 'Almoço executivo',
        amountBrl: 45,
        type: 'expense',
        category: 'Alimentação',
        date: '2026-12-01',
        paymentMethod: 'pix',
      },
      mockContext
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.action.status).toBe('pending');
      expect(res.action.toolName).toBe('create_transaction');
      expect(res.action.payload.amount).toBe(4500);
      expect(res.action.payload.type).toBe('expense');
    }
  });

  it('rejects invalid negative amounts via Zod validation', () => {
    const res = preparePendingAction(
      'create_transaction',
      {
        description: 'Erro',
        amountBrl: -50,
        type: 'expense',
        category: 'Outros',
      },
      mockContext
    );

    expect(res.ok).toBe(false);
  });

  it('prepares delete_transaction only for existing IDs', () => {
    const missing = preparePendingAction('delete_transaction', { transactionId: 'nope' }, mockContext);
    expect(missing.ok).toBe(false);

    const valid = preparePendingAction('delete_transaction', { transactionId: 'tx_1' }, mockContext);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.action.status).toBe('pending');
      expect(valid.action.payload.transactionId).toBe('tx_1');
    }
  });

  it('executes read-only tools accurately against local state', () => {
    const summaryRes = executeReadOnlyTool('get_financial_summary', {}, mockContext);
    expect(summaryRes.currentBalance).toContain('4.850,00');

    const billsRes = executeReadOnlyTool('get_upcoming_bills', {}, mockContext);
    expect(billsRes.pendingBillsCount).toBe(1);

    const goalsRes = executeReadOnlyTool('get_financial_goals', {}, mockContext);
    expect(goalsRes.count).toBe(1);
  });

  it('executes approved pending action only when explicitly confirmed', async () => {
    const prepared = preparePendingAction(
      'create_financial_goal',
      { title: 'Celular Novo', targetAmountBrl: 1500 },
      mockContext
    );
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;

    const addTransaction = vi.fn(async () => 'tx_new');
    const updateTransaction = vi.fn(async () => {});
    const deleteTransaction = vi.fn(async () => {});
    const addGoal = vi.fn(async () => 'goal_new');

    const execRes = await executeApprovedPendingAction(prepared.action, {
      addTransaction,
      updateTransaction,
      deleteTransaction,
      addGoal,
    });

    expect(execRes.success).toBe(true);
    expect(addGoal).toHaveBeenCalledTimes(1);
    expect(addGoal).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Celular Novo',
        targetAmount: 150000,
      })
    );
    expect(addTransaction).not.toHaveBeenCalled();
  });
});
