
import type { EntryKind, JournalEntry } from '../core/ledger';
import { effectiveKind } from '../core/ledger';
import type { Badge } from './primitives';
import type { IconName } from './icons';

export const KIND_LABELS: Record<EntryKind, string> = {
  sale: 'Venta',
  purchase: 'Compra',
  ad_spend: 'Pauta',
  expense: 'Gasto',
  capital: 'Capital',
  draw: 'Retiro',
  reversal: 'Reversión',
};

export const KIND_ICONS: Record<EntryKind, IconName> = {
  sale: 'bag',
  purchase: 'box',
  ad_spend: 'megaphone',
  expense: 'file',
  capital: 'download',
  draw: 'upload',
  reversal: 'undo',
};

export function kindTone(kind: EntryKind): Parameters<typeof Badge>[0]['tone'] {
  switch (kind) {
    case 'sale':
      return 'pos';
    case 'purchase':
      return 'accent';
    case 'ad_spend':
      return 'warn';
    case 'expense':
      return 'neutral';
    case 'capital':
      return 'pos';
    case 'draw':
      return 'neg';
    case 'reversal':
      return 'neg';
  }
}

export function entryKind(e: JournalEntry): EntryKind {
  return effectiveKind(e);
}
