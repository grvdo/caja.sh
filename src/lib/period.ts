// Rangos de período para reportes (fechas de documento YYYY-MM-DD).

import { monthRange, todayISO } from '../core/dates';
import type { JournalEntry } from '../core/ledger';

export type PeriodPreset = 'month' | 'prev' | 'all' | 'custom';

export interface Period {
  preset: PeriodPreset;
  from: string | null;
  to: string | null;
  label: string;
}

export function makePeriod(preset: PeriodPreset, custom?: { from?: string; to?: string }): Period {
  if (preset === 'all') return { preset, from: null, to: null, label: 'Todo el histórico' };
  if (preset === 'month') {
    const { from, to } = monthRange(todayISO());
    return { preset, from, to, label: 'Este mes' };
  }
  if (preset === 'prev') {
    const d = new Date();
    const prev = new Date(d.getFullYear(), d.getMonth() - 1, 15);
    const { from, to } = monthRange(todayISO(prev));
    return { preset, from, to, label: 'Mes anterior' };
  }
  return { preset: 'custom', from: custom?.from || null, to: custom?.to || null, label: 'Personalizado' };
}

export function inPeriod(date: string, from: string | null, to: string | null): boolean {
  return (from === null || date >= from) && (to === null || date <= to);
}

export function filterByPeriod<T extends JournalEntry>(entries: readonly T[], from: string | null, to: string | null): T[] {
  return entries.filter((e) => inPeriod(e.date, from, to));
}

export function formatPct(pct: number | null): string {
  if (pct === null) return '—';
  return `${(pct * 100).toFixed(1).replace(/\.0$/, '')}%`;
}
