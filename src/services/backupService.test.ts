import { describe, it, expect } from 'vitest';
import {
  generateTransactionsCSV,
  calculateDataChecksum,
  validateBackupJSON,
  BackupDataV1,
} from './backupService';
import { encryptText, decryptText } from './cryptoService';
import { Transaction, Category } from '../types/finance';

describe('Backup & Security Services', () => {
  const sampleCategories: Category[] = [
    { id: 'cat-1', name: 'Alimentação', type: 'expense', color: '#B7FF35', icon: 'Utensils' },
    { id: 'cat-2', name: 'Salário', type: 'income', color: '#38BDF8', icon: 'Briefcase' },
  ];

  const sampleTransactions: Transaction[] = [
    {
      id: 'tx-1',
      description: 'Supermercado Central',
      amount: 15450, // R$ 154,50
      type: 'expense',
      category: 'cat-1',
      date: '2026-11-20',
      paymentMethod: 'pix',
      status: 'paid',
      createdAt: '2026-11-20T10:00:00Z',
      updatedAt: '2026-11-20T10:00:00Z',
    },
    {
      id: 'tx-2',
      description: 'Salário Empresa XYZ',
      amount: 500000, // R$ 5.000,00
      type: 'income',
      category: 'cat-2',
      date: '2026-11-05',
      paymentMethod: 'transfer',
      status: 'paid',
      createdAt: '2026-11-05T08:00:00Z',
      updatedAt: '2026-11-05T08:00:00Z',
    },
  ];

  describe('CSV Export', () => {
    it('should generate valid Excel-compatible CSV with UTF-8 BOM and semicolon separator', () => {
      const csv = generateTransactionsCSV(sampleTransactions, sampleCategories);

      // Check UTF-8 BOM
      expect(csv.startsWith('\uFEFF')).toBe(true);

      // Check header columns
      expect(csv).toContain('Data;Descrição;Tipo;Categoria;Valor (R$);Status;Forma de Pagamento;Recorrente;Notas;ID');

      // Check formatted BRL decimal with comma
      expect(csv).toContain('"154,50"');
      expect(csv).toContain('"5000,00"');

      // Check category name mapping
      expect(csv).toContain('"Alimentação"');
      expect(csv).toContain('"Salário"');
    });
  });

  describe('Backup JSON Validation & Integrity', () => {
    const validBackup: BackupDataV1 = {
      version: 1,
      app: 'FINORA_AI',
      createdAt: '2026-11-30T10:00:00Z',
      profile: {
        id: 'user_profile',
        name: 'Gabriel',
        initialBalance: 0,
        currency: 'BRL',
        aiExternalConsent: true,
        hasCompletedOnboarding: true,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
      transactions: sampleTransactions,
      categories: sampleCategories,
      goals: [],
      budgets: [],
    };

    it('should compute deterministic SHA-256 checksum', async () => {
      const checksum1 = await calculateDataChecksum(validBackup);
      const checksum2 = await calculateDataChecksum(validBackup);

      expect(typeof checksum1).toBe('string');
      expect(checksum1.length).toBeGreaterThan(10);
      expect(checksum1).toBe(checksum2);
    });

    it('should validate valid backup JSON payload successfully', async () => {
      const jsonStr = JSON.stringify(validBackup);
      const result = await validateBackupJSON(jsonStr);

      expect(result.valid).toBe(true);
      expect(result.stats?.txCount).toBe(2);
      expect(result.stats?.categoriesCount).toBe(2);
    });

    it('should reject malformed JSON', async () => {
      const result = await validateBackupJSON('{ invalid_json: ');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('JSON válido');
    });

    it('should reject backup with missing required version or app header', async () => {
      const corrupted = { ...validBackup, app: 'OTHER_APP' };
      const result = await validateBackupJSON(JSON.stringify(corrupted));

      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should reject transactions with negative cent amounts (financial integrity)', async () => {
      const corruptedTx = {
        ...sampleTransactions[0],
        amount: -500, // Invalid negative cents
      };
      const corrupted = { ...validBackup, transactions: [corruptedTx] };
      const result = await validateBackupJSON(JSON.stringify(corrupted));

      expect(result.valid).toBe(false);
      expect(result.error).toContain('negativo');
    });
  });

  describe('Cryptography (AES-GCM)', () => {
    it('should encrypt and decrypt sensitive strings accurately', async () => {
      const secretApiKey = 'mock-api-key-for-aes-gcm-unit-test-only';
      const encrypted = await encryptText(secretApiKey);

      expect(encrypted).not.toBe(secretApiKey);
      expect(typeof encrypted).toBe('string');

      const decrypted = await decryptText(encrypted);
      expect(decrypted).toBe(secretApiKey);
    });

    it('should handle empty strings gracefully', async () => {
      const encrypted = await encryptText('');
      expect(encrypted).toBe('');

      const decrypted = await decryptText('');
      expect(decrypted).toBe('');
    });
  });
});
