// Fechas de documento en formato local YYYY-MM-DD (sin zona horaria de por medio).

const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(n: number): string { return String(n).padStart(2, '0'); }

/** Comprueba tanto la forma ISO como la existencia real de la fecha gregoriana. */
export function isValidISODate(iso: string): boolean {
  const match = ISO_DATE_RE.exec(iso);
  if (!match) return false;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}
function requireISODate(iso: string): void {
  if (!isValidISODate(iso)) throw new RangeError(`Fecha ISO inválida: "${iso}"`);
}

/** Fecha local de hoy (o de un Date dado) como YYYY-MM-DD. */
export function todayISO(d = new Date()): string {
  if (Number.isNaN(d.getTime())) throw new RangeError('Fecha inválida');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Primer y último día del mes de la fecha ISO dada. */
export function monthRange(iso: string): { from: string; to: string } {
  requireISODate(iso);
  const year = Number(iso.slice(0, 4)), month = Number(iso.slice(5, 7));
  const lastDay = new Date(year, month, 0).getDate();
  return { from: `${iso.slice(0, 7)}-01`, to: `${iso.slice(0, 7)}-${pad(lastDay)}` };
}

/** Suma (o resta) días sin depender de cambios de horario local. */
export function isoAddDays(iso: string, days: number): string {
  requireISODate(iso);
  if (!Number.isSafeInteger(days)) throw new RangeError('Los días deben ser un entero seguro');
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day + days);
  const result = `${String(date.getUTCFullYear()).padStart(4, '0')}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  requireISODate(result);
  return result;
}

/** "2026-12-13" → "13 dic 2026". */
export function formatISOLong(iso: string): string {
  requireISODate(iso);
  const [year, month, day] = iso.split('-');
  return `${Number(day)} ${MONTHS_SHORT[Number(month) - 1]} ${year}`;
}
