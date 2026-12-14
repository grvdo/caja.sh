// Núcleo de partida doble: asientos inmutables, validación Débito == Crédito,
// balances, estado de resultados, balance de comprobación y reversas.

import { assertCents, sumCents } from './money';
import { isValidISODate } from './dates';

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'cogs' | 'expense';
export type EntryKind = 'sale' | 'purchase' | 'ad_spend' | 'expense' | 'capital' | 'draw' | 'reversal';

export interface Account {
  id: string;
  code: string;
  name: string;
  type: AccountType;
}

export interface LedgerLine {
  readonly accountId: string;
  readonly debit: number;
  readonly credit: number;
  readonly memo?: string;
}

export interface EntryMeta {
  kind: EntryKind;
  seq?: number;
  channel?: string;
  sku?: string;
  qty?: number;
  unitPriceCents?: number;
  unitCostCents?: number;
  revenueCents?: number;
  cogsCents?: number;
  amountCents?: number;
  expenseAccountId?: string;
  /** id del asiento revertido (solo en kind='reversal'). */
  reversalOf?: string;
  /** kind del asiento original (solo en kind='reversal'). */
  reversalKind?: EntryKind;
}

export interface JournalEntry {
  readonly id: string;
  readonly date: string; // YYYY-MM-DD local
  readonly memo: string;
  readonly lines: readonly LedgerLine[];
  readonly meta: EntryMeta;
  readonly createdAt: number;
}

export class LedgerError extends Error {
  constructor(
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'LedgerError';
  }
}

export const DEBIT_NORMAL_TYPES: readonly AccountType[] = ['asset', 'cogs', 'expense'];
export const isDebitNormal = (type: AccountType): boolean => DEBIT_NORMAL_TYPES.includes(type);

// ---------------------------------------------------------------------------
// Construcción y validación
// ---------------------------------------------------------------------------

export interface LineInput {
  accountId: string;
  debit?: number;
  credit?: number;
  memo?: string;
}

export function normalizeLine(input: LineInput): LedgerLine {
  const debit = input.debit ?? 0;
  const credit = input.credit ?? 0;
  assertCents(debit, 'el débito de la línea');
  assertCents(credit, 'el crédito de la línea');
  if (debit < 0 || credit < 0) throw new LedgerError('Ninguna línea puede tener montos negativos');
  if (debit > 0 && credit > 0) {
    throw new LedgerError(`La línea de la cuenta ${input.accountId} no puede llevar débito y crédito a la vez`);
  }
  if (!input.accountId) throw new LedgerError('Cada línea debe indicar una cuenta');
  return Object.freeze({
    accountId: input.accountId,
    debit,
    credit,
    ...(input.memo !== undefined ? { memo: input.memo } : {}),
  });
}

export interface BuildEntryInput {
  id: string;
  date: string;
  memo: string;
  createdAt: number;
  meta: EntryMeta;
  lines: readonly LineInput[];
  /** Catálogo para validar existencia de cuentas; opcional (las reversas lo omiten). */
  accounts?: ReadonlyMap<string, Account>;
}

export function buildEntry(input: BuildEntryInput): JournalEntry {
  if (!input.id) throw new LedgerError('El asiento requiere un id único');
  if (!isValidISODate(input.date)) {
    throw new LedgerError(`Fecha inválida "${input.date}": se espera formato YYYY-MM-DD`);
  }
  if (input.accounts) {
    const unknown = [...new Set(input.lines.filter((l) => !input.accounts!.has(l.accountId)).map((l) => l.accountId))];
    if (unknown.length > 0) throw new LedgerError(`Cuentas no registradas en el catálogo: ${unknown.join(', ')}`);
  }
  const lines = Object.freeze(input.lines.map(normalizeLine));
  assertBalanced(lines);
  return Object.freeze({
    id: input.id,
    date: input.date,
    memo: input.memo.trim() || '(sin descripción)',
    lines,
    meta: Object.freeze({ ...input.meta }),
    createdAt: input.createdAt,
  });
}

export function entryTotals(lines: readonly LedgerLine[]): { debits: number; credits: number } {
  return { debits: sumCents(lines.map((l) => l.debit)), credits: sumCents(lines.map((l) => l.credit)) };
}

/** Regla de oro: Σ débitos == Σ créditos, con al menos 2 líneas y total > 0. */
export function assertBalanced(lines: readonly LedgerLine[]): { debits: number; credits: number } {
  if (lines.length < 2) throw new LedgerError('Un asiento requiere al menos 2 líneas (partida doble)');
  const { debits, credits } = entryTotals(lines);
  if (debits !== credits) {
    throw new LedgerError(
      `Asiento desbalanceado: débitos (${debits}) ≠ créditos (${credits}). Diferencia: ${debits - credits}`,
      { debits, credits },
    );
  }
  if (debits === 0) throw new LedgerError('Un asiento no puede tener total 0');
  return { debits, credits };
}

/** Re-valida un asiento (p. ej. al importar un respaldo). Lanza si algo no cumple. */
export function validateEntry(entry: JournalEntry, accounts?: ReadonlyMap<string, Account>): { debits: number; credits: number } {
  if (!entry || typeof entry.id !== 'string' || entry.id === '') throw new LedgerError('Asiento malformado: falta el id');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date ?? '')) throw new LedgerError(`Asiento ${entry.id}: fecha inválida`);
  if (typeof entry.createdAt !== 'number' || !Number.isFinite(entry.createdAt)) {
    throw new LedgerError(`Asiento ${entry.id}: createdAt inválido`);
  }
  if (!entry.meta || typeof entry.meta.kind !== 'string') throw new LedgerError(`Asiento ${entry.id}: meta.kind inválido`);
  if (!Array.isArray(entry.lines) || entry.lines.length < 2) {
    throw new LedgerError(`Asiento ${entry.id}: requiere al menos 2 líneas`);
  }
  const lines = entry.lines.map(normalizeLine);
  if (accounts) {
    const unknown = [...new Set(lines.filter((l) => !accounts.has(l.accountId)).map((l) => l.accountId))];
    if (unknown.length > 0) throw new LedgerError(`Asiento ${entry.id}: cuentas inexistentes ${unknown.join(', ')}`);
  }
  return assertBalanced(lines);
}

// ---------------------------------------------------------------------------
// Reversas
// ---------------------------------------------------------------------------

export const isReversal = (e: JournalEntry): boolean => e.meta.kind === 'reversal';

/** kind "efectivo": una reversa actúa como el tipo de su asiento original, con signo -1. */
export const effectiveKind = (e: JournalEntry): EntryKind => (isReversal(e) ? (e.meta.reversalKind ?? 'reversal') : e.meta.kind);

/** +1 asiento normal, −1 reversa (para agregaciones por meta). */
export const signed = (e: JournalEntry): number => (isReversal(e) ? -1 : 1);

export function reversedIds(entries: readonly JournalEntry[]): Set<string> {
  return new Set(entries.filter(isReversal).map((e) => e.meta.reversalOf!).filter(Boolean));
}

export function findReversal(entries: readonly JournalEntry[], entryId: string): JournalEntry | undefined {
  return entries.find((e) => e.meta.reversalOf === entryId);
}

/** Genera el contra-asiento espejo de `original` (no lo muta). */
export function reverseEntry(
  original: JournalEntry,
  replacement: { id: string; date?: string; createdAt: number; seq?: number },
): JournalEntry {
  const lines = original.lines.map((l) => ({ accountId: l.accountId, debit: l.credit, credit: l.debit, memo: l.memo }));
  return buildEntry({
    id: replacement.id,
    date: replacement.date ?? original.date,
    memo: `Reversión de: ${original.memo}`,
    createdAt: replacement.createdAt,
    meta: {
      kind: 'reversal',
      seq: replacement.seq,
      reversalOf: original.id,
      reversalKind: original.meta.kind,
      channel: original.meta.channel,
      sku: original.meta.sku,
      qty: original.meta.qty,
      unitPriceCents: original.meta.unitPriceCents,
      unitCostCents: original.meta.unitCostCents,
      revenueCents: original.meta.revenueCents,
      cogsCents: original.meta.cogsCents,
      amountCents: original.meta.amountCents,
    },
    lines,
  });
}

// ---------------------------------------------------------------------------
// Balances y reportes
// ---------------------------------------------------------------------------

export interface AccountBalance {
  account: Account;
  debits: number;
  credits: number;
  /** Saldo en su naturaleza: positivo = saldo normal (deudor o acreedor según el tipo). */
  balance: number;
}

export function computeBalances(entries: readonly JournalEntry[], accounts: readonly Account[]): AccountBalance[] {
  const map = new Map<string, AccountBalance>(
    accounts.map((a): [string, AccountBalance] => [a.id, { account: a, debits: 0, credits: 0, balance: 0 }]),
  );
  for (const entry of entries) {
    for (const line of entry.lines) {
      const row = map.get(line.accountId);
      if (!row) continue; // datos foráneos: la línea se ignora (validateEntry lo impide al importar)
      row.debits += line.debit;
      row.credits += line.credit;
    }
  }
  for (const row of map.values()) {
    row.balance = isDebitNormal(row.account.type) ? row.debits - row.credits : row.credits - row.debits;
  }
  return [...map.values()];
}

export function balanceOf(balances: readonly AccountBalance[], accountId: string): number {
  return balances.find((b) => b.account.id === accountId)?.balance ?? 0;
}

export interface IncomeStatement {
  revenueCents: number;
  cogsCents: number;
  grossProfitCents: number;
  adSpendCents: number;
  otherExpensesCents: number;
  netIncomeCents: number;
  marginPct: number | null;
  revenueByAccount: AccountBalance[];
  cogsByAccount: AccountBalance[];
  expenseByAccount: AccountBalance[];
}

/** Estado de resultados derivado 100% del libro. */
export function incomeStatement(entries: readonly JournalEntry[], accounts: readonly Account[], adsAccountId = '6000'): IncomeStatement {
  const balances = computeBalances(entries, accounts);
  const withMovement = (b: AccountBalance) => b.debits !== 0 || b.credits !== 0;
  const revenueByAccount = balances.filter((b) => b.account.type === 'revenue' && withMovement(b));
  const cogsByAccount = balances.filter((b) => b.account.type === 'cogs' && withMovement(b));
  const expenseByAccount = balances.filter((b) => b.account.type === 'expense' && withMovement(b));

  const revenueCents = revenueByAccount.reduce((s, b) => s + b.balance, 0);
  const cogsCents = cogsByAccount.reduce((s, b) => s + b.balance, 0);
  const totalExpenses = expenseByAccount.reduce((s, b) => s + b.balance, 0);
  const adSpendCents = balanceOf(balances, adsAccountId);
  const otherExpensesCents = totalExpenses - adSpendCents;
  const grossProfitCents = revenueCents - cogsCents;
  const netIncomeCents = grossProfitCents - adSpendCents - otherExpensesCents;
  const marginPct = revenueCents > 0 ? netIncomeCents / revenueCents : null;
  return {
    revenueCents,
    cogsCents,
    grossProfitCents,
    adSpendCents,
    otherExpensesCents,
    netIncomeCents,
    marginPct,
    revenueByAccount,
    cogsByAccount,
    expenseByAccount,
  };
}

export interface TrialRow {
  account: Account;
  debitCents: number;
  creditCents: number;
}

/** Balance de comprobación: Σ debe == Σ haber por construcción. */
export function trialBalance(entries: readonly JournalEntry[], accounts: readonly Account[]): { rows: TrialRow[]; totalDebits: number; totalCredits: number } {
  const rows: TrialRow[] = [];
  for (const b of computeBalances(entries, accounts)) {
    if (b.debits === 0 && b.credits === 0) continue;
    if (isDebitNormal(b.account.type)) {
      rows.push(b.balance >= 0 ? { account: b.account, debitCents: b.balance, creditCents: 0 } : { account: b.account, debitCents: 0, creditCents: -b.balance });
    } else {
      rows.push(b.balance >= 0 ? { account: b.account, debitCents: 0, creditCents: b.balance } : { account: b.account, debitCents: -b.balance, creditCents: 0 });
    }
  }
  return {
    rows,
    totalDebits: sumCents(rows.map((r) => r.debitCents)),
    totalCredits: sumCents(rows.map((r) => r.creditCents)),
  };
}
