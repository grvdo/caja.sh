
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { Icon, type IconName } from './icons';


type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-paper border border-ink hover:bg-accent hover:border-accent hover:text-accent-ink',
  outline: 'bg-surface border border-line hover:border-ink',
  ghost: 'border border-transparent hover:bg-line/50',
  danger: 'bg-surface border border-neg text-neg hover:bg-neg hover:text-paper',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' }) {
  const sizes = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm';
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 ${sizes} ${BUTTON_VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}


export function Input({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full border border-line bg-transparent px-3 py-2 text-sm outline-none transition-colors placeholder:text-muted focus:border-ink ${className}`}
      {...rest}
    />
  );
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`w-full appearance-none border border-line bg-surface px-3 py-2 text-sm outline-none transition-colors focus:border-ink ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block space-y-1.5 ${className}`}>
      <span className="label-caps block">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}


export function Card({ title, subtitle, actions, children, className = '' }: { title?: string; subtitle?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`border border-line bg-surface ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div>
            {title && <h2 className="font-display text-lg leading-tight">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function SectionHeader({ label, title, actions }: { label: string; title: string; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <span className="label-caps">{label}</span>
        <h1 className="font-display text-2xl md:text-3xl">{title}</h1>
      </div>
      {actions}
    </div>
  );
}

export function StatCard({ label, value, sub, tone = 'default' }: { label: string; value: string; sub?: string; tone?: 'default' | 'pos' | 'neg' }) {
  const valueClass = tone === 'pos' ? 'text-pos' : tone === 'neg' ? 'text-neg' : '';
  return (
    <div className="border border-line bg-surface px-4 py-3.5">
      <span className="label-caps block">{label}</span>
      <p className={`num mt-1 font-display text-2xl md:text-[1.7rem] leading-tight ${valueClass}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'pos' | 'neg' | 'warn' | 'accent'; children: ReactNode }) {
  const tones: Record<string, string> = {
    neutral: 'border-line text-muted',
    pos: 'border-pos text-pos',
    neg: 'border-neg text-neg',
    warn: 'border-warn text-warn',
    accent: 'border-accent text-accent',
  };
  return <span className={`inline-flex items-center border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${tones[tone]}`}>{children}</span>;
}

export function Segmented<T extends string>({ options, value, onChange, className = '' }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={`flex flex-wrap border border-line ${className}`} role="tablist">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={value === opt.value}
          onClick={() => onChange(opt.value)}
          className={`flex-1 whitespace-nowrap px-3 py-1.5 text-xs font-medium transition-colors ${
            value === opt.value ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon = 'file', title, description, action }: { icon?: IconName; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <span className="text-muted">
        <Icon name={icon} className="h-8 w-8" />
      </span>
      <p className="font-display text-lg">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}


export function Modal({ open, onClose, title, children, maxWidth = 'max-w-lg' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; maxWidth?: string }) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className={`relative w-full ${maxWidth} border border-line bg-surface shadow-xl`}>
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="font-display text-lg">{title}</h2>
          <button type="button" onClick={onClose} className="text-muted hover:text-ink" aria-label="Cerrar">
            <Icon name="x" />
          </button>
        </header>
        <div className="max-h-[75vh] overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  danger = false,
  busy = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <div className="space-y-4 text-sm">
        <div>{message}</div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}


interface ToastItem {
  id: number;
  message: string;
  tone: 'ok' | 'err' | 'info';
}

const ToastContext = createContext<{ push: (message: string, tone?: ToastItem['tone']) => void }>({ push: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);
  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] w-80 max-w-[calc(100vw-2rem)] space-y-2">
        {items.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto border bg-surface px-3.5 py-2.5 text-sm shadow-lg ${
              t.tone === 'err' ? 'border-neg' : t.tone === 'ok' ? 'border-pos' : 'border-line'
            }`}
          >
            <span className="mr-2 inline-block align-middle">
              <Icon name={t.tone === 'err' ? 'alert' : t.tone === 'ok' ? 'check' : 'file'} className={`inline h-4 w-4 ${t.tone === 'err' ? 'text-neg' : t.tone === 'ok' ? 'text-pos' : 'text-muted'}`} />
            </span>
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
