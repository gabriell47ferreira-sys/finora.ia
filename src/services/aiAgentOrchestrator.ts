import {
  CategoryBudget,
  FinancialSummary,
  Goal,
  PendingActionType,
  PendingAIAction,
  Transaction,
  UserProfile,
} from '../types/finance';
import { formatCurrency, formatPercentage } from '../utils/formatters';
import {
  CategorizeTransactionArgsSchema,
  CreateFinancialGoalArgsSchema,
  CreateTransactionArgsSchema,
  DeleteTransactionArgsSchema,
  GEMINI_FUNCTION_DECLARATIONS,
  READ_ONLY_TOOLS,
  toCentsSafe,
  UpdateTransactionArgsSchema,
  WRITE_APPROVAL_TOOLS,
} from './aiTools';

export interface AgentContextInput {
  summary: FinancialSummary;
  goals: Goal[];
  transactions: Transaction[];
  budgets?: CategoryBudget[];
  profile: UserProfile | null;
}

export interface AgentTurnResult {
  success: boolean;
  content: string;
  pendingActions: PendingAIAction[];
  isCancelled?: boolean;
}

export interface ApprovedActionHandlers {
  addTransaction: (tx: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateTransaction: (id: string, tx: Partial<Transaction>) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  addGoal: (goal: Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>) => Promise<string>;
}

const GEMINI_MODELS_POOL = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
];

function getTodayISO(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * Executa ferramentas somente leitura usando os dados locais reais.
 */
export function executeReadOnlyTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: AgentContextInput
): Record<string, unknown> {
  switch (toolName) {
    case 'get_financial_summary': {
      return {
        currentBalance: formatCurrency(ctx.summary.currentBalance),
        projectedBalance: formatCurrency(ctx.summary.projectedBalance),
        monthIncomePaid: formatCurrency(ctx.summary.monthIncomePaid),
        monthIncomePending: formatCurrency(ctx.summary.monthIncomePending),
        monthExpensePaid: formatCurrency(ctx.summary.monthExpensePaid),
        monthExpensePending: formatCurrency(ctx.summary.monthExpensePending),
        monthNetResult: formatCurrency(ctx.summary.monthNetResult),
        incomeGrowth: formatPercentage(ctx.summary.incomeGrowthRate),
        expenseGrowth: formatPercentage(ctx.summary.expenseGrowthRate),
      };
    }

    case 'get_budget_status': {
      const totalIncome = ctx.summary.monthIncomePaid || ctx.summary.monthIncomeTotal;
      const totalExpense = ctx.summary.monthExpensePaid;
      const savingsRate =
        totalIncome > 0 ? Math.round(((totalIncome - totalExpense) / totalIncome) * 100) : 0;

      return {
        rule503020: {
          monthIncomeReference: formatCurrency(totalIncome),
          monthExpensePaid: formatCurrency(totalExpense),
          estimatedSavingsRatePercent: savingsRate,
        },
        categories: ctx.summary.categoryExpenses.map((c) => ({
          category: c.category,
          spent: formatCurrency(c.amount),
          sharePercent: c.percentage,
          budgetLimit: c.budgetLimit ? formatCurrency(c.budgetLimit) : null,
          isOverBudget: Boolean(c.isOverBudget),
        })),
        configuredBudgetsCount: ctx.budgets?.length ?? 0,
      };
    }

    case 'get_financial_goals': {
      return {
        count: ctx.goals.length,
        goals: ctx.goals.map((g) => {
          const progress =
            g.targetAmount > 0
              ? Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100))
              : 0;
          return {
            id: g.id,
            title: g.title,
            targetAmount: formatCurrency(g.targetAmount),
            currentAmount: formatCurrency(g.currentAmount),
            remainingAmount: formatCurrency(Math.max(0, g.targetAmount - g.currentAmount)),
            progressPercent: progress,
            deadline: g.deadline || null,
          };
        }),
      };
    }

    case 'get_upcoming_bills': {
      const pending = ctx.transactions
        .filter((tx) => tx.type === 'expense' && tx.status === 'pending')
        .slice(0, 15)
        .map((tx) => ({
          id: tx.id,
          description: tx.description,
          amount: formatCurrency(tx.amount),
          date: tx.date,
          category: tx.category,
        }));

      const recent = ctx.transactions.slice(0, 8).map((tx) => ({
        id: tx.id,
        description: tx.description,
        amount: formatCurrency(tx.amount),
        type: tx.type,
        date: tx.date,
        category: tx.category,
        status: tx.status,
      }));

      return {
        pendingBillsCount: pending.length,
        pendingBills: pending,
        recentTransactions: recent,
      };
    }

    case 'categorize_transaction': {
      const parsed = CategorizeTransactionArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return { error: 'Parâmetros inválidos para categorização.' };
      }
      return {
        description: parsed.data.description,
        suggestedCategory: parsed.data.suggestedCategory,
        reason: parsed.data.reason || 'Categorização sugerida pelo contexto.',
      };
    }

    default:
      return { error: `Ferramenta desconhecida: ${toolName}` };
  }
}

/**
 * Converte uma chamada de ferramenta de escrita em uma PendingAIAction validada.
 * NUNCA persiste no banco de dados — apenas prepara para aprovação explícita do usuário.
 */
export function preparePendingAction(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: AgentContextInput
): { ok: true; action: PendingAIAction } | { ok: false; error: string } {
  const nowIso = new Date().toISOString();
  const id = `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (toolName === 'create_transaction') {
    const parsed = CreateTransactionArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues.map((i) => i.message).join('; ') };
    }
    const data = parsed.data;
    const amountCents = toCentsSafe(data.amountBrl);
    const date = data.date || getTodayISO();
    const isIncome = data.type === 'income';

    return {
      ok: true,
      action: {
        id,
        toolName: 'create_transaction',
        status: 'pending',
        title: isIncome ? 'Registrar Receita' : 'Registrar Despesa',
        summaryText: `${data.description} • ${data.category} • ${date}`,
        createdAt: nowIso,
        payload: {
          description: data.description,
          amount: amountCents,
          type: data.type,
          category: data.category,
          date,
          paymentMethod: data.paymentMethod,
          status: data.status,
          notes: data.notes,
        },
      },
    };
  }

  if (toolName === 'update_transaction') {
    const parsed = UpdateTransactionArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues.map((i) => i.message).join('; ') };
    }
    const data = parsed.data;
    const existing = ctx.transactions.find((t) => t.id === data.transactionId);
    if (!existing) {
      return { ok: false, error: `Transação "${data.transactionId}" não encontrada.` };
    }

    const updates: Record<string, unknown> = {};
    if (data.description !== undefined) updates.description = data.description;
    if (data.amountBrl !== undefined) updates.amount = toCentsSafe(data.amountBrl);
    if (data.type !== undefined) updates.type = data.type;
    if (data.category !== undefined) updates.category = data.category;
    if (data.date !== undefined) updates.date = data.date;
    if (data.status !== undefined) updates.status = data.status;

    return {
      ok: true,
      action: {
        id,
        toolName: 'update_transaction',
        status: 'pending',
        title: 'Atualizar Movimentação',
        summaryText: `${existing.description} (${formatCurrency(existing.amount)})`,
        createdAt: nowIso,
        payload: {
          transactionId: data.transactionId,
          updates,
        },
      },
    };
  }

  if (toolName === 'delete_transaction') {
    const parsed = DeleteTransactionArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues.map((i) => i.message).join('; ') };
    }
    const existing = ctx.transactions.find((t) => t.id === parsed.data.transactionId);
    if (!existing) {
      return { ok: false, error: `Transação "${parsed.data.transactionId}" não encontrada.` };
    }

    return {
      ok: true,
      action: {
        id,
        toolName: 'delete_transaction',
        status: 'pending',
        title: 'Excluir Movimentação',
        summaryText: `${existing.description} • ${formatCurrency(existing.amount)} • ${existing.date}`,
        createdAt: nowIso,
        payload: {
          transactionId: existing.id,
          amount: existing.amount,
          reason: parsed.data.reason || 'Solicitado pelo usuário',
        },
      },
    };
  }

  if (toolName === 'create_financial_goal') {
    const parsed = CreateFinancialGoalArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues.map((i) => i.message).join('; ') };
    }
    const data = parsed.data;
    const targetCents = toCentsSafe(data.targetAmountBrl);
    const currentCents = toCentsSafe(data.currentAmountBrl);

    return {
      ok: true,
      action: {
        id,
        toolName: 'create_financial_goal',
        status: 'pending',
        title: 'Criar Meta Financeira',
        summaryText: `${data.title}${data.deadline ? ` • Prazo ${data.deadline}` : ''}`,
        createdAt: nowIso,
        payload: {
          title: data.title,
          targetAmount: targetCents,
          currentAmount: currentCents,
          deadline: data.deadline,
          category: data.category || 'Metas',
          color: '#B7FF35',
        },
      },
    };
  }

  return { ok: false, error: `Operação não suportada: ${toolName}` };
}

/**
 * Executa uma PendingAIAction APÓS aprovação explícita do usuário na interface.
 */
export async function executeApprovedPendingAction(
  action: PendingAIAction,
  handlers: ApprovedActionHandlers
): Promise<{ success: boolean; message: string }> {
  const toolName: PendingActionType = action.toolName;

  if (toolName === 'create_transaction') {
    const p = action.payload;
    await handlers.addTransaction({
      description: String(p.description),
      amount: Number(p.amount),
      type: p.type === 'income' ? 'income' : 'expense',
      category: String(p.category || 'Outros'),
      date: String(p.date || getTodayISO()),
      paymentMethod: (p.paymentMethod as Transaction['paymentMethod']) || 'other',
      status: p.status === 'pending' ? 'pending' : 'paid',
      notes: p.notes ? String(p.notes) : undefined,
    });
    return { success: true, message: 'Movimentação registrada com sucesso.' };
  }

  if (toolName === 'update_transaction') {
    const transactionId = String(action.payload.transactionId);
    const updates = (action.payload.updates || {}) as Partial<Transaction>;
    await handlers.updateTransaction(transactionId, updates);
    return { success: true, message: 'Movimentação atualizada com sucesso.' };
  }

  if (toolName === 'delete_transaction') {
    const transactionId = String(action.payload.transactionId);
    await handlers.deleteTransaction(transactionId);
    return { success: true, message: 'Movimentação excluída.' };
  }

  if (toolName === 'create_financial_goal') {
    const p = action.payload;
    await handlers.addGoal({
      title: String(p.title),
      targetAmount: Number(p.targetAmount),
      currentAmount: Number(p.currentAmount || 0),
      deadline: p.deadline ? String(p.deadline) : undefined,
      category: p.category ? String(p.category) : 'Metas',
      color: p.color ? String(p.color) : '#B7FF35',
    });
    return { success: true, message: 'Meta financeira criada com sucesso.' };
  }

  return { success: false, message: 'Tipo de ação desconhecido.' };
}

function buildAgentSystemPrompt(ctx: AgentContextInput): string {
  const userName = ctx.profile?.name || 'você';
  const today = getTodayISO();

  return `Você é o FINORA, assistente e parceiro financeiro pessoal de ${userName}.
Data atual: ${today}.

REGRAS DE COMPORTAMENTO E HUMANIZAÇÃO:
1. NUNCA dê boas-vindas repetitivas ou apresentações robóticas ("É um prazer falar com você", "Como o FINORA AI, meu propósito..."). Vá direto ao ponto com tom amigável, natural e claro em Português do Brasil.
2. NUNCA invente números, saldos, contas ou categorias. Use as ferramentas de consulta (get_financial_summary, get_budget_status, get_financial_goals, get_upcoming_bills) sempre que precisar de dados reais detalhados.
3. REGRAS DE SEGURANÇA PARA ESCRITA:
   - Se o usuário disser que gastou, recebeu, pagou ou quer criar uma meta (ex: "gastei 45 reais no almoço", "recebi 1600 de salário", "quero criar uma meta de 5000"), CHAME a ferramenta correspondente (create_transaction ou create_financial_goal).
   - Essas ferramentas NÃO gravam no banco de dados diretamente: elas preparam um cartão de confirmação para o usuário aprovar.
   - Depois de chamar a ferramenta de escrita, responda de forma curta explicando o que você preparou e peça para o usuário confirmar no cartão abaixo.
4. Use **negrito** nos valores e pontos principais. Seja objetivo para leitura no celular.`;
}

interface GeminiPart {
  text?: string;
  functionCall?: {
    name: string;
    args?: Record<string, unknown>;
  };
  functionResponse?: {
    name: string;
    response: Record<string, unknown>;
  };
}

interface GeminiContent {
  role: 'user' | 'model' | 'function';
  parts: GeminiPart[];
}

/**
 * Executa um turno completo do agente financeiro com Function Calling e fallback de modelos.
 */
export async function runFinancialAgentTurn(
  userQuestion: string,
  ctx: AgentContextInput,
  chatHistory: Array<{ role: string; content: string }>,
  apiKey: string,
  signal?: AbortSignal
): Promise<AgentTurnResult> {
  if (!apiKey) {
    return {
      success: false,
      content: 'Nenhuma chave de API Gemini configurada. Adicione sua chave nas Configurações para usar o assistente.',
      pendingActions: [],
    };
  }

  const systemInstructionText = buildAgentSystemPrompt(ctx);

  const baseContents: GeminiContent[] = [];
  for (const h of chatHistory.slice(-8)) {
    if (h.content && h.content.trim()) {
      baseContents.push({
        role: h.role === 'assistant' || h.role === 'model' ? 'model' : 'user',
        parts: [{ text: h.content }],
      });
    }
  }
  baseContents.push({
    role: 'user',
    parts: [{ text: userQuestion }],
  });

  let lastErrorMsg = '';

  for (const model of GEMINI_MODELS_POOL) {
    try {
      const workingContents: GeminiContent[] = [...baseContents];
      const collectedPendingActions: PendingAIAction[] = [];
      let finalText = '';

      // Máximo de 3 rodadas de function calling por turno para evitar loops
      for (let step = 0; step < 3; step++) {
        if (signal?.aborted) {
          return {
            success: false,
            content: 'Solicitação cancelada.',
            pendingActions: [],
            isCancelled: true,
          };
        }

        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal,
            body: JSON.stringify({
              system_instruction: { parts: [{ text: systemInstructionText }] },
              contents: workingContents,
              tools: [{ functionDeclarations: GEMINI_FUNCTION_DECLARATIONS }],
              generationConfig: {
                temperature: 0.5,
                maxOutputTokens: 1000,
              },
            }),
          }
        );

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          lastErrorMsg = data?.error?.message || `Status ${response.status}`;
          throw new Error(lastErrorMsg);
        }

        const parts: GeminiPart[] = data?.candidates?.[0]?.content?.parts || [];
        const textParts = parts.filter((p) => typeof p.text === 'string' && p.text.trim());
        const functionCalls = parts.filter((p) => p.functionCall && p.functionCall.name);

        if (functionCalls.length === 0) {
          finalText = textParts.map((p) => p.text).join('\n').trim();
          break;
        }

        // Registrar a resposta do modelo com functionCall no histórico deste turno
        workingContents.push({ role: 'model', parts });

        const functionResponses: GeminiPart[] = [];

        for (const callPart of functionCalls) {
          const fn = callPart.functionCall!;
          const fnName = fn.name;
          const fnArgs = (fn.args || {}) as Record<string, unknown>;

          if (READ_ONLY_TOOLS.has(fnName)) {
            const result = executeReadOnlyTool(fnName, fnArgs, ctx);
            functionResponses.push({
              functionResponse: {
                name: fnName,
                response: { result },
              },
            });
          } else if (WRITE_APPROVAL_TOOLS.has(fnName)) {
            const prepared = preparePendingAction(fnName, fnArgs, ctx);
            if (prepared.ok) {
              collectedPendingActions.push(prepared.action);
              functionResponses.push({
                functionResponse: {
                  name: fnName,
                  response: {
                    status: 'PENDING_USER_APPROVAL',
                    message:
                      'Ação validada e exibida no cartão de confirmação para o usuário aprovar.',
                    preparedTitle: prepared.action.title,
                  },
                },
              });
            } else {
              functionResponses.push({
                functionResponse: {
                  name: fnName,
                  response: {
                    status: 'VALIDATION_ERROR',
                    error: prepared.error,
                  },
                },
              });
            }
          } else {
            functionResponses.push({
              functionResponse: {
                name: fnName,
                response: { error: `Ferramenta não autorizada: ${fnName}` },
              },
            });
          }
        }

        workingContents.push({ role: 'function', parts: functionResponses });
      }

      if (!finalText && collectedPendingActions.length > 0) {
        finalText =
          'Preparei a operação abaixo com base no que você informou. Revise os detalhes e confirme para salvar no seu histórico:';
      }

      if (finalText) {
        return {
          success: true,
          content: finalText,
          pendingActions: collectedPendingActions,
        };
      }
    } catch (err: unknown) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return {
          success: false,
          content: 'Solicitação cancelada pelo usuário.',
          pendingActions: [],
          isCancelled: true,
        };
      }
      lastErrorMsg = err instanceof Error ? err.message : 'Erro de conexão';
      console.warn(`FINORA Agent: fallback após falha em ${model}:`, lastErrorMsg);
    }
  }

  return {
    success: false,
    content: `Os servidores de IA estão com alta demanda temporária. Tente novamente em alguns segundos. (Detalhe: ${lastErrorMsg})`,
    pendingActions: [],
  };
}
