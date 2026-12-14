// Utilidades de prueba: catálogo real + constructores de asientos vía buildEntry.

import { defaultChart, ACCOUNT_IDS, type Channel } from '../src/core/accounts';
import { buildEntry, type Account, type JournalEntry, type EntryMeta } from '../src/core/ledger';

export const chart: Account[] = defaultChart();
export const chartMap = new Map(chart.map((a) => [a.id, a]));

let counter = 0;
export function nextId(): string {
  counter += 1;
  return `test_${counter}`;
}

export interface SaleSpec {
  id?: string;
  createdAt?: number;
  date?: string;
  channel?: Channel;
  sku?: string;
  qty: number;
  unitPriceCents: number;
  cogsCents: number;
  memo?: string;
}

/** Asiento de venta estándar (caja + ingreso de canal + COGS + inventario). */
export function saleEntry(spec: SaleSpec): JournalEntry {
  const revenue = spec.qty * spec.unitPriceCents;
  const channel = spec.channel ?? 'whatsapp';
  const revenueAccount =
    channel === 'whatsapp' ? ACCOUNT_IDS.REV_WHATSAPP : channel === 'instagram' ? ACCOUNT_IDS.REV_INSTAGRAM : channel === 'web' ? ACCOUNT_IDS.REV_WEB : ACCOUNT_IDS.REV_DIRECT;
  const lines = [];
  if (revenue > 0) {
    lines.push({ accountId: ACCOUNT_IDS.CASH, debit: revenue });
    lines.push({ accountId: revenueAccount, credit: revenue });
  }
  if (spec.cogsCents > 0) {
    lines.push({ accountId: ACCOUNT_IDS.COGS, debit: spec.cogsCents });
    lines.push({ accountId: ACCOUNT_IDS.INVENTORY, credit: spec.cogsCents });
  }
  const meta: EntryMeta = {
    kind: 'sale',
    seq: 1,
    channel,
    sku: spec.sku ?? 'SKU-X',
    qty: spec.qty,
    unitPriceCents: spec.unitPriceCents,
    revenueCents: revenue,
    cogsCents: spec.cogsCents,
  };
  return buildEntry({
    id: spec.id ?? nextId(),
    date: spec.date ?? '2026-06-10',
    createdAt: spec.createdAt ?? 1_000_000,
    memo: spec.memo ?? 'Venta de prueba',
    meta,
    lines,
    accounts: chartMap,
  });
}

export interface AdSpec {
  id?: string;
  createdAt?: number;
  amountCents: number;
  sku?: string;
  channel?: Channel;
}

export function adEntry(spec: AdSpec): JournalEntry {
  return buildEntry({
    id: spec.id ?? nextId(),
    date: '2026-06-11',
    createdAt: spec.createdAt ?? 2_000_000,
    memo: 'Pauta de prueba',
    meta: { kind: 'ad_spend', seq: 2, amountCents: spec.amountCents, sku: spec.sku, channel: spec.channel },
    lines: [
      { accountId: ACCOUNT_IDS.ADS, debit: spec.amountCents },
      { accountId: ACCOUNT_IDS.CASH, credit: spec.amountCents },
    ],
    accounts: chartMap,
  });
}

export function purchaseEntry(spec: { sku: string; qty: number; unitCostCents: number; createdAt?: number; id?: string }): JournalEntry {
  const value = spec.qty * spec.unitCostCents;
  return buildEntry({
    id: spec.id ?? nextId(),
    date: '2026-06-01',
    createdAt: spec.createdAt ?? 100_000,
    memo: 'Compra de prueba',
    meta: { kind: 'purchase', seq: 0, sku: spec.sku, qty: spec.qty, unitCostCents: spec.unitCostCents },
    lines: [
      { accountId: ACCOUNT_IDS.INVENTORY, debit: value },
      { accountId: ACCOUNT_IDS.CASH, credit: value },
    ],
    accounts: chartMap,
  });
}
