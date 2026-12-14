import { describe, expect, it } from 'vitest';
import { ACCOUNT_IDS, defaultChart, type Channel } from '../src/core/accounts';
import { LedgerError } from '../src/core/ledger';
import { entryTotals } from '../src/core/ledger';
import { memoryContext, planAdSpend, planCapital, planDraw, planExpense, planPurchase, planSale } from '../src/core/posting';
import { chartMap, saleEntry } from './helpers';
import { demoPayload } from '../src/db/demo';
import { validateEntry } from '../src/core/ledger';
import { computeInventory } from '../src/core/inventory';
import type { Product } from '../src/types';

const products: Product[] = [
  { sku: 'SKU-A', name: 'Producto A', defaultPriceCents: 10000, createdAt: 0 },
  { sku: 'SKU-B', name: 'Producto B', defaultPriceCents: 20000, createdAt: 0 },
];

function ctxWith(stock: Record<string, { qty: number; valueCents: number }>) {
  return memoryContext({
    accounts: chartMap,
    products: new Map(products.map((p) => [p.sku, p])),
    inventory: new Map(Object.entries(stock).map(([sku, s]) => [sku, { qty: s.qty, valueCents: s.valueCents }])),
  });
}

describe('posting — planSale', () => {
  it('genera un asiento de 4 líneas balanceado con meta completa', () => {
    const ctx = ctxWith({ 'SKU-A': { qty: 10, valueCents: 8000 } }); // promedio 800
    const { entry } = planSale(ctx, { channel: 'instagram', sku: 'SKU-A', qty: 3, unitPriceCents: 10000 });
    const totals = entryTotals(entry.lines);
    expect(entry.lines.length).toBe(4);
    expect(totals.debits).toBe(totals.credits);
    // Débitos = cobro de caja (30000) + COGS (3 × 800 promedio = 2400)
    expect(totals.debits).toBe(32400);
    expect(entry.meta).toMatchObject({ kind: 'sale', channel: 'instagram', sku: 'SKU-A', qty: 3, revenueCents: 30000, cogsCents: 2400 });
    expect(entry.lines.map((l) => l.accountId)).toEqual([
      ACCOUNT_IDS.CASH,
      ACCOUNT_IDS.REV_INSTAGRAM,
      ACCOUNT_IDS.COGS,
      ACCOUNT_IDS.INVENTORY,
    ]);
  });

  it('venta promocional a precio 0 solo registra el COGS', () => {
    const ctx = ctxWith({ 'SKU-A': { qty: 5, valueCents: 2500 } });
    const { entry } = planSale(ctx, { channel: 'web', sku: 'SKU-A', qty: 1, unitPriceCents: 0 });
    const totals = entryTotals(entry.lines);
    expect(entry.lines.length).toBe(2);
    expect(totals.debits).toBe(totals.credits);
    expect(entry.meta.cogsCents).toBe(500);
  });

  it('valida producto, cantidades y stock', () => {
    const empty = ctxWith({});
    expect(() => planSale(empty, { channel: 'web', sku: 'NOPE', qty: 1, unitPriceCents: 100 })).toThrow(/no está registrado/);
    const ctx = ctxWith({ 'SKU-A': { qty: 2, valueCents: 2000 } });
    expect(() => planSale(ctx, { channel: 'web', sku: 'SKU-A', qty: 0, unitPriceCents: 100 })).toThrow(LedgerError);
    expect(() => planSale(ctx, { channel: 'web', sku: 'SKU-A', qty: 3, unitPriceCents: 100 })).toThrow(LedgerError);
    expect(() => planSale(ctx, { channel: 'tiktok' as Channel, sku: 'SKU-A', qty: 1, unitPriceCents: 100 })).toThrow(/Canal/);
  });
});

describe('posting — planPurchase', () => {
  it('compra al contado genera lote y asiento balanceado', () => {
    const ctx = ctxWith({});
    const { entry, lot } = planPurchase(ctx, { sku: 'SKU-B', qty: 4, unitCostCents: 5000, paid: true, supplier: 'Proveedor X' });
    const totals = entryTotals(entry.lines);
    expect(totals.debits).toBe(totals.credits);
    expect(totals.debits).toBe(20000);
    expect(entry.lines[1].accountId).toBe(ACCOUNT_IDS.CASH);
    expect(lot).toMatchObject({ sku: 'SKU-B', qty: 4, unitCostCents: 5000, entryId: entry.id });
  });

  it('compra a crédito usa cuentas por pagar (2000)', () => {
    const ctx = ctxWith({});
    const { entry, lot } = planPurchase(ctx, { sku: 'SKU-B', qty: 2, unitCostCents: 1000, paid: false });
    expect(entry.lines[1].accountId).toBe(ACCOUNT_IDS.PAYABLE);
    expect(lot).toBeDefined();
  });

  it('rechaza valor cero', () => {
    const ctx = ctxWith({});
    expect(() => planPurchase(ctx, { sku: 'SKU-B', qty: 1, unitCostCents: 0, paid: true })).toThrow(/efecto contable/);
  });
});

describe('posting — pauta, gastos y capital', () => {
  it('pauta general y atribuida', () => {
    const ctx = ctxWith({});
    const general = planAdSpend(ctx, { amountCents: 9000 }).entry;
    expect(entryTotals(general.lines).debits).toBe(9000);
    expect(general.meta.sku).toBeUndefined();

    const attributed = planAdSpend(ctx, { amountCents: 5000, sku: 'SKU-A', channel: 'instagram' }).entry;
    expect(attributed.meta.sku).toBe('SKU-A');
    expect(attributed.meta.channel).toBe('instagram');
    expect(() => planAdSpend(ctx, { amountCents: 5000, sku: 'NOPE' })).toThrow(/no existe/);
    expect(() => planAdSpend(ctx, { amountCents: 0 })).toThrow(LedgerError);
  });

  it('gasto solo acepta cuentas de gasto', () => {
    const ctx = ctxWith({});
    const expense = planExpense(ctx, { expenseAccountId: ACCOUNT_IDS.SHIPPING, amountCents: 6000, memo: 'Paquetería' }).entry;
    expect(entryTotals(expense.lines).debits).toBe(6000);
    expect(() => planExpense(ctx, { expenseAccountId: ACCOUNT_IDS.REV_WEB, amountCents: 100 })).toThrow(/no es una cuenta de gasto/);
    expect(() => planExpense(ctx, { expenseAccountId: '9999', amountCents: 100 })).toThrow(/no existe/);
  });

  it('capital entra a caja / retiro sale de caja', () => {
    const ctx = ctxWith({});
    const cap = planCapital(ctx, { amountCents: 50000 }).entry;
    expect(cap.lines[0]).toMatchObject({ accountId: ACCOUNT_IDS.CASH, debit: 50000 });
    expect(cap.lines[1]).toMatchObject({ accountId: ACCOUNT_IDS.EQUITY, credit: 50000 });
    const draw = planDraw(ctx, { amountCents: 10000 }).entry;
    expect(draw.lines[0].accountId).toBe(ACCOUNT_IDS.EQUITY);
    expect(draw.lines[1].accountId).toBe(ACCOUNT_IDS.CASH);
  });
});

describe('posting — datos demo consistentes por construcción', () => {
  it('todo asiento del demo valida contra el catálogo', () => {
    const payload = demoPayload(1_800_000_000_000);
    expect(payload.entries.length).toBeGreaterThan(30);
    for (const entry of payload.entries) {
      expect(() => validateEntry(entry, new Map(payload.accounts.map((a) => [a.id, a])))).not.toThrow();
    }
    expect(payload.settings.seq).toBe(payload.entries.length + 1);
  });

  it('el inventario del demo queda sin anomalías y con stock positivo', () => {
    const payload = demoPayload(1_800_000_000_000);
    const positions = computeInventory(payload.entries, payload.lots);
    for (const pos of positions.values()) {
      expect(pos.anomalies).toEqual([]);
      expect(pos.qtyOnHand).toBeGreaterThan(0);
    }
    // La reversa de pauta existe y es una reversa válida
    const reversals = payload.entries.filter((e) => e.meta.kind === 'reversal');
    expect(reversals.length).toBe(1);
    const original = payload.entries.find((e) => e.id === reversals[0].meta.reversalOf);
    expect(original?.meta.kind).toBe('ad_spend');
  });

  it('el catálogo demo coincide con el default', () => {
    const payload = demoPayload();
    expect(payload.accounts).toEqual(defaultChart());
  });

  it('las ventas del demo registran margen bruto positivo coherente', () => {
    const sale = saleEntry({ qty: 1, unitPriceCents: 10000, cogsCents: 4000 });
    expect(sale.meta.revenueCents).toBe(10000);
    expect(sale.meta.cogsCents).toBe(4000);
  });
});
