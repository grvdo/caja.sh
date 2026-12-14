import { describe, expect, it } from 'vitest';
import { csvEscape, inventoryCSV, journalCSV, marginsCSV, toCSV } from '../src/core/csv';
import { computeInventory } from '../src/core/inventory';
import { productMargins } from '../src/core/margin';
import { purchaseEntry, saleEntry, adEntry, chart } from './helpers';

describe('csv — escape y formato RFC 4180', () => {
  it('escapa separador, comillas y saltos de línea', () => {
    expect(csvEscape('simple', ';')).toBe('simple');
    expect(csvEscape('con;punto y coma', ';')).toBe('"con;punto y coma"');
    // RFC 4180: solo se escapa el delimitador en uso (la coma no molesta si el sep es ';')
    expect(csvEscape('con,coma', ';')).toBe('con,coma');
    expect(csvEscape('con,coma', ',')).toBe('"con,coma"');
    expect(csvEscape('dice "hola"', ';')).toBe('"dice ""hola"""');
    expect(csvEscape('dos\nlíneas', ';')).toBe('"dos\nlíneas"');
    expect(csvEscape(null, ';')).toBe('');
    expect(csvEscape(undefined, ';')).toBe('');
  });

  it('emite BOM, encabezados y filas CRLF', () => {
    const csv = toCSV(['a', 'b'], [['1', '2'], ['3', '4']]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('a;b\r\n1;2\r\n3;4');
  });
});

describe('csv — exportaciones del sistema', () => {
  const sale = saleEntry({ id: 's1', sku: 'SKU-A', qty: 2, unitPriceCents: 10000, cogsCents: 4000, channel: 'instagram' });
  const purchase = purchaseEntry({ sku: 'SKU-A', qty: 10, unitCostCents: 400, createdAt: 50 });
  const ad = adEntry({ id: 'a1', amountCents: 1500, sku: 'SKU-A' });
  const entries = [purchase, sale, ad];

  it('libro diario: una fila por línea, montos decimales con punto', () => {
    const csv = journalCSV(entries, chart);
    expect(csv).toContain('asiento');
    expect(csv).toContain('Venta de prueba');
    expect(csv).toContain('Ventas · Instagram');
    expect(csv).toContain('200.00'); // débito de caja: 2 × 100.00
    expect(csv).toContain('15.00'); // pauta
    expect(csv.split('\r\n').length).toBeGreaterThan(4);
  });

  it('inventario: stock, costo promedio y valor', () => {
    const positions = [...computeInventory(entries, [{ id: 'l1', sku: 'SKU-A', date: '2026-06-01', qty: 10, unitCostCents: 400, entryId: purchase.id, createdAt: 50 }]).values()];
    const csv = inventoryCSV(positions);
    expect(csv).toContain('SKU-A');
    expect(csv).toContain('8'); // 10 - 2
    expect(csv).toContain('32.00'); // valor restante 4000 - 800... ver posición
  });

  it('márgenes: filas por producto y fila de totales', () => {
    const report = productMargins(entries, [{ sku: 'SKU-A', name: 'Producto A', defaultPriceCents: 10000, createdAt: 0 }]);
    const csv = marginsCSV(report);
    expect(csv).toContain('SKU-A');
    expect(csv).toContain('TOTALES');
    expect(csv).toContain('200.00'); // ingresos 200.00 en decimal con punto
  });
});


describe('csv — seguridad para hojas de cálculo', () => {
  it('neutraliza texto con prefijo de fórmula y conserva valores numéricos negativos', () => {
    expect(csvEscape('=SUM(A1:A2)', ';')).toBe("'=SUM(A1:A2)");
    expect(csvEscape('  @command', ';')).toBe("'  @command");
    expect(csvEscape('-125.00', ';')).toBe('-125.00');
    expect(csvEscape(-125, ';')).toBe('-125');
  });
});
