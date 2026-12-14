/**
 * FINORA AI - Backup & Recovery Service
 * Complete JSON backup with Zod schema integrity validation and Excel-compatible CSV export.
 */

import { z } from 'zod';
import { db, migrateProfilePrivacy } from '../db/database';
import {
  Transaction,
  Category,
} from '../types/finance';
import { fromCents, toLocalISODate } from '../utils/formatters';

const LAST_BACKUP_KEY = 'finora_last_backup_timestamp';

// --------------------------------------------------------------------------
// 1. Zod Validation Schemas for Strict Integrity Checks
// --------------------------------------------------------------------------

export const TransactionBackupSchema = z.object({
  id: z.string().min(1),
  description: z.string(),
  amount: z.number().int().nonnegative('O valor em centavos não pode ser negativo'),
  type: z.enum(['income', 'expense']),
  category: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de data inválido (YYYY-MM-DD)'),
  paymentMethod: z.enum(['pix', 'credit', 'debit', 'cash', 'transfer', 'other']),
  notes: z.string().optional(),
  status: z.enum(['paid', 'pending']),
  isRecurring: z.boolean().optional(),
  recurrenceRule: z.enum(['none', 'monthly', 'weekly', 'yearly']).optional(),
  recurrenceGroupId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const CategoryBackupSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  type: z.enum(['income', 'expense']),
  color: z.string(),
  icon: z.string(),
  isCustom: z.boolean().optional(),
});

export const GoalBackupSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  targetAmount: z.number().int().positive('O valor alvo da meta deve ser positivo'),
  currentAmount: z.number().int().nonnegative('O valor acumulado não pode ser negativo'),
  deadline: z.string().optional(),
  category: z.string().optional(),
  color: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const BudgetBackupSchema = z.object({
  id: z.string().min(1),
  category: z.string(),
  monthlyLimit: z.number().int().nonnegative('O teto do orçamento não pode ser negativo'),
  month: z.string().optional(),
});

export const UserProfileBackupSchema = z.object({
  id: z.string(),
  name: z.string(),
  initialBalance: z.number().int(),
  currency: z.string(),
  aiExternalConsent: z.boolean(),
  hasCompletedOnboarding: z.boolean(),
  apiKeyCustom: z.string().optional(),
  aiConsentVersion: z.number().int().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const ChatMessageBackupSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  timestamp: z.string(),
  pendingActions: z.array(z.any()).optional(),
  actionCards: z.array(z.any()).optional(),
});

export const DetectedTransactionBackupSchema = z.object({
  id: z.string(),
  sourceApp: z.string(),
  packageName: z.string(),
  rawTitle: z.string(),
  rawSummary: z.string(),
  description: z.string(),
  amount: z.number().int().nonnegative(),
  type: z.enum(['income', 'expense']),
  operationKind: z.string(),
  category: z.string(),
  paymentMethod: z.enum(['pix', 'credit', 'debit', 'cash', 'transfer', 'other']),
  date: z.string(),
  detectedAt: z.string(),
  status: z.enum(['pending', 'approved', 'ignored']),
  confidence: z.enum(['deterministic', 'ai']),
  fingerprint: z.string(),
});

export const FinoraBackupSchemaV1 = z.object({
  version: z.literal(1),
  app: z.literal('FINORA_AI'),
  createdAt: z.string(),
  checksum: z.string().optional(),
  profile: UserProfileBackupSchema.nullable().optional(),
  transactions: z.array(TransactionBackupSchema),
  categories: z.array(CategoryBackupSchema),
  goals: z.array(GoalBackupSchema),
  budgets: z.array(BudgetBackupSchema),
  chatMessages: z.array(ChatMessageBackupSchema).optional(),
  detectedTransactions: z.array(DetectedTransactionBackupSchema).optional(),
});

export type BackupDataV1 = z.infer<typeof FinoraBackupSchemaV1>;

// --------------------------------------------------------------------------
// 2. Checksum Utilities (SHA-256)
// --------------------------------------------------------------------------

export async function calculateDataChecksum(payloadWithoutChecksum: Omit<BackupDataV1, 'checksum'>): Promise<string> {
  const serialized = JSON.stringify(payloadWithoutChecksum);
  if (!crypto?.subtle) {
    // Simple hash fallback if subtle is unavailable
    let hash = 0;
    for (let i = 0; i < serialized.length; i++) {
      hash = (hash << 5) - hash + serialized.charCodeAt(i);
      hash |= 0;
    }
    return `hash-${Math.abs(hash).toString(16)}`;
  }

  const msgBuffer = new TextEncoder().encode(serialized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

// --------------------------------------------------------------------------
// 3. Export Operations
// --------------------------------------------------------------------------

/**
 * Generates a full structured backup object from the local IndexedDB.
 */
export async function generateFullBackup(): Promise<BackupDataV1> {
  const [profile, transactions, categories, goals, budgets, chatMessages, detectedTransactions] =
    await Promise.all([
      db.profile.get('user_profile'),
      db.transactions.toArray(),
      db.categories.toArray(),
      db.goals.toArray(),
      db.budgets.toArray(),
      db.chatMessages.toArray(),
      db.detectedTransactions.toArray(),
    ]);

  const rawBackup: Omit<BackupDataV1, 'checksum'> = {
    version: 1,
    app: 'FINORA_AI',
    createdAt: new Date().toISOString(),
    profile: profile || null,
    transactions,
    categories,
    goals,
    budgets,
    chatMessages,
    detectedTransactions,
  };

  const checksum = await calculateDataChecksum(rawBackup);
  return { ...rawBackup, checksum };
}

/**
 * Triggers a browser download of the full JSON backup.
 */
export async function downloadFullBackupJSON(): Promise<string> {
  const backup = await generateFullBackup();
  const jsonString = JSON.stringify(backup, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });

  const dateStr = toLocalISODate();
  const fileName = `finora-backup-v1-${dateStr}.json`;

  triggerFileDownload(blob, fileName);
  saveLastBackupDate();
  return fileName;
}

/**
 * Exports transactions as an Excel-compatible CSV string (BRL standard: semicolon separator, UTF-8 BOM).
 */
export function generateTransactionsCSV(transactions: Transaction[], categories: Category[]): string {
  const categoryMap = new Map<string, string>();
  for (const cat of categories) {
    categoryMap.set(cat.id, cat.name);
  }

  const headers = [
    'Data',
    'Descrição',
    'Tipo',
    'Categoria',
    'Valor (R$)',
    'Status',
    'Forma de Pagamento',
    'Recorrente',
    'Notas',
    'ID',
  ];

  const escapeCSV = (val: string | number | undefined | null): string => {
    if (val === undefined || val === null) return '';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = transactions
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((tx) => {
      const typeLabel = tx.type === 'income' ? 'Receita' : 'Despesa';
      const statusLabel = tx.status === 'paid' ? 'Pago / Concluído' : 'Pendente';
      const catName = categoryMap.get(tx.category) || tx.category;
      const amountFormatted = fromCents(tx.amount).toFixed(2).replace('.', ',');

      return [
        escapeCSV(tx.date),
        escapeCSV(tx.description),
        escapeCSV(typeLabel),
        escapeCSV(catName),
        escapeCSV(amountFormatted),
        escapeCSV(statusLabel),
        escapeCSV(tx.paymentMethod),
        escapeCSV(tx.isRecurring ? 'Sim' : 'Não'),
        escapeCSV(tx.notes || ''),
        escapeCSV(tx.id),
      ].join(';');
    });

  // Include UTF-8 BOM so Microsoft Excel opens special characters and accents seamlessly
  return '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
}

/**
 * Triggers a browser download of transactions in CSV format.
 */
export async function downloadTransactionsCSV(): Promise<string> {
  const [transactions, categories] = await Promise.all([
    db.transactions.toArray(),
    db.categories.toArray(),
  ]);

  const csvContent = generateTransactionsCSV(transactions, categories);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });

  const dateStr = toLocalISODate();
  const fileName = `finora-extrato-${dateStr}.csv`;

  triggerFileDownload(blob, fileName);
  return fileName;
}

// --------------------------------------------------------------------------
// 4. Import & Validation Operations
// --------------------------------------------------------------------------

export interface BackupValidationResult {
  valid: boolean;
  data?: BackupDataV1;
  error?: string;
  stats?: {
    txCount: number;
    categoriesCount: number;
    goalsCount: number;
    budgetsCount: number;
    createdAt: string;
  };
}

/**
 * Validates a JSON backup file content against the FinoraBackupSchemaV1.
 */
export async function validateBackupJSON(rawJsonString: string): Promise<BackupValidationResult> {
  try {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJsonString);
    } catch {
      return { valid: false, error: 'O arquivo não é um JSON válido ou está corrompido.' };
    }

    const parseResult = FinoraBackupSchemaV1.safeParse(parsed);
    if (!parseResult.success) {
      const firstError = parseResult.error.issues[0];
      const errorMsg = `Incompatibilidade de formato no campo "${firstError.path.join('.')}": ${firstError.message}`;
      return { valid: false, error: errorMsg };
    }

    const data = parseResult.data;

    // Strict Checksum Validation when checksum is provided
    if (data.checksum) {
      const { checksum, ...rest } = data;
      const recomputed = await calculateDataChecksum(rest);
      if (checksum !== recomputed) {
        return {
          valid: false,
          error: 'Checksum SHA-256 divergente: o arquivo de backup foi alterado ou está corrompido.',
        };
      }
    }

    return {
      valid: true,
      data,
      stats: {
        txCount: data.transactions.length,
        categoriesCount: data.categories.length,
        goalsCount: data.goals.length,
        budgetsCount: data.budgets.length,
        createdAt: data.createdAt,
      },
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Falha desconhecida ao validar o backup.',
    };
  }
}

/**
 * Restores the database atomically from a validated BackupDataV1 object.
 */
export async function restoreDatabaseFromBackup(backupData: BackupDataV1): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.transactions,
      db.categories,
      db.goals,
      db.budgets,
      db.profile,
      db.chatMessages,
      db.detectedTransactions,
    ],
    async () => {
      // 1. Clear existing records safely
      await Promise.all([
        db.transactions.clear(),
        db.categories.clear(),
        db.goals.clear(),
        db.budgets.clear(),
        db.profile.clear(),
        db.chatMessages.clear(),
        db.detectedTransactions.clear(),
      ]);

      // 2. Insert records from validated backup
      if (backupData.profile) {
        // Backups antigos podem trazer a chave embutida em texto puro e consentimento automático
        const privacyFix = migrateProfilePrivacy(backupData.profile) || {};
        const restoredProfile = { ...backupData.profile, ...privacyFix };
        if ('apiKeyCustom' in privacyFix && privacyFix.apiKeyCustom === undefined) {
          delete restoredProfile.apiKeyCustom;
        }
        await db.profile.put(restoredProfile);
      }
      if (backupData.transactions.length > 0) {
        await db.transactions.bulkAdd(backupData.transactions);
      }
      if (backupData.categories.length > 0) {
        await db.categories.bulkAdd(backupData.categories);
      }
      if (backupData.goals.length > 0) {
        await db.goals.bulkAdd(backupData.goals);
      }
      if (backupData.budgets.length > 0) {
        await db.budgets.bulkAdd(backupData.budgets);
      }
      if (backupData.chatMessages && backupData.chatMessages.length > 0) {
        await db.chatMessages.bulkAdd(backupData.chatMessages);
      }
      if (backupData.detectedTransactions && backupData.detectedTransactions.length > 0) {
        await db.detectedTransactions.bulkAdd(backupData.detectedTransactions as never[]);
      }
    }
  );

  saveLastBackupDate();
}

// --------------------------------------------------------------------------
// 5. Helpers
// --------------------------------------------------------------------------

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getLastBackupDate(): string | null {
  if (typeof localStorage !== 'undefined') {
    return localStorage.getItem(LAST_BACKUP_KEY);
  }
  return null;
}

export function saveLastBackupDate(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
  }
}
