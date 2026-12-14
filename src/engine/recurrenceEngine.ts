import { Transaction } from '../types/finance';
import { toLocalISODate } from '../utils/formatters';

/**
 * Gera automaticamente lançamentos pendentes para transações recorrentes
 * quando o período seguinte (ex.: mês atual) é alcançado, evitando duplicidade.
 */
export function computeMissingRecurringTransactions(
  existingTransactions: Transaction[],
  referenceDate: Date = new Date()
): Transaction[] {
  const currentMonth = toLocalISODate(referenceDate).slice(0, 7); // YYYY-MM
  const todayStr = toLocalISODate(referenceDate);
  const nowIso = referenceDate.toISOString();

  // Agrupa por recurrenceGroupId ou id do item raiz
  const recurringTemplates = existingTransactions.filter(
    (tx) => tx.isRecurring && tx.recurrenceRule && tx.recurrenceRule !== 'none'
  );

  const generated: Transaction[] = [];
  const seenGroupMonth = new Set<string>();

  for (const tx of existingTransactions) {
    const groupId = tx.recurrenceGroupId || tx.id;
    seenGroupMonth.add(`${groupId}|${tx.date.slice(0, 7)}`);
  }

  for (const tpl of recurringTemplates) {
    const groupId = tpl.recurrenceGroupId || tpl.id;
    if (tpl.recurrenceRule === 'monthly') {
      if (tpl.date.slice(0, 7) < currentMonth && !seenGroupMonth.has(`${groupId}|${currentMonth}`)) {
        const day = tpl.date.slice(8, 10) || '01';
        const targetDate = `${currentMonth}-${day}`;
        seenGroupMonth.add(`${groupId}|${currentMonth}`);

        generated.push({
          ...tpl,
          id: `rec_${groupId}_${currentMonth}`,
          date: targetDate > todayStr ? targetDate : targetDate,
          status: 'pending',
          recurrenceGroupId: groupId,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }
  }

  return generated;
}
