
import { useMemo, useState } from 'react';
import { ACCOUNT_IDS, CHANNELS } from '../../core/accounts';
import { incomeStatement, trialBalance } from '../../core/ledger';
import { channelMargins, productMargins } from '../../core/margin';
import { filterByPeriod, formatPct, makePeriod, type PeriodPreset } from '../../lib/period';
import { useLedger } from '../../state/LedgerContext';
import { Card, SectionHeader, Segmented, Input } from '../primitives';

export default function ReportsView() {
  const ledger = useLedger();
  const [preset, setPreset] = useState<PeriodPreset>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const period = useMemo(() => makePeriod(preset, { from: customFrom, to: customTo }), [preset, customFrom, customTo]);
  const periodEntries = useMemo(() => filterByPeriod(ledger.entries, period.from, period.to), [ledger.entries, period]);

  const income = useMemo(() => incomeStatement(periodEntries, ledger.accounts, ACCOUNT_IDS.ADS), [periodEntries, ledger.accounts]);
  const margins = useMemo(() => productMargins(periodEntries, ledger.products), [periodEntries, ledger.products]);
  const channels = useMemo(() => channelMargins(periodEntries), [periodEntries]);
  const trial = useMemo(() => trialBalance(periodEntries, ledger.accounts), [periodEntries, ledger.accounts]);

  return (
    <div className="space-y-6">
      <SectionHeader
        label="Contabilidad"
        title="Reportes"
        actions={
          <span className="label-caps">
            {period.label}: {periodEntries.length} asientos
          </span>
        }
      />

      <Card>
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <Segmented
            className="md:w-96"
            value={preset}
            onChange={setPreset}
            options={[
              { value: 'month', label: 'Este mes' },
              { value: 'prev', label: 'Mes anterior' },
              { value: 'all', label: 'Todo' },
              { value: 'custom', label: 'Personalizado' },
            ]}
          />
          {preset === 'custom' && (
            <div className="flex items-center gap-2">
              <Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} title="Desde" />
              <span className="text-muted">→</span>
              <Input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} title="Hasta" />
            </div>
          )}
        </div>
      </Card>

      
      <Card title="Estado de resultados" subtitle="Derivado en vivo del libro diario">
        <table className="w-full text-sm">
          <tbody>
            <tr>
              <td className="label-caps pt-1 pb-1" colSpan={2}>
                Ingresos
              </td>
            </tr>
            {income.revenueByAccount.map((b) => (
              <tr key={b.account.id}>
                <td className="py-1 pl-4">
                  <span className="num text-xs text-muted">{b.account.code}</span> {b.account.name}
                </td>
                <td className="num py-1 pr-4 text-right">{ledger.fmt(b.balance)}</td>
              </tr>
            ))}
            {income.revenueByAccount.length === 0 && (
              <tr>
                <td className="py-1 pl-4 text-muted">Sin ingresos en el período</td>
                <td className="num py-1 pr-4 text-right text-muted">{ledger.fmt(0)}</td>
              </tr>
            )}
            <tr className="border-t border-line">
              <td className="py-1.5 font-medium">Total ingresos</td>
              <td className="num py-1.5 pr-4 text-right font-semibold">{ledger.fmt(income.revenueCents)}</td>
            </tr>

            <tr>
              <td className="label-caps pt-3 pb-1" colSpan={2}>
                Costo de ventas
              </td>
            </tr>
            {income.cogsByAccount.map((b) => (
              <tr key={b.account.id}>
                <td className="py-1 pl-4">
                  <span className="num text-xs text-muted">{b.account.code}</span> {b.account.name}
                </td>
                <td className="num py-1 pr-4 text-right text-neg">({ledger.fmt(b.balance)})</td>
              </tr>
            ))}
            <tr className="border-t border-line">
              <td className="py-1.5 font-medium">Margen bruto</td>
              <td className="num py-1.5 pr-4 text-right font-semibold">{ledger.fmt(income.grossProfitCents)}</td>
            </tr>

            <tr>
              <td className="label-caps pt-3 pb-1" colSpan={2}>
                Gastos operativos
              </td>
            </tr>
            <tr>
              <td className="py-1 pl-4">Publicidad y pauta</td>
              <td className="num py-1 pr-4 text-right text-neg">({ledger.fmt(income.adSpendCents)})</td>
            </tr>
            {income.expenseByAccount
              .filter((b) => b.account.id !== ACCOUNT_IDS.ADS)
              .map((b) => (
                <tr key={b.account.id}>
                  <td className="py-1 pl-4">
                    <span className="num text-xs text-muted">{b.account.code}</span> {b.account.name}
                  </td>
                  <td className="num py-1 pr-4 text-right text-neg">({ledger.fmt(b.balance)})</td>
                </tr>
              ))}
            <tr className="rule-double">
              <td className="pt-2 font-display text-lg">Utilidad neta</td>
              <td className={`num pt-2 pr-4 text-right font-display text-lg ${income.netIncomeCents >= 0 ? 'text-pos' : 'text-neg'}`}>
                {ledger.fmt(income.netIncomeCents)}
              </td>
            </tr>
            <tr>
              <td className="pb-1 text-xs text-muted">Margen neto</td>
              <td className="num pb-1 pr-4 text-right text-xs text-muted">{formatPct(income.marginPct)}</td>
            </tr>
          </tbody>
        </table>
      </Card>

      
      <Card title="Margen neto real por producto" subtitle="Ingresos − COGS − pauta directa − pauta general asignada por participación en ingresos">
        {margins.rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">Sin ventas en el período.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="label-caps py-2">Producto</th>
                  <th className="label-caps py-2 text-right">Uds</th>
                  <th className="label-caps py-2 text-right">Ingresos</th>
                  <th className="label-caps py-2 text-right">COGS</th>
                  <th className="label-caps py-2 text-right">Pauta directa</th>
                  <th className="label-caps py-2 text-right">Pauta asig.</th>
                  <th className="label-caps py-2 text-right">Margen</th>
                  <th className="label-caps py-2 text-right">%</th>
                </tr>
              </thead>
              <tbody>
                {margins.rows.map((r) => (
                  <tr key={r.sku} className="border-b border-line/60">
                    <td className="py-2">
                      {r.name} <span className="num text-xs text-muted">{r.sku}</span>
                    </td>
                    <td className="num py-2 text-right">{r.unitsSold}</td>
                    <td className="num py-2 text-right">{ledger.fmt(r.revenueCents)}</td>
                    <td className="num py-2 text-right text-muted">{ledger.fmt(r.cogsCents)}</td>
                    <td className="num py-2 text-right text-muted">{ledger.fmt(r.directAdsCents)}</td>
                    <td className="num py-2 text-right text-muted">{ledger.fmt(r.allocatedAdsCents)}</td>
                    <td className={`num py-2 text-right font-medium ${r.netMarginCents >= 0 ? 'text-pos' : 'text-neg'}`}>{ledger.fmt(r.netMarginCents)}</td>
                    <td className="num py-2 text-right">{formatPct(r.marginPct)}</td>
                  </tr>
                ))}
                <tr className="border-t border-line font-semibold">
                  <td className="py-2">Totales</td>
                  <td className="num py-2 text-right">{margins.totals.unitsSold}</td>
                  <td className="num py-2 text-right">{ledger.fmt(margins.totals.revenueCents)}</td>
                  <td className="num py-2 text-right">{ledger.fmt(margins.totals.cogsCents)}</td>
                  <td className="num py-2 text-right">{ledger.fmt(margins.totals.directAdsCents)}</td>
                  <td className="num py-2 text-right">{ledger.fmt(margins.totals.allocatedAdsCents)}</td>
                  <td className="num py-2 text-right">{ledger.fmt(margins.totals.netMarginCents)}</td>
                  <td className="num py-2 text-right">{formatPct(margins.totals.marginPct)}</td>
                </tr>
              </tbody>
            </table>
            {margins.unallocatedAdsCents !== 0 && (
              <p className="mt-2 text-xs text-muted">
                Residuo de asignación de pauta general por redondeo: {ledger.fmt(margins.unallocatedAdsCents)} (absorbido en utilidad global).
              </p>
            )}
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        
        <Card title="Rentabilidad por canal">
          {channels.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">Sin actividad en el período.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="label-caps py-2">Canal</th>
                  <th className="label-caps py-2 text-right">Ingresos</th>
                  <th className="label-caps py-2 text-right">COGS</th>
                  <th className="label-caps py-2 text-right">Pauta</th>
                  <th className="label-caps py-2 text-right">Margen</th>
                </tr>
              </thead>
              <tbody>
                {channels.map((c) => (
                  <tr key={c.channel} className="border-b border-line/60">
                    <td className="py-2">{c.label}</td>
                    <td className="num py-2 text-right">{ledger.fmt(c.revenueCents)}</td>
                    <td className="num py-2 text-right text-muted">{ledger.fmt(c.cogsCents)}</td>
                    <td className="num py-2 text-right text-muted">{ledger.fmt(c.adsCents)}</td>
                    <td className={`num py-2 text-right ${c.netMarginCents >= 0 ? 'text-pos' : 'text-neg'}`}>{ledger.fmt(c.netMarginCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        
        <Card title="Balance de comprobación" subtitle={`Σ debe ${ledger.fmt(trial.totalDebits)} · Σ haber ${ledger.fmt(trial.totalCredits)}`}>
          {trial.rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">Sin movimientos en el período.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="label-caps py-2">Cuenta</th>
                  <th className="label-caps py-2 text-right">Debe</th>
                  <th className="label-caps py-2 text-right">Haber</th>
                </tr>
              </thead>
              <tbody>
                {trial.rows.map((r) => (
                  <tr key={r.account.id} className="border-b border-line/60">
                    <td className="py-2">
                      <span className="num text-xs text-muted">{r.account.code}</span> {r.account.name}
                    </td>
                    <td className="num py-2 text-right">{r.debitCents !== 0 ? ledger.fmt(r.debitCents) : ''}</td>
                    <td className="num py-2 text-right">{r.creditCents !== 0 ? ledger.fmt(r.creditCents) : ''}</td>
                  </tr>
                ))}
                <tr className="border-t border-line font-semibold">
                  <td className="py-2">Sumas</td>
                  <td className="num py-2 text-right">{ledger.fmt(trial.totalDebits)}</td>
                  <td className="num py-2 text-right">{ledger.fmt(trial.totalCredits)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
