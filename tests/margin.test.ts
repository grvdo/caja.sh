import { describe, expect, it } from 'vitest';
import { channelMargins, productMargins } from '../src/core/margin';
import { reverseEntry } from '../src/core/ledger';
import { adEntry, saleEntry } from './helpers';
import type { Product } from '../src/types';

const products: Product[] = [
  { sku: 'A', name: 'Producto A', defaultPriceCents: 30000, createdAt: 0 },
  { sku: 'B', name: 'Producto B', defaultPriceCents: 40000, createdAt: 0 },
  { sku: 'C', name: 'Producto C', defaultPriceCents: 10000, createdAt: 0 },
];

describe('margin — margen neto real por producto', () => {
  it('descuenta COGS, pauta directa y asigna la pauta general por ingresos', () => {
    const entries = [
      saleEntry({ id: 's1', sku: 'A', qty: 2, unitPriceCents: 30000, cogsCents: 24000, channel: 'whatsapp', createdAt: 100 }), // rev 60000
      saleEntry({ id: 's2', sku: 'B', qty: 1, unitPriceCents: 40000, cogsCents: 25000, channel: 'web', createdAt: 200 }), // rev 40000
      adEntry({ id: 'd1', amountCents: 6000, sku: 'A', createdAt: 300 }), // pauta directa A
      adEntry({ id: 'g1', amountCents: 9000, createdAt: 400 }), // pauta general 9000 → 60/40
    ];
    const report = productMargins(entries, products);
    const rowA = report.rows.find((r) => r.sku === 'A')!;
    const rowB = report.rows.find((r) => r.sku === 'B')!;

    expect(rowA.revenueCents).toBe(60000);
    expect(rowA.cogsCents).toBe(24000);
    expect(rowA.directAdsCents).toBe(6000);
    expect(rowA.allocatedAdsCents).toBe(5400); // 9000 × 0.6
    expect(rowA.netMarginCents).toBe(60000 - 24000 - 6000 - 5400);
    expect(rowA.marginPct).toBeCloseTo(rowA.netMarginCents / 60000, 10);

    expect(rowB.allocatedAdsCents).toBe(3600); // 9000 × 0.4
    expect(rowB.netMarginCents).toBe(40000 - 25000 - 3600);

    expect(report.generalAdsCents).toBe(9000);
    expect(report.unallocatedAdsCents).toBe(0);
    expect(report.totals.netMarginCents).toBe(rowA.netMarginCents + rowB.netMarginCents);
  });

  it('las reversiones restan ventas y pauta', () => {
    const sale = saleEntry({ id: 's1', sku: 'A', qty: 2, unitPriceCents: 30000, cogsCents: 24000, createdAt: 100 });
    const saleReversal = reverseEntry(sale, { id: 'r1', createdAt: 150 });
    const ad = adEntry({ id: 'd1', amountCents: 5000, sku: 'A', createdAt: 200 });
    const adReversal = reverseEntry(ad, { id: 'r2', createdAt: 250 });

    const report = productMargins([sale, saleReversal, ad, adReversal], products);
    expect(report.rows).toHaveLength(1);
    const row = report.rows[0];
    expect(row.unitsSold).toBe(0);
    expect(row.revenueCents).toBe(0);
    expect(row.cogsCents).toBe(0);
    expect(row.directAdsCents).toBe(0);
    expect(row.netMarginCents).toBe(0);
    expect(row.marginPct).toBeNull();
  });

  it('producto con pauta directa pero sin ventas aparece con margen negativo', () => {
    const report = productMargins([adEntry({ amountCents: 4000, sku: 'C' })], products);
    const row = report.rows.find((r) => r.sku === 'C')!;
    expect(row.revenueCents).toBe(0);
    expect(row.directAdsCents).toBe(4000);
    expect(row.allocatedAdsCents).toBe(0);
    expect(row.netMarginCents).toBe(-4000);
    expect(row.marginPct).toBeNull();
  });

  it('pauta general sin ingresos queda sin asignar', () => {
    const report = productMargins([adEntry({ amountCents: 7000 })], products);
    expect(report.rows).toHaveLength(0);
    expect(report.generalAdsCents).toBe(7000);
    expect(report.unallocatedAdsCents).toBe(7000);
  });
});

describe('margin — rentabilidad por canal', () => {
  it('agrega ingresos, COGS y pauta por canal', () => {
    const entries = [
      saleEntry({ id: 's1', sku: 'A', qty: 1, unitPriceCents: 30000, cogsCents: 12000, channel: 'whatsapp', createdAt: 100 }),
      saleEntry({ id: 's2', sku: 'B', qty: 2, unitPriceCents: 40000, cogsCents: 30000, channel: 'web', createdAt: 200 }),
      adEntry({ id: 'd1', amountCents: 2000, channel: 'whatsapp', createdAt: 300 }),
    ];
    const rows = channelMargins(entries);
    const wa = rows.find((r) => r.channel === 'whatsapp')!;
    const web = rows.find((r) => r.channel === 'web')!;
    expect(wa.revenueCents).toBe(30000);
    expect(wa.cogsCents).toBe(12000);
    expect(wa.adsCents).toBe(2000);
    expect(wa.netMarginCents).toBe(16000);
    expect(web.netMarginCents).toBe(80000 - 30000);
    expect(rows.some((r) => r.channel === 'instagram')).toBe(false);
  });

  it('una reversa de venta reduce el canal', () => {
    const sale = saleEntry({ id: 's1', sku: 'A', qty: 1, unitPriceCents: 30000, cogsCents: 12000, channel: 'instagram', createdAt: 100 });
    const reversal = reverseEntry(sale, { id: 'r1', createdAt: 200 });
    const rows = channelMargins([sale, reversal]);
    const ig = rows.find((r) => r.channel === 'instagram')!;
    expect(ig.revenueCents).toBe(0);
    expect(ig.cogsCents).toBe(0);
  });
});
