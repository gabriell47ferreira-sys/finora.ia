const PIN_HASH_KEY = 'finora_privacy_pin_hash';
const PIN_SALT_KEY = 'finora_privacy_pin_salt';
const PIN_FAILS_KEY = 'finora_privacy_pin_fails';
const PIN_LOCKOUT_KEY = 'finora_privacy_pin_lockout_until';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30_000;

function getOrCreatePinSalt(): string {
  if (typeof localStorage === 'undefined') return 'finora-mem-salt';
  let salt = localStorage.getItem(PIN_SALT_KEY);
  if (!salt) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    salt = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(PIN_SALT_KEY, salt);
  }
  return salt;
}

async function sha256Hex(text: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${text}`);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isPrivacyLockEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return Boolean(localStorage.getItem(PIN_HASH_KEY));
}

export function getPinLockoutRemainingSeconds(): number {
  if (typeof localStorage === 'undefined') return 0;
  const until = Number(localStorage.getItem(PIN_LOCKOUT_KEY) || 0);
  const diff = until - Date.now();
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

export async function setPrivacyPin(pin: string): Promise<void> {
  if (!/^\d{4,6}$/.test(pin)) {
    throw new Error('O PIN deve conter de 4 a 6 dígitos numéricos.');
  }
  const salt = getOrCreatePinSalt();
  const hash = await sha256Hex(pin, salt);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(PIN_HASH_KEY, hash);
    localStorage.removeItem(PIN_FAILS_KEY);
    localStorage.removeItem(PIN_LOCKOUT_KEY);
  }
}

export async function verifyPrivacyPin(
  pin: string
): Promise<{ ok: boolean; lockoutSeconds: number; attemptsLeft: number }> {
  if (typeof localStorage === 'undefined') {
    return { ok: false, lockoutSeconds: 0, attemptsLeft: MAX_FAILED_ATTEMPTS };
  }

  const remaining = getPinLockoutRemainingSeconds();
  if (remaining > 0) {
    return { ok: false, lockoutSeconds: remaining, attemptsLeft: 0 };
  }

  const stored = localStorage.getItem(PIN_HASH_KEY);
  if (!stored) return { ok: true, lockoutSeconds: 0, attemptsLeft: MAX_FAILED_ATTEMPTS };

  // Retrocompatibilidade: se havia hash antigo antes do PIN_SALT_KEY, usa o salt legado
  const legacySalt = localStorage.getItem(PIN_SALT_KEY) || 'finora-pin-salt';
  const hash = await sha256Hex(pin, legacySalt);

  if (hash === stored) {
    localStorage.removeItem(PIN_FAILS_KEY);
    localStorage.removeItem(PIN_LOCKOUT_KEY);
    return { ok: true, lockoutSeconds: 0, attemptsLeft: MAX_FAILED_ATTEMPTS };
  }

  const fails = Number(localStorage.getItem(PIN_FAILS_KEY) || 0) + 1;
  if (fails >= MAX_FAILED_ATTEMPTS) {
    localStorage.setItem(PIN_LOCKOUT_KEY, String(Date.now() + LOCKOUT_DURATION_MS));
    localStorage.setItem(PIN_FAILS_KEY, '0');
    return {
      ok: false,
      lockoutSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
      attemptsLeft: 0,
    };
  }

  localStorage.setItem(PIN_FAILS_KEY, String(fails));
  return {
    ok: false,
    lockoutSeconds: 0,
    attemptsLeft: MAX_FAILED_ATTEMPTS - fails,
  };
}

export function disablePrivacyPin(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(PIN_HASH_KEY);
    localStorage.removeItem(PIN_SALT_KEY);
    localStorage.removeItem(PIN_FAILS_KEY);
    localStorage.removeItem(PIN_LOCKOUT_KEY);
  }
}
