// Exportación CSV (RFC 4180): BOM UTF-8, separador ';' (compatible con Excel es-ES).

import { CHANNEL_LABELS } from './accounts';
import { centsToDecimal } from './money';
import { effectiveKind, isReversal, type Account, type JournalEntry } from './ledger';
import type { InventoryPosition } from './inventory';
import type { MarginReport } from './margin';

export function csvEscape(value: string | number | boolean | null | undefined, sep = ';'): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // A quoted CSV cell is still evaluated by spreadsheet software; neutralize untrusted formulas.
  if (typeof value === 'string' && /^[\s\u0000-\u001f]*[=+@\-\t\r]/.test(text) && !/^-?\d+(?:[.,]\d+)?$/.test(text)) {
    text = `'${text}`;
  }
  const escaped = text.replace(/"/g, '""');
  return escaped.includes(sep) || escaped.includes('"') || escaped.includes('\n') || escaped.includes('\r')
    ? `"${escaped}"`
    : escaped;
}

export function toCSV(headers: readonly string[], rows: readonly (readonly (string | number | null | undefined)[])[], sep = ';'): string {
  const lines = [headers.map((h) => csvEscape(h, sep)).join(sep)];
  for (const row of rows) lines.push(row.map((cell) => csvEscape(cell, sep)).join(sep));
  return '\uFEFF' + lines.join('\r\n');
}

export function journalCSV(entries: readonly JournalEntry[], accounts: readonly Account[], sep = ';'): string {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const headers = ['id', 'asiento', 'fecha', 'tipo', 'memo', 'canal', 'sku', 'cantidad', 'cuenta', 'nombre_cuenta', 'debito', 'credito'];
  const rows: (string | number | null)[][] = [];
  for (const entry of entries) {
    const seq = entry.meta.seq ? `AS-${String(entry.meta.seq).padStart(6, '0')}` : '';
    const kind = isReversal(entry) ? 'reversión' : effectiveKind(entry);
    for (const line of entry.lines) {
      const account = byId.get(line.accountId);
      rows.push([
        entry.id,
        seq,
        entry.date,
        kind,
        entry.memo,
        entry.meta.channel ?? '',
        entry.meta.sku ?? '',
        entry.meta.qty ?? '',
        account?.code ?? line.accountId,
        account?.name ?? '',
        line.debit !== 0 ? centsToDecimal(line.debit) : '',
        line.credit !== 0 ? centsToDecimal(line.credit) : '',
      ]);
    }
  }
  return toCSV(headers, rows, sep);
}

export function inventoryCSV(positions: readonly InventoryPosition[], sep = ';'): string {
  const headers = ['sku', 'stock', 'costo_promedio', 'valor_inventario', 'unidades_vendidas', 'cogs_total'];
  const rows = positions.map((p) => [
    p.sku,
    p.qtyOnHand,
    p.avgUnitCostCents !== null ? centsToDecimal(p.avgUnitCostCents) : '',
    centsToDecimal(p.valueCents),
    p.unitsSold,
    centsToDecimal(p.cogsCents),
  ]);
  return toCSV(headers, rows, sep);
}

export function marginsCSV(report: MarginReport, sep = ';'): string {
  const headers = ['sku', 'producto', 'unidades', 'ingresos', 'cogs', 'pauta_directa', 'pauta_asignada', 'margen_neto', 'margen_pct'];
  const rows = report.rows.map((r) => [
    r.sku,
    r.name,
    r.unitsSold,
    centsToDecimal(r.revenueCents),
    centsToDecimal(r.cogsCents),
    centsToDecimal(r.directAdsCents),
    centsToDecimal(r.allocatedAdsCents),
    centsToDecimal(r.netMarginCents),
    r.marginPct !== null ? (r.marginPct * 100).toFixed(2) : '',
  ]);
  const t = report.totals;
  rows.push([
    'TOTALES',
    '',
    t.unitsSold,
    centsToDecimal(t.revenueCents),
    centsToDecimal(t.cogsCents),
    centsToDecimal(t.directAdsCents),
    centsToDecimal(t.allocatedAdsCents),
    centsToDecimal(t.netMarginCents),
    t.marginPct !== null ? (t.marginPct * 100).toFixed(2) : '',
  ]);
  return toCSV(headers, rows, sep);
}

export const CSV_CHANNEL_LABELS = CHANNEL_LABELS;
