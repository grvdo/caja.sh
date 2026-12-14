import { describe, expect, it } from 'vitest';
import {
  applyPurchase,
  applySale,
  avgUnitCostCents,
  computeInventory,
  EMPTY_INVENTORY,
  InsufficientStockError,
  inventoryValueCents,
  type InventoryLot,
} from '../src/core/inventory';
import { LedgerError, reverseEntry } from '../src/core/ledger';
import { MoneyError } from '../src/core/money';
import { planSale, memoryContext } from '../src/core/posting';
import { chartMap, purchaseEntry, saleEntry } from './helpers';
import type { Product } from '../src/types';

const products: Product[] = [{ sku: 'SKU-A', name: 'Producto A', defaultPriceCents: 10000, createdAt: 0 }];

function lotFrom(entryId: string, sku: string, qty: number, unitCostCents: number, createdAt: number): InventoryLot {
  return { id: `lot_${entryId}`, sku, date: '2026-06-01', qty, unitCostCents, entryId, createdAt };
}

describe('inventory — promedio ponderado (WAC)', () => {
  it('calcula el costo promedio entre compras a distinto costo', () => {
    let state = EMPTY_INVENTORY;
    state = applyPurchase(state, 10, 1000); // 10 × $10.00 = 10000
    state = applyPurchase(state, 10, 2000); // 10 × $20.00 = 20000
    expect(state).toEqual({ qty: 20, valueCents: 30000 });
    expect(avgUnitCostCents(state)).toBe(1500);

    const sale = applySale(state, 12);
    expect(sale.cogsCents).toBe(18000); // 12 × $15.00
    expect(sale.state).toEqual({ qty: 8, valueCents: 12000 });
  });

  it('consume el valor exacto al agotar el stock (sin residuo)', () => {
    const state = applyPurchase(EMPTY_INVENTORY, 3, 333);
    const sale = applySale(state, 3);
    expect(sale.cogsCents).toBe(999);
    expect(sale.state).toEqual({ qty: 0, valueCents: 0 });
  });

  it('maneja redondeos con residuo consistente', () => {
    const state = applyPurchase(EMPTY_INVENTORY, 3, 100); // valor 300
    const sale = applySale(state, 2);
    expect(sale.cogsCents).toBe(200); // round(300 × 2/3)
    expect(sale.state).toEqual({ qty: 1, valueCents: 100 });
  });

  it('rechaza vender más de lo disponible y cantidades inválidas', () => {
    const state = applyPurchase(EMPTY_INVENTORY, 5, 1000);
    expect(() => applySale(state, 6)).toThrow(InsufficientStockError);
    expect(() => applySale(state, 0)).toThrow(LedgerError);
    expect(() => applySale(state, 1.5)).toThrow(LedgerError);
    expect(() => applyPurchase(state, 0, 100)).toThrow(LedgerError);
    expect(() => applyPurchase(state, 1, 10.5)).toThrow(MoneyError);
  });
});

describe('inventory — reconstrucción derivada desde el libro', () => {
  it('compras + ventas reproducen el estado exacto', () => {
    // Compra 10 @ 1000 y 10 @ 2000 → 20 u / 30000 (promedio 1500)
    const purchase1 = purchaseEntry({ sku: 'SKU-A', qty: 10, unitCostCents: 1000, createdAt: 100 });
    const purchase2 = purchaseEntry({ sku: 'SKU-A', qty: 10, unitCostCents: 2000, createdAt: 200 });
    // Venta de 4 → COGS 6000 (promedio vigente 1500); quedan 16 u / 24000
    const sale1 = saleEntry({ sku: 'SKU-A', qty: 4, unitPriceCents: 2500, cogsCents: 6000, createdAt: 300 });
    // Venta de 12 → COGS 18000 (round(24000 × 12/16)); quedan 4 u / 6000
    const sale2 = saleEntry({ sku: 'SKU-A', qty: 12, unitPriceCents: 2500, cogsCents: 18000, createdAt: 400 });

    const entries = [purchase1, purchase2, sale1, sale2];
    const lots = [lotFrom(purchase1.id, 'SKU-A', 10, 1000, 100), lotFrom(purchase2.id, 'SKU-A', 10, 2000, 200)];
    const pos = computeInventory(entries, lots).get('SKU-A')!;
    expect(pos.qtyOnHand).toBe(4);
    expect(pos.valueCents).toBe(6000);
    expect(pos.avgUnitCostCents).toBe(1500);
    expect(pos.unitsSold).toBe(16);
    expect(pos.cogsCents).toBe(24000);
    expect(pos.anomalies).toEqual([]);
  });

  it('una venta revertida reingresa al inventario por su COGS original', () => {
    const purchase = purchaseEntry({ sku: 'SKU-A', qty: 5, unitCostCents: 1000, createdAt: 100 });
    const sale = saleEntry({ sku: 'SKU-A', qty: 2, unitPriceCents: 2500, cogsCents: 2000, createdAt: 200 });
    const reversal = reverseEntry(sale, { id: 'rev1', createdAt: 300 });
    const pos = computeInventory([purchase, sale, reversal], [lotFrom(purchase.id, 'SKU-A', 5, 1000, 100)]).get('SKU-A')!;
    expect(pos.qtyOnHand).toBe(5);
    expect(pos.valueCents).toBe(5000);
    expect(pos.unitsSold).toBe(0);
    expect(pos.cogsCents).toBe(0);
  });

  it('limita sobreventa de datos foráneos y anota anomalías', () => {
    const sale = saleEntry({ sku: 'SKU-A', qty: 10, unitPriceCents: 2000, cogsCents: 8000, createdAt: 100 });
    const pos = computeInventory([sale], []).get('SKU-A')!;
    expect(pos.qtyOnHand).toBe(0);
    expect(pos.anomalies.length).toBe(1);
  });

  it('el valor total del inventario suma las posiciones', () => {
    const purchase = purchaseEntry({ sku: 'SKU-B', qty: 2, unitCostCents: 500, createdAt: 100 });
    const positions = computeInventory([purchase], [lotFrom(purchase.id, 'SKU-B', 2, 500, 100)]);
    expect(inventoryValueCents(positions)).toBe(1000);
  });

  it('los planners puros respetan el stock derivado', () => {
    const ctx = memoryContext({ accounts: chartMap, products: new Map(products.map((p) => [p.sku, p])) });
    expect(() => planSale(ctx, { channel: 'whatsapp', sku: 'SKU-A', qty: 1, unitPriceCents: 10000 })).toThrow(InsufficientStockError);
  });
});
