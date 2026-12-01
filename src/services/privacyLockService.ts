const PIN_HASH_KEY = 'finora_privacy_pin_hash';

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(`finora-pin-salt:${text}`);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isPrivacyLockEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return Boolean(localStorage.getItem(PIN_HASH_KEY));
}

export async function setPrivacyPin(pin: string): Promise<void> {
  if (!/^\d{4,6}$/.test(pin)) {
    throw new Error('O PIN deve conter de 4 a 6 dígitos numéricos.');
  }
  const hash = await sha256Hex(pin);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(PIN_HASH_KEY, hash);
  }
}

export async function verifyPrivacyPin(pin: string): Promise<boolean> {
  if (typeof localStorage === 'undefined') return false;
  const stored = localStorage.getItem(PIN_HASH_KEY);
  if (!stored) return true;
  const hash = await sha256Hex(pin);
  return hash === stored;
}

export function disablePrivacyPin(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(PIN_HASH_KEY);
  }
}
