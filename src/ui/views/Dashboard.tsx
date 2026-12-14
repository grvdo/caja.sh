
import { useMemo } from 'react';
import { ACCOUNT_IDS, CHANNELS, CHANNEL_LABELS } from '../../core/accounts';
import { balanceOf, reversedIds } from '../../core/ledger';
import { isoAddDays, todayISO } from '../../core/dates';
import { channelMargins, productMargins } from '../../core/margin';
import { filterByPeriod, formatPct, makePeriod } from '../../lib/period';
import { useLedger } from '../../state/LedgerContext';
import { Bars, HBars } from '../charts';
import { Badge, Button, Card, SectionHeader, StatCard } from '../primitives';
import type { ViewId } from '../../App';

export default function Dashboard({ onNavigate }: { onNavigate: (v: ViewId) => void }) {
  const ledger = useLedger();
  const { entries, accounts, products, fmt, income, inventory, settings } = ledger;

  const { periodEntries, cashSeries, channelRows, topRows } = useMemo(() => {
    const month = makePeriod('month');
    const periodEntries = filterByPeriod(entries, month.from, month.to);
    const days: string[] = [];
    for (let i = 13; i >= 0; i--) days.push(isoAddDays(todayISO(), -i));
    const deltaByDay = new Map<string, number>(days.map((d) => [d, 0]));
    const cash = ACCOUNT_IDS.CASH;
    for (const entry of entries) {
      const delta = deltaByDay.get(entry.date);
      if (delta === undefined) continue;
      let dayDelta = 0;
      for (const line of entry.lines) if (line.accountId === cash) dayDelta += line.debit - line.credit;
      deltaByDay.set(entry.date, delta + dayDelta);
    }
    const currentCash = balanceOf(ledger.balances, cash);
    const totalDelta = [...deltaByDay.values()].reduce((s, v) => s + v, 0);
    let running = currentCash - totalDelta;
    const cashSeries = days.map((d) => {
      running += deltaByDay.get(d) ?? 0;
      return { label: d.slice(8), value: running };
    });
    const channelRows = channelMargins(periodEntries).filter((r) => r.revenueCents > 0 || r.adsCents > 0);
    const topRows = productMargins(periodEntries, products).rows.filter((r) => r.revenueCents > 0).slice(0, 5);
    return { periodEntries, cashSeries, channelRows, topRows };
  }, [entries, products, ledger.balances]);

  const lowStock = useMemo(() => [...inventory.values()].filter((p) => p.qtyOnHand <= settings.lowStockThreshold), [inventory, settings.lowStockThreshold]);
  const hasData = entries.length > 0;
  const currentCash = balanceOf(ledger.balances, ACCOUNT_IDS.CASH);

  if (!hasData) {
    return (
      <div className="space-y-6">
        <SectionHeader label="Panorama" title="Panel de control" />
        <Card>
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="font-display text-2xl">Tu libro está en blanco</p>
            <p className="max-w-md text-sm text-muted">
              Registra tu primera venta, una compra de inventario o carga datos de ejemplo desde Respaldos para explorar el sistema.
            </p>
            <div className="flex gap-2">
              <Button onClick={() => onNavigate('sales')}>
                Registrar primera venta
              </Button>
              <Button variant="outline" onClick={() => onNavigate('backups')}>
                Cargar datos de ejemplo
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        label="Panorama"
        title="Panel de control"
        actions={
          <span className="label-caps">
            {periodEntries.length} asientos este mes · {entries.length} en total
          </span>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Caja y bancos" value={fmt(currentCash)} sub="Saldo disponible" />
        <StatCard label="Inventario" value={fmt(ledger.inventoryValue)} sub={`${[...inventory.values()].reduce((s, p) => s + p.qtyOnHand, 0)} unidades`} />
        <StatCard label="Ingresos del mes" value={fmt(income.revenueCents)} sub={`Margen bruto ${fmt(income.grossProfitCents)}`} tone={income.revenueCents > 0 ? 'pos' : 'default'} />
        <StatCard
          label="Utilidad neta del mes"
          value={fmt(income.netIncomeCents)}
          sub={income.marginPct !== null ? `Margen ${formatPct(income.marginPct)}` : 'Sin ingresos aún'}
          tone={income.netIncomeCents > 0 ? 'pos' : income.netIncomeCents < 0 ? 'neg' : 'default'}
        />
      </div>

      {lowStock.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border border-warn/60 bg-surface px-4 py-3">
          <Badge tone="warn">Stock bajo</Badge>
          {lowStock.map((p) => (
            <button key={p.sku} type="button" onClick={() => onNavigate('inventory')} className="text-sm text-warn underline underline-offset-2">
              {p.sku}: {p.qtyOnHand} u.
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        <Card title="Flujo de caja" subtitle="Saldo de caja, últimos 14 días" className="lg:col-span-3">
          <Bars data={cashSeries} formatValue={fmt} />
        </Card>
        <Card title="Ventas por canal" subtitle="Ingresos del mes" className="lg:col-span-2">
          <HBars
            data={CHANNELS.map((c) => {
              const row = channelRows.find((r) => r.channel === c);
              return { label: CHANNEL_LABELS[c], value: row?.revenueCents ?? 0, hint: row && row.marginPct !== null ? `Margen ${formatPct(row.marginPct)}` : undefined };
            })}
            formatValue={fmt}
            emptyLabel="Aún no hay ventas este mes"
          />
        </Card>
      </div>

      <Card title="Top productos por margen" subtitle="Del mes, tras COGS y pauta asignada">
        {topRows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">Sin ventas registradas este mes.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left">
                <th className="label-caps py-2">Producto</th>
                <th className="label-caps py-2 text-right">Uds</th>
                <th className="label-caps py-2 text-right">Ingresos</th>
                <th className="label-caps py-2 text-right">COGS</th>
                <th className="label-caps py-2 text-right">Margen</th>
                <th className="label-caps py-2 text-right">%</th>
              </tr>
            </thead>
            <tbody>
              {topRows.map((r) => (
                <tr key={r.sku} className="border-b border-line/60">
                  <td className="py-2">
                    {r.name} <span className="num text-xs text-muted">{r.sku}</span>
                  </td>
                  <td className="num py-2 text-right">{r.unitsSold}</td>
                  <td className="num py-2 text-right">{fmt(r.revenueCents)}</td>
                  <td className="num py-2 text-right text-muted">{fmt(r.cogsCents)}</td>
                  <td className={`num py-2 text-right ${r.netMarginCents >= 0 ? 'text-pos' : 'text-neg'}`}>{fmt(r.netMarginCents)}</td>
                  <td className="num py-2 text-right">{formatPct(r.marginPct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

