
import { useMemo, useState } from 'react';
import { ACCOUNT_IDS, CHANNELS, CHANNEL_LABELS, EXPENSE_ACCOUNT_IDS, type Channel } from '../../core/accounts';
import { parseAmountToCents } from '../../core/money';
import { formatISOLong } from '../../core/dates';
import { commitPlan, commitReversal, seqLabel } from '../../db/repo';
import { planAdSpend, planCapital, planDraw, planExpense } from '../../core/posting';
import { reversedIds } from '../../core/ledger';
import { useLedger } from '../../state/LedgerContext';
import { Button, Card, ConfirmDialog, Field, Input, SectionHeader, Select, useToast } from '../primitives';
import { entryKind, KIND_LABELS, kindTone } from '../kinds';
import { Icon } from '../icons';

export default function ExpensesView() {
  const ledger = useLedger();
  const { push } = useToast();
  const [busy, setBusy] = useState(false);
  const [reversalTarget, setReversalTarget] = useState<string | null>(null);

  const [adAmount, setAdAmount] = useState('');
  const [adChannel, setAdChannel] = useState<Channel | ''>('');
  const [adSku, setAdSku] = useState('');

  const [expAccount, setExpAccount] = useState<string>(ACCOUNT_IDS.OPEX);
  const [expAmount, setExpAmount] = useState('');
  const [expMemo, setExpMemo] = useState('');

  const [capAmount, setCapAmount] = useState('');

  const recent = useMemo(() => {
    const reversed = reversedIds(ledger.entries);
    return ledger.entries
      .filter((e) => ['ad_spend', 'expense', 'capital', 'draw'].includes(entryKind(e)) && !reversed.has(e.id) && e.meta.kind !== 'reversal')
      .reverse()
      .slice(0, 30);
  }, [ledger.entries]);

  const submitAd = async () => {
    try {
      setBusy(true);
      const amountCents = parseAmountToCents(adAmount);
      const entry = await commitPlan((ctx) =>
        planAdSpend(ctx, { amountCents, channel: adChannel || undefined, sku: adSku || undefined }),
      );
      push(`Pauta registrada · ${seqLabel(entry)}`, 'ok');
      setAdAmount('');
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo registrar la pauta', 'err');
    } finally {
      setBusy(false);
    }
  };

  const submitExpense = async () => {
    try {
      setBusy(true);
      const amountCents = parseAmountToCents(expAmount);
      const entry = await commitPlan((ctx) => planExpense(ctx, { expenseAccountId: expAccount, amountCents, memo: expMemo }));
      push(`Gasto registrado · ${seqLabel(entry)}`, 'ok');
      setExpAmount('');
      setExpMemo('');
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo registrar el gasto', 'err');
    } finally {
      setBusy(false);
    }
  };

  const submitCapital = async (kind: 'capital' | 'draw') => {
    try {
      setBusy(true);
      const amountCents = parseAmountToCents(capAmount);
      const entry = await commitPlan((ctx) => (kind === 'capital' ? planCapital(ctx, { amountCents }) : planDraw(ctx, { amountCents })));
      push(`${KIND_LABELS[kind]} registrado · ${seqLabel(entry)}`, 'ok');
      setCapAmount('');
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo registrar el movimiento', 'err');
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
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo revertir', 'err');
    } finally {
      setBusy(false);
      setReversalTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader label="Operación" title="Gastos, pauta y capital" actions={<span className="label-caps">Atajos: p · g</span>} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Pauta publicitaria" subtitle="Atribúyela a un canal y/o producto para márgenes reales">
          <div className="space-y-3.5">
            <Field label="Monto">
              <Input type="text" inputMode="decimal" value={adAmount} onChange={(e) => setAdAmount(e.target.value)} placeholder="0.00" data-autofocus />
            </Field>
            <Field label="Canal (opcional)">
              <Select value={adChannel} onChange={(e) => setAdChannel(e.target.value as Channel | '')}>
                <option value="">General (se reparte entre productos)</option>
                {CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {CHANNEL_LABELS[c]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Producto (opcional)" hint="La pauta con producto se descuenta directo de su margen">
              <Select value={adSku} onChange={(e) => setAdSku(e.target.value)}>
                <option value="">Sin atribución directa</option>
                {ledger.products.map((p) => (
                  <option key={p.sku} value={p.sku}>
                    {p.sku} — {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button onClick={submitAd} disabled={busy || !adAmount} className="w-full">
              <Icon name="check" /> Registrar pauta
            </Button>
          </div>
        </Card>

        <Card title="Gasto operativo" subtitle="Envíos, comisiones, empaques u operativos">
          <div className="space-y-3.5">
            <Field label="Cuenta de gasto">
              <Select value={expAccount} onChange={(e) => setExpAccount(e.target.value)}>
                {EXPENSE_ACCOUNT_IDS.filter((id) => id !== ACCOUNT_IDS.ADS).map((id) => (
                  <option key={id} value={id}>
                    {id} — {ledger.accountMap.get(id)?.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Monto">
              <Input type="text" inputMode="decimal" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} placeholder="0.00" />
            </Field>
            <Field label="Descripción">
              <Input type="text" value={expMemo} onChange={(e) => setExpMemo(e.target.value)} placeholder="Ej. Paquetería semanal" />
            </Field>
            <Button onClick={submitExpense} disabled={busy || !expAmount} className="w-full">
              <Icon name="check" /> Registrar gasto
            </Button>
          </div>
        </Card>

        <Card title="Capital del propietario" subtitle={`Saldo de capital: ${ledger.fmt(Math.abs(ledger.balanceOf(ACCOUNT_IDS.EQUITY)))}`}>
          <div className="space-y-3.5">
            <Field label="Monto">
              <Input type="text" inputMode="decimal" value={capAmount} onChange={(e) => setCapAmount(e.target.value)} placeholder="0.00" />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => submitCapital('capital')} disabled={busy || !capAmount}>
                Aportar
              </Button>
              <Button variant="outline" onClick={() => submitCapital('draw')} disabled={busy || !capAmount}>
                Retirar
              </Button>
            </div>
            <p className="text-xs text-muted">
              El aporte entra a caja y aumenta patrimonio; el retiro hace lo contrario. No afecta resultados.
            </p>
          </div>
        </Card>
      </div>

      <Card title="Movimientos recientes" subtitle="Pauta, gastos y capital">
        {recent.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">Sin movimientos registrados.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left">
                <th className="label-caps py-2">Fecha</th>
                <th className="label-caps py-2">Tipo</th>
                <th className="label-caps py-2">Descripción</th>
                <th className="label-caps py-2 text-right">Monto</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {recent.map((e) => (
                <tr key={e.id} className="border-b border-line/60">
                  <td className="py-2 text-muted">{formatISOLong(e.date)}</td>
                  <td className="py-2">
                    <span className={`inline-flex border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${kindTone(entryKind(e)) === 'pos' ? 'border-pos text-pos' : kindTone(entryKind(e)) === 'neg' ? 'border-neg text-neg' : kindTone(entryKind(e)) === 'warn' ? 'border-warn text-warn' : 'border-line text-muted'}`}>
                      {KIND_LABELS[entryKind(e)]}
                    </span>
                  </td>
                  <td className="py-2">
                    {e.memo}
                    {e.meta.sku && <span className="ml-2 num text-xs text-muted">{e.meta.sku}</span>}
                  </td>
                  <td className="num py-2 text-right">{ledger.fmt(e.meta.amountCents ?? 0)}</td>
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

      <ConfirmDialog
        open={reversalTarget !== null}
        title="Reversar movimiento"
        message="Se creará un contra-asiento que devuelve el dinero a caja y anula el efecto del original. El asiento original permanece intacto."
        confirmLabel="Reversar"
        busy={busy}
        onConfirm={confirmReversal}
        onClose={() => setReversalTarget(null)}
      />
    </div>
  );
}
