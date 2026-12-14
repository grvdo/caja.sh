// Respaldo cifrado con Web Crypto nativa: PBKDF2 (SHA-256) → AES-GCM-256.
// El encabezado se vincula como additionalData: alterar metadatos rompe la
// autenticidad del cifrado.

import { LEGACY_BACKUP_AAD, LEGACY_BACKUP_MAGIC } from '../db/legacyCompatibility';

export const BACKUP_MAGIC = 'CAJA.SH_BACKUP';
export const BACKUP_VERSION = 1 as const;
export const PBKDF2_ITERATIONS = 600_000;
const AAD = 'CAJA.SH_BACKUP|v1';

export class BackupError extends Error {
  constructor(
    message: string,
    readonly code: 'BAD_FORMAT' | 'WRONG_PASSWORD' | 'NO_CRYPTO',
  ) {
    super(message);
    this.name = 'BackupError';
  }
}

export interface EncryptedBackup {
  magic: string;
  version: typeof BACKUP_VERSION;
  createdAt: string;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  data: string;
}

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) throw new BackupError('Web Crypto no está disponible en este entorno', 'NO_CRYPTO');
  return c.subtle;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toB64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromB64(text: string): Uint8Array {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', encoder.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function isEncryptedBackup(value: unknown): value is EncryptedBackup {
  if (!value || typeof value !== 'object') return false;
  const box = value as { magic?: unknown; version?: unknown };
  return box.version === BACKUP_VERSION && (box.magic === BACKUP_MAGIC || box.magic === LEGACY_BACKUP_MAGIC);
}

export interface EncryptOptions {
  iterations?: number;
  salt?: Uint8Array;
  iv?: Uint8Array;
}

export async function encryptBackup(plaintext: string, password: string, options: EncryptOptions = {}): Promise<EncryptedBackup> {
  if (typeof password !== 'string' || password.length === 0) throw new BackupError('La contraseña no puede estar vacía', 'BAD_FORMAT');
  const salt = options.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const iv = options.iv ?? crypto.getRandomValues(new Uint8Array(12));
  const iterations = options.iterations ?? PBKDF2_ITERATIONS;
  const key = await deriveKey(password, salt, iterations);
  const cipher = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(AAD), tagLength: 128 }, key, encoder.encode(plaintext));
  return {
    magic: BACKUP_MAGIC,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toB64(salt) },
    cipher: { name: 'AES-GCM', iv: toB64(iv) },
    data: toB64(new Uint8Array(cipher)),
  };
}

export async function decryptBackup(box: unknown, password: string): Promise<string> {
  if (typeof password !== 'string' || password.length === 0) throw new BackupError('Ingresa la contraseña del respaldo', 'BAD_FORMAT');
  const b = box as Partial<EncryptedBackup> | null;
  if (!b || (b.magic !== BACKUP_MAGIC && b.magic !== LEGACY_BACKUP_MAGIC) || b.version !== BACKUP_VERSION) {
    throw new BackupError('El archivo no es un respaldo de caja.sh válido', 'BAD_FORMAT');
  }
  if (b.kdf?.name !== 'PBKDF2' || b.kdf?.hash !== 'SHA-256' || b.cipher?.name !== 'AES-GCM') {
    throw new BackupError('Parámetros criptográficos no soportados', 'BAD_FORMAT');
  }
  if (!Number.isSafeInteger(b.kdf.iterations) || b.kdf.iterations < 1 || b.kdf.iterations > 2000000 || typeof b.kdf.salt !== 'string' || typeof b.cipher.iv !== 'string' || typeof b.data !== 'string') {
    throw new BackupError('El respaldo está corrupto (parámetros incompletos)', 'BAD_FORMAT');
  }
  let salt: Uint8Array;
  let iv: Uint8Array;
  let data: Uint8Array;
  try {
    salt = fromB64(b.kdf.salt);
    iv = fromB64(b.cipher.iv);
    data = fromB64(b.data);
  } catch {
    throw new BackupError('El respaldo está corrupto (datos no codificados en base64)', 'BAD_FORMAT');
  }
  if (salt.length < 8 || iv.length !== 12 || data.length === 0) {
    throw new BackupError('El respaldo está corrupto (parámetros con longitud inválida)', 'BAD_FORMAT');
  }
  const key = await deriveKey(password, salt, b.kdf.iterations);
  try {
    const aad = b.magic === LEGACY_BACKUP_MAGIC ? LEGACY_BACKUP_AAD : AAD;
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(aad), tagLength: 128 }, key, data);
    return decoder.decode(plain);
  } catch {
    // GCM falla de forma genérica tanto con contraseña incorrecta como con datos alterados.
    throw new BackupError('Contraseña incorrecta o respaldo alterado', 'WRONG_PASSWORD');
  }
}
