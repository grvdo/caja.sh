
import { useEffect, useMemo, useState } from 'react';
import { CHANNELS, CHANNEL_LABELS } from '../../core/accounts';
import { parseAmountToCents } from '../../core/money';
import { reversedIds } from '../../core/ledger';
import { commitPlan, commitReversal, seqLabel } from '../../db/repo';
import { planSale } from '../../core/posting';
import { formatISOLong } from '../../core/dates';
import { formatPct } from '../../lib/period';
import { useLedger } from '../../state/LedgerContext';
import { Button, Card, ConfirmDialog, Field, Input, SectionHeader, Select, useToast } from '../primitives';
import { entryKind } from '../kinds';
import { Icon } from '../icons';

export default function SalesView() {
  const ledger = useLedger();
  const { push } = useToast();
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]>('whatsapp');
  const [sku, setSku] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [reversalTarget, setReversalTarget] = useState<string | null>(null);

  const product = ledger.productMap.get(sku);
  const position = sku ? ledger.inventoryOf(sku) : undefined;

  useEffect(() => {
    if (product) setPrice((product.defaultPriceCents / 100).toFixed(2));
  }, [sku]); // eslint-disable-line react-hooks/exhaustive-deps

  const estimate = useMemo(() => {
    const q = Number(qty);
    if (!product || !position || !Number.isInteger(q) || q <= 0) return null;
    try {
      const unitPriceCents = parseAmountToCents(price);
      const revenue = q * unitPriceCents;
      const cost = (position.avgUnitCostCents ?? 0) * q;
      return { revenue, cost, margin: revenue - cost, pct: revenue > 0 ? (revenue - cost) / revenue : null };
    } catch {
      return null;
    }
  }, [product, position, qty, price]);

  const recent = useMemo(() => {
    const reversed = reversedIds(ledger.entries);
    return ledger.entries
      .filter((e) => entryKind(e) === 'sale' && !reversed.has(e.id))
      .reverse()
      .slice(0, 30);
  }, [ledger.entries]);

  const submit = async () => {
    if (!sku) {
      push('Selecciona un producto', 'err');
      return;
    }
    try {
      setBusy(true);
      const q = Number(qty);
      if (!Number.isSafeInteger(q) || q <= 0) throw new Error('La cantidad debe ser un entero mayor que cero');
      const unitPriceCents = parseAmountToCents(price);
      const entry = await commitPlan((ctx) => planSale(ctx, { channel, sku, qty: q, unitPriceCents }));
      push(`Venta registrada · ${seqLabel(entry)}`, 'ok');
      setQty('1');
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo registrar la venta', 'err');
    } finally {
      setBusy(false);
    }
  };

  const confirmReversal = async () => {
    if (!reversalTarget) return;
    try {
      setBusy(true);
      const reversal = await commitReversal(reversalTarget);
      push(`Contra-asiento creado · ${seqLabel(reversal)}`, 'ok');
      setReversalTarget(null);
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo revertir', 'err');
    } finally {
      setBusy(false);
      setReversalTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader label="Operación" title="Ventas por canal" actions={<span className="label-caps">Atajo: v</span>} />

      <div className="grid gap-4 lg:grid-cols-5">
        <Card title="Registrar venta" subtitle="Débito a caja, crédito al canal, COGS al costo promedio" className="lg:col-span-2">
          <div className="space-y-4">
            <Field label="Canal">
              <div className="grid grid-cols-2 gap-1.5">
                {CHANNELS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setChannel(c)}
                    className={`border px-2 py-2 text-xs font-medium transition-colors ${
                      channel === c ? 'border-ink bg-ink text-paper' : 'border-line text-muted hover:border-ink hover:text-ink'
                    }`}
                  >
                    {CHANNEL_LABELS[c]}
                  </button>
                ))}
              </div>
            </Field>

            <Field label="Producto">
              <Select value={sku} onChange={(e) => setSku(e.target.value)} data-autofocus>
                <option value="">Selecciona…</option>
                {ledger.products.map((p) => {
                  const pos = ledger.inventoryOf(p.sku);
                  return (
                    <option key={p.sku} value={p.sku}>
                      {p.sku} — {p.name} · stock {pos?.qtyOnHand ?? 0}
                    </option>
                  );
                })}
              </Select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Cantidad">
                <Input type="text" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
              </Field>
              <Field label="Precio unitario" hint={product ? `Sugerido: ${(product.defaultPriceCents / 100).toFixed(2)}` : undefined}>
                <Input type="text" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />
              </Field>
            </div>

            {estimate && position && (
              <div className="border border-line bg-paper px-3 py-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted">Total</span>
                  <span className="num">{ledger.fmt(estimate.revenue)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Costo estimado (prom. {position.avgUnitCostCents !== null ? ledger.fmt(position.avgUnitCostCents) : '—'})</span>
                  <span className="num">{ledger.fmt(estimate.cost)}</span>
                </div>
                <div className="mt-1 flex justify-between border-t border-line pt-1 font-medium">
                  <span>Margen estimado</span>
                  <span className={`num ${estimate.margin >= 0 ? 'text-pos' : 'text-neg'}`}>
                    {ledger.fmt(estimate.margin)} {estimate.pct !== null && `(${formatPct(estimate.pct)})`}
                  </span>
                </div>
              </div>
            )}

            {position && qty !== '' && Number(qty) > position.qtyOnHand && (
              <p className="text-sm text-neg">Stock insuficiente: hay {position.qtyOnHand} unidades.</p>
            )}

            <Button onClick={submit} disabled={busy || !sku} className="w-full">
              <Icon name="check" /> Registrar venta
            </Button>
          </div>
        </Card>

        <Card title="Ventas recientes" subtitle="Últimas 30 sin reversar" className="lg:col-span-3">
          {recent.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">Aún no hay ventas registradas.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="label-caps py-2">Fecha</th>
                  <th className="label-caps py-2">Canal</th>
                  <th className="label-caps py-2">Producto</th>
                  <th className="label-caps py-2 text-right">Uds</th>
                  <th className="label-caps py-2 text-right">Total</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {recent.map((e) => (
                  <tr key={e.id} className="border-b border-line/60">
                    <td className="py-2 text-muted">{formatISOLong(e.date)}</td>
                    <td className="py-2">{e.meta.channel ? CHANNEL_LABELS[e.meta.channel as keyof typeof CHANNEL_LABELS] ?? e.meta.channel : '—'}</td>
                    <td className="py-2">
                      {e.meta.sku} <span className="text-muted">×{e.meta.qty}</span>
                    </td>
                    <td className="num py-2 text-right">{e.meta.qty}</td>
                    <td className="num py-2 text-right">{ledger.fmt(e.meta.revenueCents ?? 0)}</td>
                    <td className="py-2 text-right">
                      <Button variant="ghost" size="sm" onClick={() => setReversalTarget(e.id)} title="Reversar">
                        <Icon name="undo" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={reversalTarget !== null}
        title="Reversar venta"
        message="Se creará un contra-asiento que devuelve el efectivo, el ingreso del canal y las unidades al inventario. El asiento original permanece intacto."
        confirmLabel="Reversar"
        busy={busy}
        onConfirm={confirmReversal}
        onClose={() => setReversalTarget(null)}
      />
    </div>
  );
}
