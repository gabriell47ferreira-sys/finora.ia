/**
 * FINORA AI - Cliente Gemini
 *
 * Ponto único de saída para a API do Gemini. Nenhuma chave de API é embutida no bundle:
 *  - Se o usuário cadastrou a própria chave no Perfil, a chamada vai direto ao Google
 *    (chave no header, nunca na URL).
 *  - Caso contrário, a chamada passa pelo proxy serverless `/api/chat`, que guarda a
 *    chave do servidor em variável de ambiente (GEMINI_API_KEY).
 *
 * No APK (Capacitor), o proxy precisa de URL absoluta: defina VITE_API_BASE_URL no build
 * (ex.: https://finora.vercel.app). Essa URL não é segredo.
 */
import { Capacitor } from '@capacitor/core';

export const GEMINI_MODELS_POOL = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
] as const;

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

const API_BASE_URL = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '')
  .trim()
  .replace(/\/+$/, '');

export function getProxyEndpoint(): string | null {
  if (API_BASE_URL) return `${API_BASE_URL}/api/chat`;
  // Na web (Vercel) o proxy está na mesma origem. No app nativo, sem URL configurada, não há proxy.
  if (Capacitor.isNativePlatform()) return null;
  return '/api/chat';
}

export function isAiAvailable(userApiKey?: string): boolean {
  return Boolean(userApiKey?.trim()) || getProxyEndpoint() !== null;
}

export const AI_UNAVAILABLE_MESSAGE =
  'O assistente de IA não está disponível nesta instalação. Cadastre sua própria chave do Gemini em Perfil → Configurações para usá-lo.';

/**
 * Chama `models/{model}:generateContent`, diretamente (chave do usuário) ou via proxy.
 * Retorna a Response crua; o chamador trata `ok`/JSON como já fazia.
 */
export async function generateGeminiContent(
  model: string,
  request: Record<string, unknown>,
  options: { apiKey?: string; signal?: AbortSignal } = {}
): Promise<Response> {
  const userKey = options.apiKey?.trim();

  if (userKey) {
    return fetch(`${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': userKey,
      },
      signal: options.signal,
      body: JSON.stringify(request),
    });
  }

  const endpoint = getProxyEndpoint();
  if (!endpoint) {
    throw new Error(AI_UNAVAILABLE_MESSAGE);
  }

  return fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: options.signal,
    body: JSON.stringify({ model, request }),
  });
}
