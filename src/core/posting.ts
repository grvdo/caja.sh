// Planners puros: convierten operaciones del negocio en asientos balanceados
// (+ lotes de inventario) SIN tocar almacenamiento. La capa db los ejecuta
// dentro de una transacción.

import { ACCOUNT_IDS, CHANNEL_LABELS, REVENUE_ACCOUNT_BY_CHANNEL, isChannel, type Channel } from './accounts';
import { applyPurchase, applySale, EMPTY_INVENTORY, type InventoryLot, type InventoryState } from './inventory';
import { buildEntry, LedgerError, type Account, type JournalEntry } from './ledger';
import { assertCents } from './money';
import type { Product } from '../types';

export interface PostingContext {
  accounts: ReadonlyMap<string, Account>;
  products: ReadonlyMap<string, Product>;
  /** Estado de inventario vigente por SKU (derivado del libro). */
  inventoryOf: (sku: string) => InventoryState;
  newId: () => string;
  /** Siguiente consecutivo de asiento. */
  seq: number;
  /** Hoy en YYYY-MM-DD local. */
  today: string;
  /** Epoch ms del momento del registro. */
  now: number;
}

export interface PlannedPost {
  entry: JournalEntry;
  lot?: InventoryLot;
}

function requireProduct(ctx: PostingContext, sku: string): Product {
  const product = ctx.products.get(sku);
  if (!product) throw new LedgerError(`El producto "${sku}" no está registrado. Créalo primero en Inventario.`);
  return product;
}

function requirePositiveInt(qty: number, label: string): void {
  if (!Number.isSafeInteger(qty) || qty <= 0) throw new LedgerError(`${label} debe ser un entero mayor que cero`);
}

// ---------------------------------------------------------------------------
// Venta por canal
// ---------------------------------------------------------------------------

export interface SaleInput {
  channel: Channel;
  sku: string;
  qty: number;
  unitPriceCents: number;
  memo?: string;
  date?: string;
}

export function planSale(ctx: PostingContext, input: SaleInput): PlannedPost {
  const product = requireProduct(ctx, input.sku);
  requirePositiveInt(input.qty, 'La cantidad vendida');
  assertCents(input.unitPriceCents, 'el precio unitario');
  if (input.unitPriceCents < 0) throw new LedgerError('El precio unitario no puede ser negativo');
  if (!isChannel(input.channel)) throw new LedgerError(`Canal de venta desconocido: ${input.channel}`);

  const consumption = applySale(ctx.inventoryOf(input.sku), input.qty);
  const revenueCents = input.qty * input.unitPriceCents;
  const cogsCents = consumption.cogsCents;
  if (revenueCents === 0 && cogsCents === 0) {
    throw new LedgerError('La venta no tendría efecto contable (total y costo en cero)');
  }

  const lines = [];
  if (revenueCents > 0) {
    lines.push({ accountId: ACCOUNT_IDS.CASH, debit: revenueCents, memo: `Cobro venta ${product.sku}` });
    lines.push({ accountId: REVENUE_ACCOUNT_BY_CHANNEL[input.channel], credit: revenueCents, memo: `Venta ${input.qty}× ${product.name}` });
  }
  if (cogsCents > 0) {
    lines.push({ accountId: ACCOUNT_IDS.COGS, debit: cogsCents, memo: `Costo ${input.qty}× ${product.sku}` });
    lines.push({ accountId: ACCOUNT_IDS.INVENTORY, credit: cogsCents, memo: `Salida de inventario ${product.sku}` });
  }

  const entry = buildEntry({
    id: ctx.newId(),
    date: input.date ?? ctx.today,
    createdAt: ctx.now,
    memo: input.memo?.trim() || `Venta ${input.qty}× ${product.name} · ${CHANNEL_LABELS[input.channel]}`,
    meta: {
      kind: 'sale',
      seq: ctx.seq,
      channel: input.channel,
      sku: input.sku,
      qty: input.qty,
      unitPriceCents: input.unitPriceCents,
      revenueCents,
      cogsCents,
    },
    lines,
    accounts: ctx.accounts,
  });
  return { entry };
}

// ---------------------------------------------------------------------------
// Compra de inventario
// ---------------------------------------------------------------------------

export interface PurchaseInput {
  sku: string;
  qty: number;
  unitCostCents: number;
  paid: boolean;
  supplier?: string;
  memo?: string;
  date?: string;
}

export function planPurchase(ctx: PostingContext, input: PurchaseInput): PlannedPost {
  const product = requireProduct(ctx, input.sku);
  requirePositiveInt(input.qty, 'La cantidad comprada');
  assertCents(input.unitCostCents, 'el costo unitario');
  if (input.unitCostCents < 0) throw new LedgerError('El costo unitario no puede ser negativo');

  const valueCents = input.qty * input.unitCostCents;
  if (valueCents === 0) throw new LedgerError('La compra no tendría efecto contable (valor cero)');

  const creditAccountId = input.paid ? ACCOUNT_IDS.CASH : ACCOUNT_IDS.PAYABLE;
  const entry = buildEntry({
    id: ctx.newId(),
    date: input.date ?? ctx.today,
    createdAt: ctx.now,
    memo:
      input.memo?.trim() ||
      `Compra ${input.qty}× ${product.name}${input.supplier ? ` · ${input.supplier}` : ''}${input.paid ? '' : ' (a crédito)'}`,
    meta: { kind: 'purchase', seq: ctx.seq, sku: input.sku, qty: input.qty, unitCostCents: input.unitCostCents },
    lines: [
      { accountId: ACCOUNT_IDS.INVENTORY, debit: valueCents, memo: `Entrada ${input.qty}× ${product.name}` },
      { accountId: creditAccountId, credit: valueCents, memo: input.paid ? 'Pago al contado' : 'Compra a crédito' },
    ],
    accounts: ctx.accounts,
  });

  const lot: InventoryLot = {
    id: ctx.newId(),
    sku: input.sku,
    date: entry.date,
    qty: input.qty,
    unitCostCents: input.unitCostCents,
    entryId: entry.id,
    createdAt: ctx.now,
  };
  return { entry, lot };
}

// ---------------------------------------------------------------------------
// Pauta publicitaria
// ---------------------------------------------------------------------------

export interface AdSpendInput {
  amountCents: number;
  channel?: Channel;
  sku?: string;
  memo?: string;
  date?: string;
}

export function planAdSpend(ctx: PostingContext, input: AdSpendInput): PlannedPost {
  assertCents(input.amountCents, 'el monto de la pauta');
  if (input.amountCents <= 0) throw new LedgerError('El monto de la pauta debe ser mayor que cero');
  if (input.channel !== undefined && !isChannel(input.channel)) throw new LedgerError(`Canal desconocido: ${input.channel}`);
  if (input.sku !== undefined && !ctx.products.has(input.sku)) {
    throw new LedgerError(`El producto "${input.sku}" no existe: no se puede atribuir la pauta`);
  }
  const detail = [input.sku, input.channel ? CHANNEL_LABELS[input.channel] : undefined].filter(Boolean).join(' · ');
  const entry = buildEntry({
    id: ctx.newId(),
    date: input.date ?? ctx.today,
    createdAt: ctx.now,
    memo: input.memo?.trim() || `Pauta publicitaria${detail ? ` · ${detail}` : ''}`,
    meta: {
      kind: 'ad_spend',
      seq: ctx.seq,
      amountCents: input.amountCents,
      channel: input.channel,
      sku: input.sku,
    },
    lines: [
      { accountId: ACCOUNT_IDS.ADS, debit: input.amountCents, memo: detail || undefined },
      { accountId: ACCOUNT_IDS.CASH, credit: input.amountCents, memo: 'Pago de pauta' },
    ],
    accounts: ctx.accounts,
  });
  return { entry };
}

// ---------------------------------------------------------------------------
// Gasto operativo
// ---------------------------------------------------------------------------

export interface ExpenseInput {
  expenseAccountId: string;
  amountCents: number;
  memo?: string;
  date?: string;
}

export function planExpense(ctx: PostingContext, input: ExpenseInput): PlannedPost {
  assertCents(input.amountCents, 'el monto del gasto');
  if (input.amountCents <= 0) throw new LedgerError('El monto del gasto debe ser mayor que cero');
  const account = ctx.accounts.get(input.expenseAccountId);
  if (!account) throw new LedgerError(`La cuenta ${input.expenseAccountId} no existe en el catálogo`);
  if (account.type !== 'expense') throw new LedgerError(`"${account.name}" no es una cuenta de gasto`);
  const entry = buildEntry({
    id: ctx.newId(),
    date: input.date ?? ctx.today,
    createdAt: ctx.now,
    memo: input.memo?.trim() || `Gasto · ${account.name}`,
    meta: { kind: 'expense', seq: ctx.seq, expenseAccountId: account.id, amountCents: input.amountCents },
    lines: [
      { accountId: account.id, debit: input.amountCents },
      { accountId: ACCOUNT_IDS.CASH, credit: input.amountCents, memo: 'Pago de gasto' },
    ],
    accounts: ctx.accounts,
  });
  return { entry };
}

// ---------------------------------------------------------------------------
// Capital y retiros
// ---------------------------------------------------------------------------

export function planCapital(ctx: PostingContext, input: { amountCents: number; memo?: string; date?: string }): PlannedPost {
  assertCents(input.amountCents, 'el aporte');
  if (input.amountCents <= 0) throw new LedgerError('El aporte debe ser mayor que cero');
  const entry = buildEntry({
    id: ctx.newId(),
    date: input.date ?? ctx.today,
    createdAt: ctx.now,
    memo: input.memo?.trim() || 'Aporte de capital',
    meta: { kind: 'capital', seq: ctx.seq, amountCents: input.amountCents },
    lines: [
      { accountId: ACCOUNT_IDS.CASH, debit: input.amountCents },
      { accountId: ACCOUNT_IDS.EQUITY, credit: input.amountCents },
    ],
    accounts: ctx.accounts,
  });
  return { entry };
}

export function planDraw(ctx: PostingContext, input: { amountCents: number; memo?: string; date?: string }): PlannedPost {
  assertCents(input.amountCents, 'el retiro');
  if (input.amountCents <= 0) throw new LedgerError('El retiro debe ser mayor que cero');
  const entry = buildEntry({
    id: ctx.newId(),
    date: input.date ?? ctx.today,
    createdAt: ctx.now,
    memo: input.memo?.trim() || 'Retiro del propietario',
    meta: { kind: 'draw', seq: ctx.seq, amountCents: input.amountCents },
    lines: [
      { accountId: ACCOUNT_IDS.EQUITY, debit: input.amountCents },
      { accountId: ACCOUNT_IDS.CASH, credit: input.amountCents },
    ],
    accounts: ctx.accounts,
  });
  return { entry };
}

/** Contexto mínimo para tests/demo: catálogo, productos y inventario en memoria. */
export function memoryContext(parts: {
  accounts: ReadonlyMap<string, Account>;
  products: ReadonlyMap<string, Product>;
  inventory?: Map<string, InventoryState>;
  seq?: number;
  now?: number;
  today?: string;
  newId?: () => string;
}): PostingContext & { setInventory: (sku: string, state: InventoryState) => void } {
  const inv = parts.inventory ?? new Map<string, InventoryState>();
  return {
    accounts: parts.accounts,
    products: parts.products,
    inventoryOf: (sku) => inv.get(sku) ?? EMPTY_INVENTORY,
    setInventory: (sku, state) => inv.set(sku, state),
    newId: parts.newId ?? (() => `as_${(parts.now ?? 0) + inv.size}_${Math.random().toString(36).slice(2, 10)}`),
    seq: parts.seq ?? 1,
    today: parts.today ?? '2026-01-15',
    now: parts.now ?? 1_000_000,
  };
}
