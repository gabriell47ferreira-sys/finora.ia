import {
  DetectedOperationKind,
  DetectedTransaction,
  PaymentMethod,
  RawNotificationInput,
  TransactionType,
} from '../types/finance';

const PACKAGE_TO_BANK: Record<string, string> = {
  'com.nu.production': 'Nubank',
  'br.com.intermedium': 'Banco Inter',
  'com.itau': 'Itaú',
  'com.itau.pers': 'Itaú Personnalité',
  'com.bradesco': 'Bradesco',
  'com.santander.app': 'Santander',
  'br.com.bb.android': 'Banco do Brasil',
  'br.gov.caixa.tem': 'Caixa Tem',
  'br.com.gabba.Caixa': 'Caixa',
  'com.picpay': 'PicPay',
  'com.mercadopago.wallet': 'Mercado Pago',
  'com.c6bank.app': 'C6 Bank',
  'com.btg.pactual.digital.mobile': 'BTG Pactual',
  'br.com.neon': 'Neon',
  'br.com.bradesco.next': 'Next',
  'br.com.uol.ps.myaccount': 'PagBank',
  'com.xpinc.platform': 'XP Investimentos',
};

export function resolveSourceApp(packageName: string): string {
  if (PACKAGE_TO_BANK[packageName]) {
    return PACKAGE_TO_BANK[packageName];
  }
  const clean = packageName.split('.').pop() || packageName;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Extrai valor monetário em BRL ("R$ 1.250,90" ou "45,00") para centavos inteiros.
 * Retorna null se não houver valor monetário válido.
 */
export function extractAmountCentsBRL(text: string): number | null {
  const match = text.match(/(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/i);
  if (!match) return null;

  const normalized = match[1].replace(/\./g, '').replace(',', '.');
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

export function buildNotificationFingerprint(
  packageName: string,
  amountCents: number,
  dateISO: string,
  normalizedText: string
): string {
  const snippet = normalizedText.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 60);
  return `${packageName}|${amountCents}|${dateISO}|${snippet}`;
}

function inferCategoryFromText(textLower: string, type: TransactionType): string {
  if (type === 'income') {
    if (/(sal[aá]rio|pagamento recebido|holerite|provento)/.test(textLower)) return 'Salário';
    if (/(cashback|recompensa|b[oô]nus)/.test(textLower)) return 'Renda extra';
    if (/(estorno|reembolso|devolu[çc][aã]o)/.test(textLower)) return 'Outros (Receita)';
    return 'Renda extra';
  }

  if (/(ifood|rappi|restaurante|lanchonete|padaria|caf[eé]|almo[çc]o|jantar|mercado|supermercado)/.test(textLower)) {
    return 'Alimentação';
  }
  if (/(uber|99app|99|posto|combust[ií]vel|gasolina|estacionamento|ped[aá]gio|passagem)/.test(textLower)) {
    return 'Transporte';
  }
  if (/(farm[aá]cia|drogaria|cl[ií]nica|hospital|exame|m[eé]dico)/.test(textLower)) {
    return 'Saúde';
  }
  if (/(netflix|spotify|amazon prime|disney|youtube|assinatura|mensalidade)/.test(textLower)) {
    return 'Assinaturas';
  }
  if (/(boleto|energia|luz|[aá]gua|internet|telefone|fatura|condom[ií]nio)/.test(textLower)) {
    return 'Contas';
  }
  if (/(shopping|loja|amazon|mercado livre|shopee|compra)/.test(textLower)) {
    return 'Compras';
  }
  return 'Outros (Despesa)';
}

function classifyOperation(textLower: string): {
  operationKind: DetectedOperationKind;
  type: TransactionType;
  paymentMethod: PaymentMethod;
  label: string;
} {
  if (/(estorno|reembolso|devolvido|cancelada)/.test(textLower)) {
    return {
      operationKind: 'refund',
      type: 'income',
      paymentMethod: 'other',
      label: 'Estorno / Reembolso',
    };
  }
  if (/cashback/.test(textLower)) {
    return {
      operationKind: 'cashback',
      type: 'income',
      paymentMethod: 'other',
      label: 'Cashback recebido',
    };
  }
  if (/(sal[aá]rio|folha de pagamento)/.test(textLower)) {
    return {
      operationKind: 'salary',
      type: 'income',
      paymentMethod: 'transfer',
      label: 'Salário recebido',
    };
  }
  if (/pix/.test(textLower)) {
    const isReceived = /(recebeu|recebido|caiu na conta|entr[ou]u|voc[eê] recebeu)/.test(textLower);
    return {
      operationKind: isReceived ? 'pix_received' : 'pix_sent',
      type: isReceived ? 'income' : 'expense',
      paymentMethod: 'pix',
      label: isReceived ? 'Pix recebido' : 'Pix enviado',
    };
  }
  if (/(d[eé]bito|compra no d[eé]bito)/.test(textLower)) {
    return {
      operationKind: 'debit_purchase',
      type: 'expense',
      paymentMethod: 'debit',
      label: 'Compra no débito',
    };
  }
  if (/(cart[aã]o|cr[eé]dito|compra aprovada)/.test(textLower)) {
    return {
      operationKind: 'card_purchase',
      type: 'expense',
      paymentMethod: 'credit',
      label: 'Compra no cartão',
    };
  }
  if (/boleto/.test(textLower)) {
    return {
      operationKind: 'boleto',
      type: 'expense',
      paymentMethod: 'other',
      label: 'Pagamento de boleto',
    };
  }
  if (/(tarifa|anuidade|iof|juros|taxa)/.test(textLower)) {
    return {
      operationKind: 'fee',
      type: 'expense',
      paymentMethod: 'other',
      label: 'Tarifa bancária',
    };
  }
  if (/(transfer[eê]ncia|ted|doc)/.test(textLower)) {
    const isReceived = /(recebeu|recebida|creditada)/.test(textLower);
    return {
      operationKind: 'transfer',
      type: isReceived ? 'income' : 'expense',
      paymentMethod: 'transfer',
      label: isReceived ? 'Transferência recebida' : 'Transferência enviada',
    };
  }
  if (/(dep[oó]sito|creditado|recebido)/.test(textLower)) {
    return {
      operationKind: 'other',
      type: 'income',
      paymentMethod: 'other',
      label: 'Crédito em conta',
    };
  }

  return {
    operationKind: 'other',
    type: 'expense',
    paymentMethod: 'other',
    label: 'Movimentação detectada',
  };
}

/**
 * Primeira camada determinística: extrai valor, tipo, operação e categoria
 * sem depender de rede ou IA.
 */
export function parseNotificationDeterministic(
  input: RawNotificationInput
): DetectedTransaction | null {
  const combined = `${input.title} ${input.text}`.trim();
  if (!combined) return null;

  const amountCents = extractAmountCentsBRL(combined);
  if (!amountCents) return null;

  const textLower = combined.toLowerCase();
  const op = classifyOperation(textLower);
  const sourceApp = resolveSourceApp(input.packageName);
  const dateISO = new Date(input.postTime || Date.now()).toISOString().split('T')[0];
  const category = inferCategoryFromText(textLower, op.type);
  const fingerprint = buildNotificationFingerprint(
    input.packageName,
    amountCents,
    dateISO,
    combined
  );

  const cleanDesc =
    input.text && input.text.length <= 70
      ? `${sourceApp}: ${input.text}`
      : `${op.label} (${sourceApp})`;

  return {
    id: `det_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sourceApp,
    packageName: input.packageName,
    rawTitle: input.title.slice(0, 100),
    rawSummary: input.text.slice(0, 180),
    description: cleanDesc,
    amount: amountCents,
    type: op.type,
    operationKind: op.operationKind,
    category,
    paymentMethod: op.paymentMethod,
    date: dateISO,
    detectedAt: new Date(input.postTime || Date.now()).toISOString(),
    status: 'pending',
    confidence: 'deterministic',
    fingerprint,
  };
}

/**
 * Mecanismo híbrido: camada determinística primeiro; caso ambígua e consentimento + apiKey
 * estejam ativos, usa Gemini para extrair dados estruturados sem incorporar automaticamente.
 */
export async function parseNotificationHybrid(
  input: RawNotificationInput,
  options?: { allowAiFallback?: boolean; apiKey?: string }
): Promise<DetectedTransaction | null> {
  const deterministic = parseNotificationDeterministic(input);
  if (deterministic) {
    return deterministic;
  }

  if (!options?.allowAiFallback || !options.apiKey) {
    return null;
  }

  try {
    const prompt = `Analise esta notificação bancária brasileira e retorne APENAS um JSON com:
{"isFinancial": boolean, "description": string, "amountBrl": number, "type": "income"|"expense", "category": string}
Título: "${input.title}"
Texto: "${input.text}"`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${options.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!res.ok) return null;
    const data = await res.json();
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) return null;

    const parsed = JSON.parse(rawJson);
    if (!parsed.isFinancial || typeof parsed.amountBrl !== 'number' || parsed.amountBrl <= 0) {
      return null;
    }

    const amountCents = Math.round(parsed.amountBrl * 100);
    const dateISO = new Date(input.postTime || Date.now()).toISOString().split('T')[0];
    const sourceApp = resolveSourceApp(input.packageName);
    const type: TransactionType = parsed.type === 'income' ? 'income' : 'expense';

    return {
      id: `det_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sourceApp,
      packageName: input.packageName,
      rawTitle: input.title.slice(0, 100),
      rawSummary: input.text.slice(0, 180),
      description: String(parsed.description || `${sourceApp}: Movimentação`),
      amount: amountCents,
      type,
      operationKind: 'other',
      category: String(parsed.category || (type === 'income' ? 'Renda extra' : 'Outros (Despesa)')),
      paymentMethod: 'other',
      date: dateISO,
      detectedAt: new Date(input.postTime || Date.now()).toISOString(),
      status: 'pending',
      confidence: 'ai',
      fingerprint: buildNotificationFingerprint(
        input.packageName,
        amountCents,
        dateISO,
        `${input.title} ${input.text}`
      ),
    };
  } catch {
    return null;
  }
}
