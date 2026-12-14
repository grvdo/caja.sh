
import { useMemo, useState } from 'react';
import { parseAmountToCents } from '../../core/money';
import { formatISOLong } from '../../core/dates';
import { newId } from '../../core/ids';
import { commitPlan, putProduct, seqLabel } from '../../db/repo';
import { planPurchase } from '../../core/posting';
import { useLedger } from '../../state/LedgerContext';
import { Button, Card, Field, Input, SectionHeader, Select, useToast } from '../primitives';
import { Icon } from '../icons';

export default function InventoryView() {
  const ledger = useLedger();
  const { push } = useToast();

  const [sku, setSku] = useState('');
  const [qty, setQty] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [paid, setPaid] = useState(true);
  const [supplier, setSupplier] = useState('');
  const [busy, setBusy] = useState(false);

  const [showNew, setShowNew] = useState(false);
  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('');

  const recentLots = useMemo(() => [...ledger.lots].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20), [ledger.lots]);
  const positions = useMemo(() => [...ledger.inventory.values()].sort((a, b) => a.sku.localeCompare(b.sku)), [ledger.inventory]);

  const createProduct = async () => {
    try {
      setBusy(true);
      const normalizedSku = newSku.trim().toUpperCase();
      if (ledger.productMap.has(normalizedSku)) throw new Error(`El SKU ${normalizedSku} ya existe`);
      await putProduct({ sku: normalizedSku, name: newName.trim(), defaultPriceCents: parseAmountToCents(newPrice), createdAt: Date.now() });
      push(`Producto ${normalizedSku} creado`, 'ok');
      setSku(normalizedSku);
      setNewSku('');
      setNewName('');
      setNewPrice('');
      setShowNew(false);
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo crear el producto', 'err');
    } finally {
      setBusy(false);
    }
  };

  const submitPurchase = async () => {
    try {
      setBusy(true);
      const q = Number(qty);
      if (!Number.isSafeInteger(q) || q <= 0) throw new Error('La cantidad debe ser un entero mayor que cero');
      const unitCostCents = parseAmountToCents(unitCost);
      const entry = await commitPlan((ctx) => planPurchase(ctx, { sku, qty: q, unitCostCents, paid, supplier: supplier.trim() || undefined }));
      push(`Compra registrada · ${seqLabel(entry)}`, 'ok');
      setQty('');
      setUnitCost('');
      setSupplier('');
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo registrar la compra', 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader label="Operación" title="Inventario y compras" actions={<span className="label-caps">Atajo: c</span>} />

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Registrar compra" subtitle="Entra al inventario; sale de caja o queda a crédito">
            <div className="space-y-4">
              <Field label="Producto">
                <Select value={sku} onChange={(e) => setSku(e.target.value)} data-autofocus>
                  <option value="">Selecciona…</option>
                  {ledger.products.map((p) => (
                    <option key={p.sku} value={p.sku}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Cantidad">
                  <Input type="text" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
                </Field>
                <Field label="Costo unitario">
                  <Input type="text" inputMode="decimal" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} placeholder="0.00" />
                </Field>
              </div>
              <Field label="Proveedor (opcional)">
                <Input type="text" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Ej. Cerámica Local" />
              </Field>
              <Field label="Forma de pago">
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { v: true, label: 'Contado' },
                    { v: false, label: 'A crédito' },
                  ].map((opt) => (
                    <button
                      key={String(opt.v)}
                      type="button"
                      onClick={() => setPaid(opt.v)}
                      className={`border px-2 py-2 text-xs font-medium transition-colors ${
                        paid === opt.v ? 'border-ink bg-ink text-paper' : 'border-line text-muted hover:border-ink hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </Field>
              {sku && qty !== '' && unitCost !== '' && (
                <p className="text-xs text-muted">
                  Afectación: <span className="num">{Number(qty) * (parseFloat(unitCost) || 0)}</span> al inventario · {paid ? 'caja' : 'cuentas por pagar'}
                </p>
              )}
              <Button onClick={submitPurchase} disabled={busy || !sku} className="w-full">
                <Icon name="check" /> Registrar compra
              </Button>
            </div>
          </Card>

          <Card
            title="Nuevo producto"
            actions={
              <Button variant="outline" size="sm" onClick={() => setShowNew((v) => !v)}>
                <Icon name={showNew ? 'x' : 'plus'} /> {showNew ? 'Cerrar' : 'Alta'}
              </Button>
            }
          >
            {showNew ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="SKU">
                    <Input type="text" value={newSku} onChange={(e) => setNewSku(e.target.value)} placeholder="TOTE-01" />
                  </Field>
                  <Field label="Precio sugerido">
                    <Input type="text" inputMode="decimal" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="0.00" />
                  </Field>
                </div>
                <Field label="Nombre">
                  <Input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Tote bag bordada" />
                </Field>
                <Button onClick={createProduct} disabled={busy || !newSku || !newName || !newPrice} className="w-full">
                  Crear producto
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted">
                {ledger.products.length} producto(s) en catálogo. El costo promedio y el stock se derivan del libro.
              </p>
            )}
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-3">
          <Card title="Posiciones por producto" subtitle="Valuación por costo promedio ponderado">
            {positions.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">Sin inventario aún: registra tu primera compra.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left">
                    <th className="label-caps py-2">SKU</th>
                    <th className="label-caps py-2 text-right">Stock</th>
                    <th className="label-caps py-2 text-right">Costo prom.</th>
                    <th className="label-caps py-2 text-right">Valor</th>
                    <th className="label-caps py-2 text-right">Vendidos</th>
                  </tr>
                </thead>
                <tbody>
                  {positions.map((p) => (
                    <tr key={p.sku} className="border-b border-line/60">
                      <td className="py-2">
                        <span className="num">{p.sku}</span>
                        <span className="ml-2 text-muted">{ledger.productMap.get(p.sku)?.name}</span>
                        {p.qtyOnHand <= ledger.settings.lowStockThreshold && (
                          <span className="ml-2 text-[10px] font-semibold uppercase tracking-wider text-warn">stock bajo</span>
                        )}
                      </td>
                      <td className={`num py-2 text-right ${p.qtyOnHand <= ledger.settings.lowStockThreshold ? 'text-warn' : ''}`}>{p.qtyOnHand}</td>
                      <td className="num py-2 text-right">{p.avgUnitCostCents !== null ? ledger.fmt(p.avgUnitCostCents) : '—'}</td>
                      <td className="num py-2 text-right">{ledger.fmt(p.valueCents)}</td>
                      <td className="num py-2 text-right text-muted">{p.unitsSold}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title="Lotes recientes" subtitle="Compras que alimentan el costo promedio">
            {recentLots.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">Sin lotes registrados.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left">
                    <th className="label-caps py-2">Fecha</th>
                    <th className="label-caps py-2">SKU</th>
                    <th className="label-caps py-2 text-right">Uds</th>
                    <th className="label-caps py-2 text-right">Costo unit.</th>
                    <th className="label-caps py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {recentLots.map((lot) => (
                    <tr key={lot.id} className="border-b border-line/60">
                      <td className="py-2 text-muted">{formatISOLong(lot.date)}</td>
                      <td className="num py-2">{lot.sku}</td>
                      <td className="num py-2 text-right">{lot.qty}</td>
                      <td className="num py-2 text-right">{ledger.fmt(lot.unitCostCents)}</td>
                      <td className="num py-2 text-right">{ledger.fmt(lot.qty * lot.unitCostCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
