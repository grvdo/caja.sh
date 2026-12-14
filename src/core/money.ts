// Dinero = centavos enteros exactos. Nada en este proyecto opera montos en punto flotante.

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

const AMOUNT_RE = /^-?\d+(\.\d{1,2})?$/;
const MAX_SAFE_CENTS = BigInt(Number.MAX_SAFE_INTEGER);

/**
 * Convierte un monto decimal (string con punto o coma, o number) a centavos
 * enteros exactos. Rechaza formatos ambiguos y más de 2 decimales.
 */
export function parseAmountToCents(input: string | number): number {
  let text: string;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new MoneyError(`Monto inválido: ${input}`);
    const cents = Math.round(input * 100);
    if (!Number.isSafeInteger(cents)) throw new MoneyError(`El monto excede el máximo soportado: ${input}`);
    return cents;
  } else {
    text = input.trim().replace(',', '.');
  }
  if (text === '' || !AMOUNT_RE.test(text)) {
    throw new MoneyError(`Formato de monto inválido: "${input}". Usa hasta 2 decimales, p. ej. 1234.56`);
  }
  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  const [intPart, decPart = ''] = unsigned.split('.');
  const cents = BigInt(intPart) * 100n + BigInt((decPart + '00').slice(0, 2));
  if (cents > MAX_SAFE_CENTS) throw new MoneyError(`El monto excede el máximo soportado: ${input}`);
  const result = Number(cents);
  return negative ? -result : result;
}

/** Exige un entero exacto de centavos; devuelve el mismo valor tipado. */
export function assertCents(value: number, label = 'el monto'): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new MoneyError(`${label} debe ser un entero exacto de centavos (recibido: ${String(value)})`);
  }
  return value;
}

/** Suma centavos verificando cada sumando. */
export function sumCents(values: readonly number[]): number {
  let total = 0;
  for (const value of values) {
    total += assertCents(value);
    assertCents(total, 'la suma');
  }
  return total;
}

/** Centavos → string decimal con punto ("123456" → "1234.56"). Para CSV/serialización. */
export function centsToDecimal(cents: number): string {
  assertCents(cents);
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Centavos → moneda formateada ("123456", 'USD' → "$1,234.56"). */
export function formatCents(cents: number, currency = 'USD', locale = 'es-MX'): string {
  assertCents(cents);
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}
