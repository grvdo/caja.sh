import { useEffect, useState } from 'react';
import { saveSettings } from './db/repo';
import { useLedger } from './state/LedgerContext';
import { Icon, type IconName } from './ui/icons';
import { Button, Modal, useToast } from './ui/primitives';
import Dashboard from './ui/views/Dashboard';
import SalesView from './ui/views/SalesView';
import InventoryView from './ui/views/InventoryView';
import ExpensesView from './ui/views/ExpensesView';
import JournalView from './ui/views/JournalView';
import ReportsView from './ui/views/ReportsView';
import BackupsView from './ui/views/BackupsView';

export type ViewId = 'dashboard' | 'sales' | 'inventory' | 'expenses' | 'journal' | 'reports' | 'backups';

const NAV: { id: ViewId; label: string; icon: IconName; hint: string }[] = [
  { id: 'dashboard', label: 'Panel', icon: 'layout', hint: 'd' },
  { id: 'sales', label: 'Ventas', icon: 'bag', hint: 'v' },
  { id: 'inventory', label: 'Inventario', icon: 'box', hint: 'c' },
  { id: 'expenses', label: 'Gastos y pauta', icon: 'megaphone', hint: 'p' },
  { id: 'journal', label: 'Libro diario', icon: 'book', hint: 'j' },
  { id: 'reports', label: 'Reportes', icon: 'chart', hint: 'r' },
  { id: 'backups', label: 'Respaldos', icon: 'shield', hint: 'b' },
];

const VIEW_TITLES: Record<ViewId, { label: string; title: string }> = {
  dashboard: { label: 'Panorama', title: 'Panel de control' },
  sales: { label: 'Operación', title: 'Ventas por canal' },
  inventory: { label: 'Operación', title: 'Inventario y compras' },
  expenses: { label: 'Operación', title: 'Gastos, pauta y capital' },
  journal: { label: 'Contabilidad', title: 'Libro diario' },
  reports: { label: 'Contabilidad', title: 'Reportes' },
  backups: { label: 'Datos', title: 'Respaldos y ajustes' },
};

const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: 'v', action: 'Registrar / ir a Ventas' },
  { keys: 'c', action: 'Registrar / ir a Compras e inventario' },
  { keys: 'p', action: 'Registrar pauta publicitaria' },
  { keys: 'g', action: 'Registrar gasto' },
  { keys: 'd', action: 'Panel de control' },
  { keys: 'j', action: 'Libro diario' },
  { keys: 'r', action: 'Reportes' },
  { keys: 'b', action: 'Respaldos' },
  { keys: '/', action: 'Buscar en el libro diario' },
  { keys: 't', action: 'Alternar tema claro/oscuro' },
  { keys: '?', action: 'Mostrar esta ayuda' },
  { keys: 'Esc', action: 'Cerrar diálogos' },
];

export default function App() {
  const ledger = useLedger();
  const { push } = useToast();
  const [view, setView] = useState<ViewId>('dashboard');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', ledger.settings.theme === 'dark');
    try {
      localStorage.setItem('lz-theme', ledger.settings.theme);
    } catch {
      /* almacenamiento no disponible: el tema vivirá solo en IndexedDB */
    }
  }, [ledger.settings.theme]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (e.key === 'Escape') {
        setShortcutsOpen(false);
        return;
      }
      if (typing) return;
      switch (e.key.toLowerCase()) {
        case 'v':
          setView('sales');
          break;
        case 'c':
          setView('inventory');
          break;
        case 'p':
        case 'g':
          setView('expenses');
          break;
        case 'd':
          setView('dashboard');
          break;
        case 'j':
          setView('journal');
          break;
        case 'r':
          setView('reports');
          break;
        case 'b':
          setView('backups');
          break;
        case 't': {
          const next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
          saveSettings({ theme: next }).catch(() => push('No se pudo guardar el tema', 'err'));
          break;
        }
        case '?':
          setShortcutsOpen(true);
          break;
        case '/':
          e.preventDefault();
          setView('journal');
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [push]);

  useEffect(() => {
    document.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, [view]);

  const renderView = () => {
    switch (view) {
      case 'dashboard':
        return <Dashboard onNavigate={setView} />;
      case 'sales':
        return <SalesView />;
      case 'inventory':
        return <InventoryView />;
      case 'expenses':
        return <ExpensesView />;
      case 'journal':
        return <JournalView />;
      case 'reports':
        return <ReportsView />;
      case 'backups':
        return <BackupsView />;
    }
  };

  return (
    <div className="flex min-h-screen">
      
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-surface md:flex">
        <div className="border-b border-line px-5 py-5">
          <p className="font-display text-xl font-bold tracking-tight">
            Ledger<span className="text-accent">Zero</span>
          </p>
          <p className="mt-0.5 text-[11px] uppercase tracking-[0.14em] text-muted">{ledger.settings.businessName}</p>
        </div>
        <nav className="flex-1 overflow-y-auto py-3">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`flex w-full items-center gap-3 border-l-2 px-5 py-2.5 text-sm transition-colors ${
                view === item.id ? 'border-accent bg-line/40 font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <Icon name={item.icon} />
              <span className="flex-1 text-left">{item.label}</span>
              <kbd className="num border border-line px-1.5 text-[10px] text-muted">{item.hint}</kbd>
            </button>
          ))}
        </nav>
        <div className="border-t border-line px-5 py-3 text-[11px] leading-relaxed text-muted">
          Partida doble local-first.
          <br />
          Tus datos nunca salen de este dispositivo.
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        
        <header className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 md:px-8">
            <p className="font-display text-lg font-bold md:hidden">
              Ledger<span className="text-accent">Zero</span>
            </p>
            <div className="hidden md:block">
              <span className="label-caps">{VIEW_TITLES[view].label}</span>
              <h1 className="font-display text-xl leading-tight">{VIEW_TITLES[view].title}</h1>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setShortcutsOpen(true)} aria-label="Atajos de teclado" title="Atajos de teclado (?)">
                <Icon name="keyboard" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  const next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
                  saveSettings({ theme: next }).catch(() => push('No se pudo guardar el tema', 'err'));
                }}
                aria-label="Alternar tema"
                title="Tema (t)"
              >
                <Icon name={ledger.settings.theme === 'dark' ? 'sun' : 'moon'} />
              </Button>
            </div>
          </div>
          
          <nav className="flex gap-1 overflow-x-auto border-t border-line px-2 py-1.5 md:hidden">
            {NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-xs font-medium ${
                  view === item.id ? 'bg-ink text-paper' : 'text-muted'
                }`}
              >
                <Icon name={item.icon} className="h-3.5 w-3.5" />
                {item.label}
              </button>
            ))}
          </nav>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">{renderView()}</main>
      </div>

      <Modal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title="Atajos de teclado" maxWidth="max-w-md">
        <ul className="divide-y divide-line text-sm">
          {SHORTCUTS.map((s) => (
            <li key={s.keys} className="flex items-center justify-between py-2">
              <span>{s.action}</span>
              <kbd className="num border border-line px-2 py-0.5 text-xs">{s.keys}</kbd>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}
