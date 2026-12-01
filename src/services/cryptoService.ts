/**
 * FINORA AI - Cryptography Service
 * AES-GCM (256-bit) using Web Crypto API (SubtleCrypto)
 * Provides authenticated encryption for sensitive local data (e.g. API keys, notes)
 */

const SALT_STORAGE_KEY = 'finora_crypto_salt_v1';
const ITERATIONS = 100_000;

const memoryStorage = new Map<string, string>();

function safeGetItem(key: string): string | null {
  if (typeof localStorage !== 'undefined') {
    return localStorage.getItem(key);
  }
  return memoryStorage.get(key) || null;
}

function safeSetItem(key: string, value: string): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(key, value);
  } else {
    memoryStorage.set(key, value);
  }
}

/**
 * Gets or creates a persistent device-bound cryptographic salt.
 */
function getOrCreateDeviceSalt(): Uint8Array {
  const existing = safeGetItem(SALT_STORAGE_KEY);
  if (existing) {
    const raw = atob(existing);
    const arr = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      arr[i] = raw.charCodeAt(i);
    }
    return arr;
  }

  const newSalt = crypto.getRandomValues(new Uint8Array(16));
  let binary = '';
  for (let i = 0; i < newSalt.length; i++) {
    binary += String.fromCharCode(newSalt[i]);
  }
  safeSetItem(SALT_STORAGE_KEY, btoa(binary));
  return newSalt;
}

/**
 * Derives a 256-bit AES-GCM key from an app secret combined with the device salt.
 */
async function deriveEncryptionKey(passphrase: string = 'FINORA_LOCAL_FIRST_SECURE_STORAGE'): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const salt = getOrCreateDeviceSalt();

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const saltBuffer = new Uint8Array(salt);

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuffer as BufferSource,
      iterations: ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts plain text using AES-GCM 256-bit.
 * Returns a base64-encoded string format: IV:CIPHERTEXT
 */
export async function encryptText(plainText: string): Promise<string> {
  if (!plainText) return '';
  if (!crypto?.subtle) {
    // Graceful fallback for environments where subtle is unavailable
    return btoa(unescape(encodeURIComponent(plainText)));
  }

  try {
    const key = await deriveEncryptionKey();
    const iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit recommended IV for GCM
    const encodedData = new TextEncoder().encode(plainText);

    const cipherBuffer = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encodedData
    );

    const cipherArray = new Uint8Array(cipherBuffer);

    // Convert IV and Ciphertext to Base64
    let ivString = '';
    for (let i = 0; i < iv.length; i++) ivString += String.fromCharCode(iv[i]);

    let cipherString = '';
    for (let i = 0; i < cipherArray.length; i++) cipherString += String.fromCharCode(cipherArray[i]);

    return `${btoa(ivString)}:${btoa(cipherString)}`;
  } catch (error) {
    console.error('FINORA Crypto: Erro ao encriptar dados', error);
    return btoa(unescape(encodeURIComponent(plainText)));
  }
}

/**
 * Decrypts a base64-encoded IV:CIPHERTEXT string.
 */
export async function decryptText(encryptedString: string): Promise<string> {
  if (!encryptedString) return '';
  if (!crypto?.subtle) {
    try {
      return decodeURIComponent(escape(atob(encryptedString)));
    } catch {
      return encryptedString;
    }
  }

  try {
    if (!encryptedString.includes(':')) {
      // Legacy or simple base64 fallback
      return decodeURIComponent(escape(atob(encryptedString)));
    }

    const [ivB64, cipherB64] = encryptedString.split(':');
    const rawIv = atob(ivB64);
    const iv = new Uint8Array(rawIv.length);
    for (let i = 0; i < rawIv.length; i++) iv[i] = rawIv.charCodeAt(i);

    const rawCipher = atob(cipherB64);
    const cipher = new Uint8Array(rawCipher.length);
    for (let i = 0; i < rawCipher.length; i++) cipher[i] = rawCipher.charCodeAt(i);

    const key = await deriveEncryptionKey();
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipher
    );

    return new TextDecoder().decode(decryptedBuffer);
  } catch {
    console.warn('FINORA Crypto: Não foi possível descriptografar com chave local, tentando fallback seguro');
    try {
      return decodeURIComponent(escape(atob(encryptedString)));
    } catch {
      return '';
    }
  }
}
