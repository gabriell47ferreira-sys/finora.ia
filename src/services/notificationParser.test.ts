import { describe, it, expect } from 'vitest';
import {
  extractAmountCentsBRL,
  parseNotificationDeterministic,
  resolveSourceApp,
} from './notificationParser';

describe('notificationParser', () => {
  it('extracts BRL amounts into exact integer cents', () => {
    expect(extractAmountCentsBRL('Compra de R$ 48,90 aprovada')).toBe(4890);
    expect(extractAmountCentsBRL('Pix de R$ 1.250,05 recebido')).toBe(125005);
    expect(extractAmountCentsBRL('Mensagem sem valor financeiro')).toBeNull();
  });

  it('resolves known Brazilian bank packages cleanly', () => {
    expect(resolveSourceApp('com.nu.production')).toBe('Nubank');
    expect(resolveSourceApp('br.com.intermedium')).toBe('Banco Inter');
    expect(resolveSourceApp('com.itau')).toBe('Itaú');
  });

  it('parses Pix received as income with pix payment method', () => {
    const result = parseNotificationDeterministic({
      id: 'n1',
      packageName: 'br.com.intermedium',
      title: 'Pix recebido',
      text: 'Você recebeu um Pix de R$ 350,00 de Cliente.',
      postTime: new Date('2026-12-01T12:00:00Z').getTime(),
    });

    expect(result).not.toBeNull();
    expect(result?.type).toBe('income');
    expect(result?.operationKind).toBe('pix_received');
    expect(result?.amount).toBe(35000);
    expect(result?.paymentMethod).toBe('pix');
    expect(result?.status).toBe('pending');
  });

  it('parses credit card purchase in food category accurately', () => {
    const result = parseNotificationDeterministic({
      id: 'n2',
      packageName: 'com.nu.production',
      title: 'Compra aprovada no cartão',
      text: 'Compra de R$ 62,50 em iFood Restaurante aprovada.',
      postTime: new Date('2026-12-01T12:30:00Z').getTime(),
    });

    expect(result).not.toBeNull();
    expect(result?.type).toBe('expense');
    expect(result?.operationKind).toBe('card_purchase');
    expect(result?.category).toBe('Alimentação');
    expect(result?.amount).toBe(6250);
    expect(result?.paymentMethod).toBe('credit');
  });

  it('parses refund/estorno as income', () => {
    const result = parseNotificationDeterministic({
      id: 'n3',
      packageName: 'com.mercadopago.wallet',
      title: 'Estorno confirmado',
      text: 'Estorno de R$ 99,90 creditado na sua conta.',
      postTime: new Date('2026-12-01T13:00:00Z').getTime(),
    });

    expect(result).not.toBeNull();
    expect(result?.type).toBe('income');
    expect(result?.operationKind).toBe('refund');
    expect(result?.amount).toBe(9990);
  });

  it('ignores non-financial notifications without monetary value', () => {
    const result = parseNotificationDeterministic({
      id: 'n4',
      packageName: 'com.whatsapp',
      title: 'João',
      text: 'Oi, tudo bem? Vamos almoçar hoje?',
      postTime: Date.now(),
    });
    expect(result).toBeNull();
  });

  it('does not misclassify R$ 99,90 as Transporte (99) or capture available limit', () => {
    const result = parseNotificationDeterministic({
      id: 'n5',
      packageName: 'com.nu.production',
      title: 'Compra aprovada no cartão',
      text: 'Limite disponível de R$ 5.000,00. Compra de R$ 99,90 em Loja Centro.',
      postTime: new Date('2026-12-14T14:00:00Z').getTime(),
    });
    expect(result).not.toBeNull();
    expect(result?.amount).toBe(9990);
    expect(result?.category).toBe('Compras');
  });
});
