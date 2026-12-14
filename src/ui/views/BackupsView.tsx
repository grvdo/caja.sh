
import { useMemo, useRef, useState } from 'react';
import { decryptBackup, encryptBackup, isEncryptedBackup, PBKDF2_ITERATIONS, type EncryptedBackup } from '../../core/crypto';
import { inventoryCSV, journalCSV, marginsCSV } from '../../core/csv';
import { computeInventory } from '../../core/inventory';
import { productMargins } from '../../core/margin';
import { demoPayload } from '../../db/demo';
import { buildPayload, importPayload, resetAll, saveSettings, validatePayload } from '../../db/repo';
import { downloadFile, PASSWORD_LABELS, passwordScore, timestampSlug } from '../../lib/download';
import { useLedger } from '../../state/LedgerContext';
import { CURRENCIES } from '../../types';
import { Button, Card, ConfirmDialog, Field, Input, SectionHeader, Select, useToast } from '../primitives';
import { Icon } from '../icons';

type ImportStage = 'idle' | 'password' | 'confirm';

export default function BackupsView() {
  const ledger = useLedger();
  const { push } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');

  const [stage, setStage] = useState<ImportStage>('idle');
  const [pendingBox, setPendingBox] = useState<EncryptedBackup | null>(null);
  const [pendingRaw, setPendingRaw] = useState<unknown>(null);
  const [importPassword, setImportPassword] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [importCounts, setImportCounts] = useState<{ entries: number; products: number; lots: number } | null>(null);

  const [confirmDemo, setConfirmDemo] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const score = passwordScore(password);
  const scoreTone = score <= 1 ? 'text-neg' : score === 2 ? 'text-warn' : 'text-pos';

  const margins = useMemo(() => productMargins(ledger.entries, ledger.products), [ledger.entries, ledger.products]);
  const positions = useMemo(() => [...computeInventory(ledger.entries, ledger.lots).values()], [ledger.entries, ledger.lots]);

  const exportEncrypted = async () => {
    try {
      if (!password) throw new Error('Escribe una contraseña para cifrar el respaldo');
      if (password !== password2) throw new Error('Las contraseñas no coinciden');
      setBusy(true);
      const payload = await buildPayload();
      if (payload.entries.length === 0) throw new Error('El libro está vacío: nada que respaldar aún');
      const json = JSON.stringify(payload, null, 2);
      const box = await encryptBackup(json, password);
      downloadFile(`caja-sh-respaldo-${timestampSlug()}.json`, JSON.stringify(box, null, 2), 'application/json');
      push(`Respaldo cifrado descargado (${payload.entries.length} asientos)`, 'ok');
      setPassword('');
      setPassword2('');
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo exportar', 'err');
    } finally {
      setBusy(false);
    }
  };

  const exportPlain = async () => {
    try {
      setBusy(true);
      const payload = await buildPayload();
      downloadFile(`caja-sh-plano-${timestampSlug()}.json`, JSON.stringify(payload, null, 2), 'application/json');
      push('JSON plano descargado (¡sin cifrar, guárdalo con cuidado!)', 'ok');
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo exportar', 'err');
    } finally {
      setBusy(false);
    }
  };

  const downloadCSV = (kind: 'journal' | 'inventory' | 'margins') => {
    try {
      const content =
        kind === 'journal'
          ? journalCSV(ledger.entries, ledger.accounts)
          : kind === 'inventory'
            ? inventoryCSV(positions)
            : marginsCSV(margins);
      downloadFile(`caja-sh-${kind}-${timestampSlug()}.csv`, content, 'text/csv');
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo exportar el CSV', 'err');
    }
  };

  const onPickFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const obj = parsed as { magic?: string } | null;
      if (isEncryptedBackup(obj)) {
        setPendingBox(parsed as EncryptedBackup);
        setPendingRaw(null);
        setImportPassword('');
        setStage('password');
      } else {
        const payload = validatePayload(parsed);
        setPendingRaw(parsed);
        setPendingBox(null);
        setImportCounts({ entries: payload.entries.length, products: payload.products.length, lots: payload.lots.length });
        setStage('confirm');
      }
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo leer el archivo', 'err');
    }
  };

  const tryDecrypt = async () => {
    if (!pendingBox) return;
    try {
      setBusy(true);
      const plain = await decryptBackup(pendingBox, importPassword);
      const parsed: unknown = JSON.parse(plain);
      const payload = validatePayload(parsed);
      setPendingRaw(parsed);
      setImportCounts({ entries: payload.entries.length, products: payload.products.length, lots: payload.lots.length });
      setStage('confirm');
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo descifrar', 'err');
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    if (!pendingRaw) return;
    try {
      setBusy(true);
      const result = await importPayload(pendingRaw, importMode);
      push(`Importación ${importMode === 'replace' ? 'completa' : 'fusionada'}: ${result.entries} asientos`, 'ok');
      setStage('idle');
      setPendingRaw(null);
      setPendingBox(null);
    } catch (e) {
      push(e instanceof Error ? e.message : 'La importación falló', 'err');
    } finally {
      setBusy(false);
    }
  };

  const loadDemo = async () => {
    try {
      setBusy(true);
      await importPayload(demoPayload(), 'replace');
      push('Datos de ejemplo cargados', 'ok');
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo cargar la demo', 'err');
    } finally {
      setBusy(false);
      setConfirmDemo(false);
    }
  };

  const wipeAll = async () => {
    try {
      setBusy(true);
      await resetAll();
      push('Todos los datos fueron borrados', 'ok');
    } catch (e) {
      push(e instanceof Error ? e.message : 'No se pudo borrar', 'err');
    } finally {
      setBusy(false);
      setConfirmReset(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader label="Datos" title="Respaldos y ajustes" actions={<span className="label-caps">Atajo: b</span>} />

      <div className="grid gap-4 lg:grid-cols-2">
        
        <Card title="Exportar respaldo cifrado" subtitle={`AES-GCM · PBKDF2 ${PBKDF2_ITERATIONS.toLocaleString('es-MX')} iteraciones · clave derivada de tu contraseña`}>
          <div className="space-y-3.5">
            <Field label="Contraseña">
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mínimo 8 caracteres" />
            </Field>
            {password && (
              <p className={`text-xs font-medium ${scoreTone}`}>
                Fortaleza: {PASSWORD_LABELS[score]}
              </p>
            )}
            <Field label="Repetir contraseña">
              <Input type="password" value={password2} onChange={(e) => setPassword2(e.target.value)} />
            </Field>
            <Button onClick={exportEncrypted} disabled={busy} className="w-full">
              <Icon name="download" /> Descargar respaldo cifrado
            </Button>
            <p className="text-xs text-muted">
              Si pierdes la contraseña no hay recuperación: es criptografía de verdad. Guarda el archivo .json en varios lugares.
            </p>
            <Button variant="outline" onClick={exportPlain} disabled={busy} className="w-full">
              <Icon name="file" /> Exportar JSON plano (sin cifrar)
            </Button>
          </div>
        </Card>

        
        <Card title="Importar respaldo" subtitle="Detecta automáticamente si el archivo está cifrado">
          <div className="space-y-3.5">
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void onPickFile(file);
                e.target.value = '';
              }}
            />
            <Button variant="outline" onClick={() => fileRef.current?.click()} className="w-full">
              <Icon name="upload" /> Elegir archivo .json
            </Button>
            <p className="text-xs text-muted">
              Modo <strong>reemplazar</strong>: sustituye todo lo actual. Modo <strong>fusionar</strong>: conserva lo actual y agrega lo del respaldo (por id).
            </p>
          </div>
        </Card>

        
        <Card title="Exportar CSV" subtitle="Separador ';' con BOM: abre directo en Excel/Sheets">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Button variant="outline" onClick={() => downloadCSV('journal')}>
              Libro diario
            </Button>
            <Button variant="outline" onClick={() => downloadCSV('inventory')}>
              Inventario
            </Button>
            <Button variant="outline" onClick={() => downloadCSV('margins')}>
              Márgenes
            </Button>
          </div>
        </Card>

        
        <Card title="Ajustes generales">
          <div className="space-y-3.5">
            <Field label="Nombre del negocio">
              <Input
                type="text"
                defaultValue={ledger.settings.businessName}
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (name && name !== ledger.settings.businessName) {
                    void saveSettings({ businessName: name }).then(() => push('Nombre actualizado', 'ok'));
                  }
                }}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Moneda">
                <Select value={ledger.settings.currency} onChange={(e) => void saveSettings({ currency: e.target.value }).then(() => push('Moneda actualizada', 'ok'))}>
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Umbral stock bajo">
                <Input
                  type="text"
                  inputMode="numeric"
                  defaultValue={String(ledger.settings.lowStockThreshold)}
                  onBlur={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isSafeInteger(n) && n >= 0 && n !== ledger.settings.lowStockThreshold) {
                      void saveSettings({ lowStockThreshold: n }).then(() => push('Umbral actualizado', 'ok'));
                    }
                  }}
                />
              </Field>
            </div>
          </div>
        </Card>
      </div>

      
      <Card title="Datos de ejemplo y borrado" subtitle="Acciones irreversibles sobre este navegador">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setConfirmDemo(true)} disabled={busy}>
            <Icon name="sparkles" /> Cargar datos de ejemplo
          </Button>
          <Button variant="danger" onClick={() => setConfirmReset(true)} disabled={busy}>
            <Icon name="trash" /> Borrar todo
          </Button>
        </div>
      </Card>

      
      {stage === 'password' && pendingBox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setStage('idle')} />
          <div className="relative w-full max-w-md border border-line bg-surface p-4">
            <h3 className="font-display text-lg">Respaldo cifrado</h3>
            <p className="mt-1 text-sm text-muted">Creado el {new Date(pendingBox.createdAt).toLocaleString('es-MX')}. Ingresa su contraseña.</p>
            <div className="mt-3 space-y-3">
              <Input
                type="password"
                value={importPassword}
                onChange={(e) => setImportPassword(e.target.value)}
                placeholder="Contraseña del respaldo"
                autoFocus
                onKeyDown={(e) => e.key === 'Enter' && void tryDecrypt()}
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setStage('idle')}>
                  Cancelar
                </Button>
                <Button onClick={() => void tryDecrypt()} disabled={busy || !importPassword}>
                  Descifrar
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={stage === 'confirm'}
        title={importMode === 'replace' ? 'Importar y reemplazar' : 'Importar y fusionar'}
        message={
          <div className="space-y-3">
            {importCounts && (
              <p>
                El respaldo contiene <strong>{importCounts.entries}</strong> asientos, {importCounts.products} productos y {importCounts.lots} lotes.
                {importMode === 'replace' && ' Se sustituirán TODOS los datos actuales.'}
              </p>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              {(['replace', 'merge'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setImportMode(m)}
                  className={`border px-2 py-2 text-xs font-medium ${importMode === m ? 'border-ink bg-ink text-paper' : 'border-line text-muted'}`}
                >
                  {m === 'replace' ? 'Reemplazar todo' : 'Fusionar'}
                </button>
              ))}
            </div>
          </div>
        }
        confirmLabel="Importar"
        busy={busy}
        onConfirm={() => void runImport()}
        onClose={() => {
          setStage('idle');
          setPendingRaw(null);
          setPendingBox(null);
        }}
      />

      <ConfirmDialog
        open={confirmDemo}
        title="Cargar datos de ejemplo"
        message="Se reemplazarán todos los datos actuales por un negocio de demostración con 3 productos, ventas de 21 días, pauta y reversiones."
        confirmLabel="Cargar demo"
        danger
        busy={busy}
        onConfirm={() => void loadDemo()}
        onClose={() => setConfirmDemo(false)}
      />

      <ConfirmDialog
        open={confirmReset}
        title="Borrar todos los datos"
        message="Se eliminarán asientos, productos, inventario y ajustes de este navegador. Exporta un respaldo antes si quieres conservarlos."
        confirmLabel="Borrar todo"
        danger
        busy={busy}
        onConfirm={() => void wipeAll()}
        onClose={() => setConfirmReset(false)}
      />
    </div>
  );
}
