import {
  CategoryBudget,
  ChatMessage,
  FinancialSummary,
  Goal,
  PendingAIAction,
  Transaction,
  UserProfile,
} from '../types/finance';
import { runFinancialAgentTurn } from './aiAgentOrchestrator';
import { decryptText } from './cryptoService';

export interface AIResponse {
  success: boolean;
  content: string;
  pendingActions?: PendingAIAction[];
  isCancelled?: boolean;
  isUnavailable?: boolean;
}

const DEFAULT_GEMINI_KEY = (import.meta.env.VITE_GEMINI_API_KEY as string) || '';

export async function askFinancialAgent(
  userQuestion: string,
  summary: FinancialSummary,
  goals: Goal[],
  transactions: Transaction[],
  profile: UserProfile | null,
  chatHistory: ChatMessage[] = [],
  budgets: CategoryBudget[] = [],
  signal?: AbortSignal
): Promise<AIResponse> {
  let customKey = profile?.apiKeyCustom?.trim() || '';
  if (customKey) {
    customKey = await decryptText(customKey);
  }
  const activeKey = customKey || DEFAULT_GEMINI_KEY;

  const historyPayload = chatHistory.slice(-8).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    content: m.content,
  }));

  const result = await runFinancialAgentTurn(
    userQuestion,
    {
      summary,
      goals,
      transactions,
      budgets,
      profile,
    },
    historyPayload,
    activeKey,
    signal
  );

  return {
    success: result.success,
    content: result.content,
    pendingActions: result.pendingActions,
    isCancelled: result.isCancelled,
  };
}
