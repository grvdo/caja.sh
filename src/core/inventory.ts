// Inventario por SKU con costo promedio ponderado (WAC).
// El estado se DERIVA del libro (entries + lots); nunca se materializa como fuente de verdad.

import { assertCents } from './money';
import { effectiveKind, isReversal, LedgerError, type JournalEntry } from './ledger';

export class InsufficientStockError extends LedgerError {
  constructor(
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message, details);
    this.name = 'InsufficientStockError';
  }
}

export interface InventoryState {
  readonly qty: number;
  readonly valueCents: number;
}

export const EMPTY_INVENTORY: InventoryState = Object.freeze({ qty: 0, valueCents: 0 });

export interface InventoryLot {
  id: string;
  sku: string;
  date: string;
  qty: number;
  unitCostCents: number;
  entryId: string;
  createdAt: number;
}

export interface InventoryPosition {
  sku: string;
  qtyOnHand: number;
  valueCents: number;
  avgUnitCostCents: number | null;
  unitsSold: number;
  cogsCents: number;
  purchasesQty: number;
  purchasesValueCents: number;
  anomalies: string[];
}

function assertPositiveQty(qty: number, label: string): void {
  if (!Number.isSafeInteger(qty) || qty <= 0) throw new LedgerError(`${label} debe ser un entero mayor que cero`);
}

/** Entrada de mercancía al costo unitario (compra). */
export function applyPurchase(state: InventoryState, qty: number, unitCostCents: number): InventoryState {
  assertPositiveQty(qty, 'La cantidad comprada');
  const unitCost = assertCents(unitCostCents, 'el costo unitario');
  if (unitCost < 0) throw new LedgerError('El costo unitario no puede ser negativo');
  return Object.freeze({ qty: state.qty + qty, valueCents: state.valueCents + qty * unitCost });
}

export interface SaleConsumption {
  state: InventoryState;
  cogsCents: number;
}

/** Salida de mercancía por venta: consume al costo promedio ponderado vigente. */
export function applySale(state: InventoryState, qty: number): SaleConsumption {
  assertPositiveQty(qty, 'La cantidad vendida');
  if (qty > state.qty) {
    throw new InsufficientStockError(`Stock insuficiente: pediste ${qty} y hay ${state.qty}`, { requested: qty, available: state.qty });
  }
  const remaining = state.qty - qty;
  const cogsCents = remaining === 0 ? state.valueCents : Math.round((state.valueCents / state.qty) * qty);
  return { state: Object.freeze({ qty: remaining, valueCents: state.valueCents - cogsCents }), cogsCents };
}

export function avgUnitCostCents(state: InventoryState): number | null {
  return state.qty > 0 ? Math.round(state.valueCents / state.qty) : null;
}

// ---------------------------------------------------------------------------
// Reconstrucción derivada desde el libro
// ---------------------------------------------------------------------------

interface MutablePosition {
  sku: string;
  qtyOnHand: number;
  valueCents: number;
  unitsSold: number;
  cogsCents: number;
  purchasesQty: number;
  purchasesValueCents: number;
  anomalies: string[];
}

function positionOf(map: Map<string, MutablePosition>, sku: string): MutablePosition {
  let p = map.get(sku);
  if (!p) {
    p = { sku, qtyOnHand: 0, valueCents: 0, unitsSold: 0, cogsCents: 0, purchasesQty: 0, purchasesValueCents: 0, anomalies: [] };
    map.set(sku, p);
  }
  return p;
}

function consume(p: MutablePosition, qty: number, strict: boolean): number {
  if (strict && qty > p.qtyOnHand) {
    throw new InsufficientStockError(`Stock insuficiente: pediste ${qty} y hay ${p.qtyOnHand}`, { requested: qty, available: p.qtyOnHand });
  }
  const take = Math.min(qty, Math.max(p.qtyOnHand, 0));
  if (take < qty) p.anomalies.push(`Venta por ${qty} unidades excedía el stock; se aplicaron ${take}`);
  const cogs = take === p.qtyOnHand ? p.valueCents : Math.round((p.valueCents / p.qtyOnHand) * take);
  p.qtyOnHand -= take;
  p.valueCents -= cogs;
  p.unitsSold += take;
  p.cogsCents += cogs;
  return cogs;
}

function restock(p: MutablePosition, qty: number, valueCents: number): void {
  p.qtyOnHand += qty;
  p.valueCents += valueCents;
}

/**
 * Reconstruye las posiciones de inventario desde el libro completo,
 * aplicando los movimientos en orden de registro (createdAt).
 * `strict=false` (recomputo) limita la sobreventa y anota anomalías;
 * `strict=true` (planners) lanza `InsufficientStockError`.
 */
export function computeInventory(
  entries: readonly JournalEntry[],
  lots: readonly InventoryLot[],
  options: { strict?: boolean } = {},
): Map<string, InventoryPosition> {
  const strict = options.strict ?? false;
  const map = new Map<string, MutablePosition>();

  type Movement = { order: number; run: () => void };
  const movements: Movement[] = [];

  for (const lot of lots) {
    movements.push({
      order: lot.createdAt,
      run: () => {
        const p = positionOf(map, lot.sku);
        const value = lot.qty * lot.unitCostCents;
        p.qtyOnHand += lot.qty;
        p.valueCents += value;
        p.purchasesQty += lot.qty;
        p.purchasesValueCents += value;
      },
    });
  }

  for (const entry of entries) {
    const kind = effectiveKind(entry);
    if (kind === 'purchase' && !isReversal(entry)) continue; // el efecto real llega por su lote
    if (kind === 'sale') {
      const sku = entry.meta.sku ?? '';
      const qty = entry.meta.qty ?? 0;
      if (!sku || qty <= 0) continue;
      movements.push({
        order: entry.createdAt,
        run: () => {
          const p = positionOf(map, sku);
          if (isReversal(entry)) {
            // Venta revertida: reingresa la mercancía al valor de su COGS original.
            restock(p, qty, entry.meta.cogsCents ?? 0);
            p.unitsSold -= qty;
            p.cogsCents -= entry.meta.cogsCents ?? 0;
          } else {
            consume(p, qty, strict);
          }
        },
      });
    } else if (kind === 'purchase' && isReversal(entry)) {
      const sku = entry.meta.sku ?? '';
      const qty = entry.meta.qty ?? 0;
      if (!sku || qty <= 0) continue;
      movements.push({
        order: entry.createdAt,
        run: () => {
          const p = positionOf(map, sku);
          const value = qty * (entry.meta.unitCostCents ?? 0);
          if (p.qtyOnHand >= qty && p.valueCents >= value) {
            p.qtyOnHand -= qty;
            p.valueCents -= value;
            p.purchasesQty -= qty;
            p.purchasesValueCents -= value;
          } else {
            p.anomalies.push(`Reversa de compra ${entry.id} descuenta más de lo disponible; se limitó`);
            p.qtyOnHand = Math.max(0, p.qtyOnHand - qty);
            p.valueCents = Math.max(0, p.valueCents - value);
          }
        },
      });
    }
  }

  movements.sort((a, b) => a.order - b.order);
  for (const m of movements) m.run();

  const result = new Map<string, InventoryPosition>();
  for (const p of map.values()) {
    p.valueCents = Math.max(0, p.valueCents);
    p.qtyOnHand = Math.max(0, p.qtyOnHand);
    result.set(p.sku, {
      sku: p.sku,
      qtyOnHand: p.qtyOnHand,
      valueCents: p.valueCents,
      avgUnitCostCents: p.qtyOnHand > 0 ? Math.round(p.valueCents / p.qtyOnHand) : null,
      unitsSold: p.unitsSold,
      cogsCents: p.cogsCents,
      purchasesQty: p.purchasesQty,
      purchasesValueCents: p.purchasesValueCents,
      anomalies: p.anomalies,
    });
  }
  return result;
}

export function inventoryValueCents(positions: ReadonlyMap<string, InventoryPosition>): number {
  let total = 0;
  for (const p of positions.values()) total += p.valueCents;
  return total;
}
