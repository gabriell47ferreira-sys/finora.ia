import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * FINORA AI - Proxy serverless para o Gemini.
 *
 * O cliente monta a requisição (system_instruction, contents, tools, generationConfig) e este
 * endpoint apenas acrescenta a chave do servidor. Proteções:
 *  - CORS restrito a origens conhecidas (ALLOWED_ORIGINS + origens do app Capacitor);
 *  - lista fechada de modelos;
 *  - limites de tamanho do corpo, de histórico e de tokens de saída;
 *  - rate limit por IP (em memória, por instância — melhor esforço);
 *  - chave no header (nunca na URL) e mensagens de erro genéricas.
 *
 * Limitação: sem login de usuário, qualquer cliente que imite uma origem permitida consegue
 * usar o proxy dentro do rate limit. Defina também um limite de gasto/cota no Google Cloud.
 *
 * Variáveis de ambiente:
 *  - GEMINI_API_KEY (obrigatória)
 *  - ALLOWED_ORIGINS (opcional, separadas por vírgula; ex.: https://finora.vercel.app)
 *  - RATE_LIMIT_PER_MINUTE (opcional, padrão 20)
 */

const ALLOWED_MODELS = new Set([
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
]);

const DEFAULT_ALLOWED_ORIGINS = [
  'https://localhost', // Capacitor Android (androidScheme: https)
  'capacitor://localhost', // Capacitor iOS
  'http://localhost:5173', // vite dev
  'http://localhost:4173', // vite preview
];

const MAX_BODY_BYTES = 64 * 1024;
const MAX_CONTENTS = 24;
const MAX_OUTPUT_TOKENS = 1024;
const RATE_WINDOW_MS = 60_000;

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function getAllowedOrigins(): Set<string> {
  const fromEnv = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...fromEnv]);
}

function isOriginAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true; // requisições same-origin de navegação/servidor podem vir sem Origin
  if (getAllowedOrigins().has(origin)) return true;
  // Mesma origem do deploy (inclui previews da Vercel)
  try {
    return Boolean(host) && new URL(origin).host === host;
  } catch {
    return false;
  }
}

function getClientIp(req: VercelRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = Array.isArray(fwd) ? fwd[0] : fwd?.split(',')[0];
  return (first || req.socket?.remoteAddress || 'unknown').trim();
}

function isRateLimited(ip: string): boolean {
  const limit = Number(process.env.RATE_LIMIT_PER_MINUTE) || 20;
  const now = Date.now();

  if (rateBuckets.size > 5000) {
    for (const [key, bucket] of rateBuckets) {
      if (bucket.resetAt <= now) rateBuckets.delete(key);
    }
  }

  const bucket = rateBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > limit;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Monta o corpo enviado ao Gemini apenas com campos conhecidos e limites aplicados. */
function sanitizeRequest(raw: unknown): Record<string, unknown> | null {
  if (!isPlainObject(raw)) return null;

  const contents = raw.contents;
  if (!Array.isArray(contents) || contents.length === 0 || contents.length > MAX_CONTENTS) {
    return null;
  }

  const body: Record<string, unknown> = { contents };

  if (isPlainObject(raw.system_instruction)) {
    body.system_instruction = raw.system_instruction;
  }
  if (Array.isArray(raw.tools)) {
    body.tools = raw.tools;
  }

  const gen = isPlainObject(raw.generationConfig) ? raw.generationConfig : {};
  const generationConfig: Record<string, unknown> = {
    temperature: clamp(gen.temperature, 0, 1, 0.5),
    maxOutputTokens: clamp(gen.maxOutputTokens, 1, MAX_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS),
  };
  if (gen.responseMimeType === 'application/json' || gen.responseMimeType === 'text/plain') {
    generationConfig.responseMimeType = gen.responseMimeType;
  }
  body.generationConfig = generationConfig;

  return body;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const host = typeof req.headers.host === 'string' ? req.headers.host : undefined;

  if (!isOriginAllowed(origin, host)) {
    return res.status(403).json({ error: 'FORBIDDEN_ORIGIN' });
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'AI_KEY_NOT_CONFIGURED',
      message: 'O assistente não está configurado no servidor.',
    });
  }

  if (isRateLimited(getClientIp(req))) {
    res.setHeader('Retry-After', String(RATE_WINDOW_MS / 1000));
    return res.status(429).json({
      error: 'RATE_LIMITED',
      message: 'Muitas solicitações em pouco tempo. Aguarde um minuto e tente novamente.',
    });
  }

  const payload = req.body;
  let payloadSize = 0;
  try {
    payloadSize = Buffer.byteLength(JSON.stringify(payload ?? ''), 'utf8');
  } catch {
    return res.status(400).json({ error: 'INVALID_BODY' });
  }
  if (payloadSize > MAX_BODY_BYTES) {
    return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' });
  }

  if (!isPlainObject(payload) || typeof payload.model !== 'string' || !ALLOWED_MODELS.has(payload.model)) {
    return res.status(400).json({ error: 'INVALID_MODEL' });
  }

  const geminiBody = sanitizeRequest(payload.request);
  if (!geminiBody) {
    return res.status(400).json({ error: 'INVALID_REQUEST' });
  }

  try {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${payload.model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(geminiBody),
      }
    );

    const data = await upstream.json().catch(() => null);

    if (!upstream.ok || !data) {
      console.warn(`FINORA proxy: Gemini ${payload.model} respondeu ${upstream.status}`);
      // Não repassa a mensagem do Google (pode conter detalhes internos do projeto)
      return res.status(upstream.status === 429 ? 429 : 502).json({
        error: { message: upstream.status === 429 ? 'HIGH_DEMAND' : 'UPSTREAM_ERROR' },
      });
    }

    return res.status(200).json({ candidates: data.candidates ?? [] });
  } catch (err) {
    console.error('FINORA proxy: falha ao contatar o Gemini', err);
    return res.status(502).json({ error: { message: 'UPSTREAM_ERROR' } });
  }
}
