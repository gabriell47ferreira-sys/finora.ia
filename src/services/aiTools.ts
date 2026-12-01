import { z } from 'zod';

/**
 * Converte valor monetário em reais para centavos inteiros com segurança,
 * evitando erros de ponto flutuante no motor financeiro.
 */
export function toCentsSafe(amountBrl: number): number {
  return Math.round(amountBrl * 100);
}

export const CreateTransactionArgsSchema = z.object({
  description: z.string().trim().min(1, 'Descrição obrigatória').max(120),
  amountBrl: z.number().positive('O valor deve ser maior que zero').max(100_000_000),
  type: z.enum(['income', 'expense']),
  category: z.string().trim().min(1).max(60).default('Outros'),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato YYYY-MM-DD')
    .optional(),
  paymentMethod: z
    .enum(['pix', 'credit', 'debit', 'cash', 'transfer', 'other'])
    .default('other'),
  status: z.enum(['paid', 'pending']).default('paid'),
  notes: z.string().max(300).optional(),
});

export const UpdateTransactionArgsSchema = z.object({
  transactionId: z.string().trim().min(1, 'ID da transação obrigatório'),
  description: z.string().trim().min(1).max(120).optional(),
  amountBrl: z.number().positive().max(100_000_000).optional(),
  type: z.enum(['income', 'expense']).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['paid', 'pending']).optional(),
});

export const DeleteTransactionArgsSchema = z.object({
  transactionId: z.string().trim().min(1, 'ID da transação obrigatório'),
  reason: z.string().max(200).optional(),
});

export const CategorizeTransactionArgsSchema = z.object({
  description: z.string().trim().min(1).max(120),
  suggestedCategory: z.string().trim().min(1).max(60),
  reason: z.string().max(200).optional(),
});

export const CreateFinancialGoalArgsSchema = z.object({
  title: z.string().trim().min(1, 'Título da meta obrigatório').max(100),
  targetAmountBrl: z.number().positive('Valor alvo deve ser positivo').max(100_000_000),
  currentAmountBrl: z.number().min(0).max(100_000_000).default(0),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  category: z.string().trim().max(60).optional(),
});

export const READ_ONLY_TOOLS = new Set([
  'get_financial_summary',
  'get_budget_status',
  'get_financial_goals',
  'get_upcoming_bills',
  'categorize_transaction',
]);

export const WRITE_APPROVAL_TOOLS = new Set([
  'create_transaction',
  'update_transaction',
  'delete_transaction',
  'create_financial_goal',
]);

/**
 * Declarações de ferramentas no padrão Gemini Function Calling (v1beta).
 */
export const GEMINI_FUNCTION_DECLARATIONS = [
  {
    name: 'create_transaction',
    description:
      'Prepara uma nova receita ou despesa para revisão e aprovação do usuário. Nunca grava diretamente sem confirmação.',
    parameters: {
      type: 'OBJECT',
      properties: {
        description: {
          type: 'STRING',
          description: 'Descrição curta do lançamento (ex: "Almoço", "Salário", "Uber").',
        },
        amountBrl: {
          type: 'NUMBER',
          description: 'Valor em reais (ex: 45.5 para R$ 45,50). Sempre positivo.',
        },
        type: {
          type: 'STRING',
          enum: ['income', 'expense'],
          description: '"income" para receita/entrada, "expense" para despesa/gasto.',
        },
        category: {
          type: 'STRING',
          description:
            'Categoria sugerida (ex: Alimentação, Transporte, Moradia, Lazer, Saúde, Educação, Salário, Investimentos, Outros).',
        },
        date: {
          type: 'STRING',
          description: 'Data no formato YYYY-MM-DD. Se o usuário disser "hoje", use a data atual fornecida no contexto.',
        },
        paymentMethod: {
          type: 'STRING',
          enum: ['pix', 'credit', 'debit', 'cash', 'transfer', 'other'],
          description: 'Forma de pagamento utilizada.',
        },
        status: {
          type: 'STRING',
          enum: ['paid', 'pending'],
          description: '"paid" se já foi pago/recebido, "pending" se for conta futura/pendente.',
        },
      },
      required: ['description', 'amountBrl', 'type', 'category'],
    },
  },
  {
    name: 'update_transaction',
    description:
      'Prepara a alteração de uma movimentação existente (valor, categoria, descrição, data ou status) mediante aprovação.',
    parameters: {
      type: 'OBJECT',
      properties: {
        transactionId: { type: 'STRING', description: 'ID da transação existente.' },
        description: { type: 'STRING' },
        amountBrl: { type: 'NUMBER' },
        type: { type: 'STRING', enum: ['income', 'expense'] },
        category: { type: 'STRING' },
        date: { type: 'STRING' },
        status: { type: 'STRING', enum: ['paid', 'pending'] },
      },
      required: ['transactionId'],
    },
  },
  {
    name: 'delete_transaction',
    description:
      'Solicita a exclusão de uma movimentação financeira existente. Sempre requer aprovação explícita do usuário.',
    parameters: {
      type: 'OBJECT',
      properties: {
        transactionId: { type: 'STRING', description: 'ID da transação a excluir.' },
        reason: { type: 'STRING', description: 'Motivo da exclusão.' },
      },
      required: ['transactionId'],
    },
  },
  {
    name: 'categorize_transaction',
    description: 'Sugere a categoria mais adequada para uma descrição de gasto ou receita.',
    parameters: {
      type: 'OBJECT',
      properties: {
        description: { type: 'STRING' },
        suggestedCategory: { type: 'STRING' },
        reason: { type: 'STRING' },
      },
      required: ['description', 'suggestedCategory'],
    },
  },
  {
    name: 'get_financial_summary',
    description:
      'Consulta saldo atual, saldo projetado, receitas, despesas e resultado líquido do mês atual.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'get_budget_status',
    description:
      'Consulta os gastos por categoria, limites de orçamento configurados e análise da regra 50/30/20.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'get_financial_goals',
    description: 'Consulta todas as metas financeiras cadastradas e o progresso de cada uma.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'create_financial_goal',
    description:
      'Prepara a criação de uma nova meta financeira para aprovação do usuário.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Nome da meta (ex: "Reserva de emergência", "Celular novo").' },
        targetAmountBrl: { type: 'NUMBER', description: 'Valor objetivo em reais.' },
        currentAmountBrl: { type: 'NUMBER', description: 'Valor já guardado inicialmente em reais (opcional).' },
        deadline: { type: 'STRING', description: 'Prazo opcional no formato YYYY-MM-DD.' },
        category: { type: 'STRING', description: 'Categoria opcional da meta.' },
      },
      required: ['title', 'targetAmountBrl'],
    },
  },
  {
    name: 'get_upcoming_bills',
    description: 'Consulta contas a pagar pendentes, vencimentos e lançamentos recentes.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
] as const;
