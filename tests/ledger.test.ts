import { describe, expect, it } from 'vitest';
import { ACCOUNT_IDS } from '../src/core/accounts';
import {
  balanceOf,
  buildEntry,
  computeBalances,
  effectiveKind,
  entryTotals,
  incomeStatement,
  isReversal,
  JournalEntry,
  LedgerError,
  normalizeLine,
  reverseEntry,
  reversedIds,
  signed,
  trialBalance,
  validateEntry,
} from '../src/core/ledger';
import { MoneyError } from '../src/core/money';
import { adEntry, chart, chartMap, saleEntry } from './helpers';

const T = (lines: Parameters<typeof buildEntry>[0]['lines'], id = 'e1') =>
  buildEntry({ id, date: '2026-06-10', createdAt: 1000, memo: 'test', meta: { kind: 'expense' }, lines, accounts: chartMap });

describe('ledger — reglas de partida doble', () => {
  it('acepta un asiento balanceado', () => {
    const entry = T([
      { accountId: ACCOUNT_IDS.CASH, debit: 5000 },
      { accountId: ACCOUNT_IDS.OPEX, credit: 5000 },
    ]);
    expect(entryTotals(entry.lines)).toEqual({ debits: 5000, credits: 5000 });
  });

  it('rechaza asientos desbalanceados con la diferencia exacta', () => {
    expect(() =>
      T([
        { accountId: ACCOUNT_IDS.CASH, debit: 5000 },
        { accountId: ACCOUNT_IDS.OPEX, credit: 4900 },
      ]),
    ).toThrow(/Diferencia: 100/);
  });

  it('rechaza asientos de una sola línea', () => {
    expect(() => T([{ accountId: ACCOUNT_IDS.CASH, debit: 100 }])).toThrow(/al menos 2 líneas/);
  });

  it('rechaza líneas con débito y crédito simultáneos', () => {
    expect(() =>
      T([
        { accountId: ACCOUNT_IDS.CASH, debit: 100, credit: 100 },
        { accountId: ACCOUNT_IDS.OPEX, credit: 100 },
      ]),
    ).toThrow(/a la vez/);
  });

  it('rechaza montos no enteros o negativos', () => {
    expect(() =>
      T([
        { accountId: ACCOUNT_IDS.CASH, debit: 100.5 },
        { accountId: ACCOUNT_IDS.OPEX, credit: 100.5 },
      ]),
    ).toThrow(MoneyError);
    expect(() =>
      T([
        { accountId: ACCOUNT_IDS.CASH, debit: -100 },
        { accountId: ACCOUNT_IDS.OPEX, credit: -100 },
      ]),
    ).toThrow(/negativos/);
  });

  it('rechaza total cero y cuentas inexistentes', () => {
    expect(() =>
      T([
        { accountId: ACCOUNT_IDS.CASH, debit: 0 },
        { accountId: ACCOUNT_IDS.OPEX, credit: 0 },
      ]),
    ).toThrow(/total 0/);
    expect(() =>
      T([
        { accountId: '9999', debit: 100 },
        { accountId: ACCOUNT_IDS.CASH, credit: 100 },
      ]),
    ).toThrow(/no registradas/);
  });

  it('rechaza fechas inválidas', () => {
    expect(() =>
      buildEntry({
        id: 'x',
        date: '10/06/2026',
        createdAt: 1,
        memo: '',
        meta: { kind: 'expense' },
        lines: [
          { accountId: ACCOUNT_IDS.CASH, debit: 1 },
          { accountId: ACCOUNT_IDS.OPEX, credit: 1 },
        ],
      }),
    ).toThrow(/Fecha inválida/);
  });

  it('normaliza líneas: solo un lado', () => {
    expect(normalizeLine({ accountId: '1000', debit: 5 })).toEqual({ accountId: '1000', debit: 5, credit: 0 });
    expect(normalizeLine({ accountId: '1000' })).toEqual({ accountId: '1000', debit: 0, credit: 0 });
  });
});

describe('ledger — inmutabilidad', () => {
  it('congela el asiento y sus líneas', () => {
    const entry = saleEntry({ qty: 2, unitPriceCents: 10000, cogsCents: 7000 });
    expect(Object.isFrozen(entry)).toBe(true);
    expect(Object.isFrozen(entry.lines)).toBe(true);
    expect(Object.isFrozen(entry.lines[0])).toBe(true);
    expect(Object.isFrozen(entry.meta)).toBe(true);
    expect(() => (entry.lines as unknown as unknown[]).push({})).toThrow(TypeError);
  });
});

describe('ledger — balances y reportes', () => {
  const sale = saleEntry({ qty: 2, unitPriceCents: 10000, cogsCents: 7000, channel: 'instagram' }); // +20000 caja, ingreso 20000, cogs 7000
  const purchase = buildEntry({
    id: 'p1',
    date: '2026-06-02',
    createdAt: 500,
    memo: 'compra',
    meta: { kind: 'purchase' },
    lines: [
      { accountId: ACCOUNT_IDS.INVENTORY, debit: 9000 },
      { accountId: ACCOUNT_IDS.CASH, credit: 9000 },
    ],
    accounts: chartMap,
  });
  const ad = adEntry({ amountCents: 3000 });
  const capital = buildEntry({
    id: 'c1',
    date: '2026-06-01',
    createdAt: 100,
    memo: 'aporte',
    meta: { kind: 'capital' },
    lines: [
      { accountId: ACCOUNT_IDS.CASH, debit: 50000 },
      { accountId: ACCOUNT_IDS.EQUITY, credit: 50000 },
    ],
    accounts: chartMap,
  });
  const entries = [capital, purchase, sale, ad];

  it('calcula saldos en su naturaleza', () => {
    const balances = computeBalances(entries, chart);
    expect(balanceOf(balances, ACCOUNT_IDS.CASH)).toBe(50000 - 9000 + 20000 - 3000);
    expect(balanceOf(balances, ACCOUNT_IDS.INVENTORY)).toBe(9000 - 7000);
    expect(balanceOf(balances, ACCOUNT_IDS.EQUITY)).toBe(50000); // acreedora
    expect(balanceOf(balances, ACCOUNT_IDS.REV_INSTAGRAM)).toBe(20000);
    expect(balanceOf(balances, ACCOUNT_IDS.ADS)).toBe(3000);
  });

  it('balance de comprobación cuadra', () => {
    const t = trialBalance(entries, chart);
    expect(t.totalDebits).toBe(t.totalCredits);
    expect(t.totalDebits).toBeGreaterThan(0);
  });

  it('estado de resultados: ingresos − COGS − pauta', () => {
    const income = incomeStatement(entries, chart, ACCOUNT_IDS.ADS);
    expect(income.revenueCents).toBe(20000);
    expect(income.cogsCents).toBe(7000);
    expect(income.adSpendCents).toBe(3000);
    expect(income.otherExpensesCents).toBe(0);
    expect(income.grossProfitCents).toBe(13000);
    expect(income.netIncomeCents).toBe(10000);
    expect(income.marginPct).toBeCloseTo(0.5, 10);
  });
});

describe('ledger — reversas', () => {
  it('la reversa cancela el efecto del asiento original', () => {
    const sale = saleEntry({ qty: 1, unitPriceCents: 5000, cogsCents: 3000 });
    const reversal = reverseEntry(sale, { id: 'rev1', createdAt: 999999 });
    expect(isReversal(reversal)).toBe(true);
    expect(effectiveKind(reversal)).toBe('sale');
    expect(signed(reversal)).toBe(-1);
    expect(reversedIds([sale, reversal])).toEqual(new Set([sale.id]));

    const balances = computeBalances([sale, reversal], chart);
    expect(balanceOf(balances, ACCOUNT_IDS.CASH)).toBe(0);
    expect(balanceOf(balances, ACCOUNT_IDS.REV_WHATSAPP)).toBe(0);
    expect(balanceOf(balances, ACCOUNT_IDS.COGS)).toBe(0);
    expect(balanceOf(balances, ACCOUNT_IDS.INVENTORY)).toBe(0);
  });

  it('reversa de una pauta mantiene débito == crédito', () => {
    const ad = adEntry({ amountCents: 8000 });
    const reversal = reverseEntry(ad, { id: 'rev2', createdAt: 1000 });
    const totals = entryTotals(reversal.lines);
    expect(totals.debits).toBe(totals.credits);
    expect(totals.debits).toBe(8000);
  });

  it('validateEntry detecta asientos importados corruptos', () => {
    const broken = {
      id: 'bad',
      date: '2026-06-10',
      memo: 'x',
      createdAt: 1,
      meta: { kind: 'sale' },
      lines: [
        { accountId: ACCOUNT_IDS.CASH, debit: 100 },
        { accountId: ACCOUNT_IDS.REV_WHATSAPP, credit: 90 },
      ],
    } as unknown as JournalEntry;
    expect(() => validateEntry(broken, chartMap)).toThrow(/Diferencia: 10/);
  });
});
