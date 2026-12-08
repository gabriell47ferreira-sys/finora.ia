import { describe, it, expect } from 'vitest';
import { toCents, toLocalISODate, getDateGroupLabel } from './formatters';

describe('toCents', () => {
  it('interpreta o valor de <input type="number"> (ponto decimal)', () => {
    expect(toCents('45.9')).toBe(4590);
    expect(toCents('45.90')).toBe(4590);
    expect(toCents('1250.5')).toBe(125050);
    expect(toCents('0.01')).toBe(1);
  });

  it('preserva o valor ao reabrir uma edição (toFixed(2) -> toCents)', () => {
    for (const cents of [1, 99, 4590, 125050, 9999999]) {
      expect(toCents((cents / 100).toFixed(2))).toBe(cents);
    }
  });

  it('interpreta o formato brasileiro', () => {
    expect(toCents('45,90')).toBe(4590);
    expect(toCents('R$ 1.250,50')).toBe(125050);
    expect(toCents('1.250.000,00')).toBe(125000000);
  });

  it('trata pontos múltiplos sem vírgula como milhar', () => {
    expect(toCents('1.250.000')).toBe(125000000);
  });

  it('aceita inteiros, negativos e entradas inválidas', () => {
    expect(toCents('45')).toBe(4500);
    expect(toCents('-10.5')).toBe(-1050);
    expect(toCents('-1.250,00')).toBe(-125000);
    expect(toCents('')).toBe(0);
    expect(toCents('abc')).toBe(0);
    expect(toCents(12.345)).toBe(1235);
    expect(toCents(Number.NaN)).toBe(0);
  });
});

describe('toLocalISODate', () => {
  it('usa o dia local, não UTC (22h no Brasil continua sendo o mesmo dia)', () => {
    const lateNight = new Date(2026, 11, 31, 22, 30); // 31/12 22:30 local
    expect(toLocalISODate(lateNight)).toBe('2026-12-31');
  });

  it('formata com zeros à esquerda', () => {
    expect(toLocalISODate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('getDateGroupLabel', () => {
  it('identifica HOJE e ONTEM pelo calendário local', () => {
    const now = new Date(2026, 11, 8, 23, 0);
    expect(getDateGroupLabel('2026-12-08', now)).toBe('HOJE');
    expect(getDateGroupLabel('2026-12-07', now)).toBe('ONTEM');
  });
});
