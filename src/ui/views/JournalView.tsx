
import { useMemo, useState } from 'react';
import { CHANNELS, CHANNEL_LABELS } from '../../core/accounts';
import { effectiveKind, entryTotals, isReversal, reversedIds, findReversal } from '../../core/ledger';
import { formatISOLong } from '../../core/dates';
import { commitReversal, seqLabel } from '../../db/repo';
import { useLedger } from '../../state/LedgerContext';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, SectionHeader, Select, useToast } from '../primitives';
import { KIND_LABELS, kindTone } from '../kinds';
import { Icon } from '../icons';
import type { EntryKind, JournalEntry } from '../../core/ledger';

const KIND_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Todos los tipos' },
  { value: 'sale', label: 'Ventas' },
  { value: 'purchase', label: 'Compras' },
  { value: 'ad_spend', label: 'Pauta' },
  { value: 'expense', label: 'Gastos' },
  { value: 'capital', label: 'Capital' },
  { value: 'draw', label: 'Retiros' },
  { value: 'reversal', label: 'Reversiones' },
];

export default function JournalView() {
  const ledger = useLedger();
  const { push } = useToast();
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [channel, setChannel] = useState('');
  const [sku, setSku] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [reversalTarget, setReversalTarget] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const reversed = reversedIds(ledger.entries);
    const q = search.trim().toLowerCase();
    return ledger.entries
      .filter((e) => {
        if (kind === 'reversal' ? !isReversal(e) : kind !== '' && e.meta.kind !== kind) return false;
        if (channel && e.meta.channel !== channel) return false;
        if (sku && e.meta.sku !== sku) return false;
        if (from && e.date < from) return false;
        if (to && e.date > to) return false;
        if (q && !(e.memo.toLowerCase().includes(q) || e.lines.some((l) => (ledger.accountMap.get(l.accountId)?.name ?? '').toLowerCase().includes(q)))) return false;
        return true;
      })
      .reverse()
      .slice(0, 200);
  }, [ledger.entries, ledger.accountMap, search, kind, channel, sku, from, to]);

  const totals = useMemo(() => {
    let debits = 0;
    let credits = 0;
    for (const e of filtered) {
      const t = entryTotals(e.lines);
      debits += t.debits;
      credits += t.credits;
    }
    return { debits, credits };
  }, [filtered]);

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
      <SectionHeader
        label="Contabilidad"
        title="Libro diario"
        actions={
          <span className="label-caps">
            {filtered.length} asientos · Σ {ledger.fmt(totals.debits)} = Σ {ledger.fmt(totals.credits)}
          </span>
        }
      />

      <Card>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
          <div className="col-span-2">
            <Input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar en memos y cuentas…" data-autofocus />
          </div>
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KIND_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          <Select value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="">Todos los canales</option>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABELS[c]}
              </option>
            ))}
          </Select>
          <Select value={sku} onChange={(e) => setSku(e.target.value)}>
            <option value="">Todos los SKU</option>
            {ledger.products.map((p) => (
              <option key={p.sku} value={p.sku}>
                {p.sku}
              </option>
            ))}
          </Select>
          <div className="flex items-center gap-2">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} title="Desde" />
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} title="Hasta" />
          </div>
        </div>
        {(search || kind || channel || sku || from || to) && (
          <div className="mt-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch('');
                setKind('');
                setChannel('');
                setSku('');
                setFrom('');
                setTo('');
              }}
            >
              <Icon name="x" /> Limpiar filtros
            </Button>
          </div>
        )}
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState icon="book" title="Ningún asiento coincide" description="Ajusta los filtros o registra una operación nueva." />
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map((entry) => (
            <EntryCard
              key={entry.id}
              entry={entry}
              ledger={ledger}
              reversal={findReversal(ledger.entries, entry.id)}
              onReverse={() => setReversalTarget(entry.id)}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={reversalTarget !== null}
        title="Reversar asiento"
        message="Se creará un contra-asiento espejo. El asiento original permanece intacto: así funciona la corrección en partida doble."
        confirmLabel="Reversar"
        busy={busy}
        onConfirm={confirmReversal}
        onClose={() => setReversalTarget(null)}
      />
    </div>
  );
}

function EntryCard({
  entry,
  ledger,
  reversal,
  onReverse,
}: {
  entry: JournalEntry;
  ledger: ReturnType<typeof useLedger>;
  reversal?: JournalEntry;
  onReverse: () => void;
}) {
  const kind = effectiveKind(entry);
  const totals = entryTotals(entry.lines);
  const reversed = isReversal(entry) || reversal !== undefined;
  return (
    <article className="rule-double border border-line bg-surface">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="num text-xs text-muted">{entry.meta.seq ? `AS-${String(entry.meta.seq).padStart(6, '0')}` : '—'}</span>
        <Badge tone={kindTone(kind)}>{KIND_LABELS[kind]}</Badge>
        <time className="text-sm text-muted">{formatISOLong(entry.date)}</time>
        <span className="ml-auto max-w-full truncate text-sm">{entry.memo}</span>
      </header>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line/60 text-left">
            <th className="label-caps px-4 py-1.5">Cuenta</th>
            <th className="label-caps py-1.5 pr-4 text-right">Débito</th>
            <th className="label-caps py-1.5 pr-4 text-right">Crédito</th>
          </tr>
        </thead>
        <tbody>
          {entry.lines.map((line, i) => {
            const account = ledger.accountMap.get(line.accountId);
            return (
              <tr key={`${line.accountId}-${i}`} className="border-b border-line/40">
                <td className="px-4 py-1.5">
                  <span className="num text-xs text-muted">{account?.code ?? line.accountId}</span>{' '}
                  {account?.name ?? '(cuenta eliminada)'}
                  {line.memo && <span className="ml-2 text-xs text-muted">· {line.memo}</span>}
                </td>
                <td className="num py-1.5 pr-4 text-right">{line.debit !== 0 ? ledger.fmt(line.debit) : ''}</td>
                <td className="num py-1.5 pr-4 text-right">{line.credit !== 0 ? ledger.fmt(line.credit) : ''}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t border-line">
            <td className="label-caps px-4 py-2">Sumas iguales</td>
            <td className="num py-2 pr-4 text-right font-semibold">{ledger.fmt(totals.debits)}</td>
            <td className="num py-2 pr-4 text-right font-semibold">{ledger.fmt(totals.credits)}</td>
          </tr>
        </tfoot>
      </table>
      <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2">
        {entry.meta.sku && <Badge>SKU {entry.meta.sku}</Badge>}
        {entry.meta.channel && <Badge>{CHANNEL_LABELS[entry.meta.channel as keyof typeof CHANNEL_LABELS] ?? entry.meta.channel}</Badge>}
        {entry.meta.qty !== undefined && <Badge>{entry.meta.qty} u.</Badge>}
        {reversed && <Badge tone="neg">Revertido{reversal?.meta.seq ? ` por AS-${String(reversal.meta.seq).padStart(6, '0')}` : ''}</Badge>}
        {!reversed && entry.meta.kind !== 'reversal' && (
          <Button variant="ghost" size="sm" className="ml-auto" onClick={onReverse}>
            <Icon name="undo" /> Reversar
          </Button>
        )}
      </footer>
    </article>
  );
}
