import { describe, expect, it } from 'vitest';
import { LEGACY_BACKUP_AAD, LEGACY_BACKUP_MAGIC } from '../src/db/legacyCompatibility';
import { BACKUP_MAGIC, BackupError, decryptBackup, encryptBackup, PBKDF2_ITERATIONS, BACKUP_VERSION } from '../src/core/crypto';

const PASSWORD = 'corr3cta-Candado#2026';
const FAST = { iterations: 1000 };
const SALT = new Uint8Array(16).fill(7);
const IV = new Uint8Array(12).fill(3);

function flipB64Byte(b64: string): string {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  bytes[0] = bytes[0] ^ 0x01;
  return btoa(String.fromCharCode(...bytes));
}

describe('crypto — ciclo completo de respaldos cifrados', () => {
  it('cifra y descifra texto con unicode y JSON', async () => {
    const payload = JSON.stringify({ app: 'caja.sh', memo: 'Ñoño ✓ 中文 🧾', cents: 123456 });
    const box = await encryptBackup(payload, PASSWORD, FAST);
    const roundtrip = await decryptBackup(box, PASSWORD);
    expect(roundtrip).toBe(payload);
  });

  it('usa el formato documentado (magic, versión, PBKDF2-SHA256, AES-GCM)', async () => {
    const box = await encryptBackup('hola', PASSWORD, FAST);
    expect(box.magic).toBe(BACKUP_MAGIC);
    expect(box.version).toBe(1);
    expect(box.kdf.name).toBe('PBKDF2');
    expect(box.kdf.hash).toBe('SHA-256');
    expect(box.cipher.name).toBe('AES-GCM');
    expect(atob(box.kdf.salt)).toHaveLength(16);
    expect(atob(box.cipher.iv)).toHaveLength(12);
  });

  it('por defecto usa 600,000 iteraciones', async () => {
    const box = await encryptBackup('hola', PASSWORD);
    expect(box.kdf.iterations).toBe(PBKDF2_ITERATIONS);
  }, 20_000);

  it('es determinista con sal e IV fijos y sensible a la sal', async () => {
    const a = await encryptBackup('mismo texto', PASSWORD, { ...FAST, salt: SALT, iv: IV });
    const b = await encryptBackup('mismo texto', PASSWORD, { ...FAST, salt: SALT, iv: IV });
    expect(a.data).toBe(b.data);
    const otherSalt = await encryptBackup('mismo texto', PASSWORD, { ...FAST, salt: new Uint8Array(16).fill(9), iv: IV });
    expect(otherSalt.data).not.toBe(a.data);
  });

  it('rechaza contraseña incorrecta', async () => {
    const box = await encryptBackup('secreto', PASSWORD, FAST);
    await expect(decryptBackup(box, 'incorrecta')).rejects.toMatchObject({ name: 'BackupError', code: 'WRONG_PASSWORD' });
    await expect(decryptBackup(box, '')).rejects.toMatchObject({ code: 'BAD_FORMAT' });
  });

  it('detecta datos alterados (autenticidad GCM)', async () => {
    const box = await encryptBackup('secreto', PASSWORD, FAST);
    const tampered = { ...box, data: flipB64Byte(box.data) };
    await expect(decryptBackup(tampered, PASSWORD)).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
  });

  it('detecta encabezado alterado (AAD vinculado) y formato inválido', async () => {
    const box = await encryptBackup('secreto', PASSWORD, FAST);
    await expect(decryptBackup({ ...box, version: 2 }, PASSWORD)).rejects.toMatchObject({ code: 'BAD_FORMAT' });
    await expect(decryptBackup({ ...box, magic: 'OTRO' }, PASSWORD)).rejects.toMatchObject({ code: 'BAD_FORMAT' });
    await expect(decryptBackup({ hola: 1 }, PASSWORD)).rejects.toBeInstanceOf(BackupError);
    await expect(decryptBackup(null, PASSWORD)).rejects.toBeInstanceOf(BackupError);
  });

  it('resiste contraseñas distintas con sal aleatoria por respaldo', async () => {
    const boxA = await encryptBackup('a', PASSWORD, FAST);
    const boxB = await encryptBackup('b', PASSWORD, FAST);
    expect(boxA.kdf.salt).not.toBe(boxB.kdf.salt);
    await expect(decryptBackup(boxA, PASSWORD)).resolves.toBe('a');
    await expect(decryptBackup(boxB, PASSWORD)).resolves.toBe('b');
  });
  it('reads older encrypted backups and writes only the current header', async () => {
    const iterations=FAST.iterations??1200, subtle=globalThis.crypto.subtle;
    const base=await subtle.importKey('raw',new TextEncoder().encode(PASSWORD.normalize('NFKC')),'PBKDF2',false,['deriveKey']);
    const key=await subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:SALT,iterations},base,{name:'AES-GCM',length:256},false,['encrypt']);
    const cipher=await subtle.encrypt({name:'AES-GCM',iv:IV,additionalData:new TextEncoder().encode(LEGACY_BACKUP_AAD),tagLength:128},key,new TextEncoder().encode('legacy payload'));
    const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b));
    const box={magic:LEGACY_BACKUP_MAGIC,version:BACKUP_VERSION,createdAt:new Date(0).toISOString(),kdf:{name:'PBKDF2',hash:'SHA-256',iterations,salt:b64(SALT)},cipher:{name:'AES-GCM',iv:b64(IV)},data:b64(new Uint8Array(cipher))};
    await expect(decryptBackup(box,PASSWORD)).resolves.toBe('legacy payload');expect((await encryptBackup('new',PASSWORD,FAST)).magic).toBe(BACKUP_MAGIC);
  });

});
