// Márgenes netos reales: Ingresos − COGS − Pauta directa − Pauta general asignada.

import { CHANNEL_LABELS, type Channel } from './accounts';
import { effectiveKind, isReversal, signed, type JournalEntry } from './ledger';
import type { Product } from '../types';

export interface MarginRow {
  sku: string;
  name: string;
  unitsSold: number;
  revenueCents: number;
  cogsCents: number;
  directAdsCents: number;
  allocatedAdsCents: number;
  adsCents: number;
  netMarginCents: number;
  marginPct: number | null;
}

export interface MarginReport {
  rows: MarginRow[];
  generalAdsCents: number;
  unallocatedAdsCents: number;
  totals: {
    unitsSold: number;
    revenueCents: number;
    cogsCents: number;
    directAdsCents: number;
    allocatedAdsCents: number;
    netMarginCents: number;
    marginPct: number | null;
  };
}

/**
 * Márgenes por producto a partir del libro. Las reversas restan (signo −1).
 * La pauta sin SKU se reparte proporcional a los ingresos de cada producto;
 * el residuo de redondeo queda en `unallocatedAdsCents`.
 */
export function productMargins(entries: readonly JournalEntry[], products: readonly Product[]): MarginReport {
  const sales = new Map<string, { units: number; revenue: number; cogs: number }>();
  const directAds = new Map<string, number>();
  let generalAds = 0;

  for (const entry of entries) {
    const kind = effectiveKind(entry);
    const sign = signed(entry);
    if (kind === 'sale' && entry.meta.sku) {
      const sku = entry.meta.sku;
      const row = sales.get(sku) ?? { units: 0, revenue: 0, cogs: 0 };
      row.units += sign * (entry.meta.qty ?? 0);
      row.revenue += sign * (entry.meta.revenueCents ?? 0);
      row.cogs += sign * (entry.meta.cogsCents ?? 0);
      sales.set(sku, row);
    } else if (kind === 'ad_spend') {
      const amount = sign * (entry.meta.amountCents ?? 0);
      if (entry.meta.sku) directAds.set(entry.meta.sku, (directAds.get(entry.meta.sku) ?? 0) + amount);
      else generalAds += amount;
    }
  }

  const totalRevenue = [...sales.values()].reduce((s, r) => s + r.revenue, 0);
  const nameBySku = new Map(products.map((p) => [p.sku, p.name]));

  const skus = new Set<string>([...sales.keys(), ...directAds.keys()]);
  const rows: MarginRow[] = [];
  for (const sku of skus) {
    const s = sales.get(sku) ?? { units: 0, revenue: 0, cogs: 0 };
    const direct = directAds.get(sku) ?? 0;
    const allocated = totalRevenue > 0 ? Math.round(generalAds * (s.revenue / totalRevenue)) : 0;
    const ads = direct + allocated;
    const netMarginCents = s.revenue - s.cogs - ads;
    rows.push({
      sku,
      name: nameBySku.get(sku) ?? sku,
      unitsSold: s.units,
      revenueCents: s.revenue,
      cogsCents: s.cogs,
      directAdsCents: direct,
      allocatedAdsCents: allocated,
      adsCents: ads,
      netMarginCents,
      marginPct: s.revenue > 0 ? netMarginCents / s.revenue : null,
    });
  }
  rows.sort((a, b) => b.revenueCents - a.revenueCents || b.netMarginCents - a.netMarginCents);

  const allocatedTotal = rows.reduce((s, r) => s + r.allocatedAdsCents, 0);
  const totalsRevenue = rows.reduce((s, r) => s + r.revenueCents, 0);
  const totalsMargin = rows.reduce((s, r) => s + r.netMarginCents, 0);
  return {
    rows,
    generalAdsCents: generalAds,
    unallocatedAdsCents: generalAds - allocatedTotal,
    totals: {
      unitsSold: rows.reduce((s, r) => s + r.unitsSold, 0),
      revenueCents: totalsRevenue,
      cogsCents: rows.reduce((s, r) => s + r.cogsCents, 0),
      directAdsCents: rows.reduce((s, r) => s + r.directAdsCents, 0),
      allocatedAdsCents: allocatedTotal,
      netMarginCents: totalsMargin,
      marginPct: totalsRevenue > 0 ? totalsMargin / totalsRevenue : null,
    },
  };
}

export interface ChannelRow {
  channel: Channel;
  label: string;
  unitsSold: number;
  revenueCents: number;
  cogsCents: number;
  adsCents: number;
  netMarginCents: number;
  marginPct: number | null;
}

/** Márgenes por canal (la pauta se atribuye cuando se registró con canal). */
export function channelMargins(entries: readonly JournalEntry[]): ChannelRow[] {
  const rows = new Map<Channel, ChannelRow>();
  const row = (channel: Channel): ChannelRow => {
    let r = rows.get(channel);
    if (!r) {
      r = { channel, label: CHANNEL_LABELS[channel], unitsSold: 0, revenueCents: 0, cogsCents: 0, adsCents: 0, netMarginCents: 0, marginPct: null };
      rows.set(channel, r);
    }
    return r;
  };
  for (const entry of entries) {
    const kind = effectiveKind(entry);
    const sign = signed(entry);
    const channel = entry.meta.channel as Channel | undefined;
    if (kind === 'sale' && channel) {
      const r = row(channel);
      r.unitsSold += sign * (entry.meta.qty ?? 0);
      r.revenueCents += sign * (entry.meta.revenueCents ?? 0);
      r.cogsCents += sign * (entry.meta.cogsCents ?? 0);
    } else if (kind === 'ad_spend' && channel) {
      row(channel).adsCents += sign * (entry.meta.amountCents ?? 0);
    }
  }
  const list = [...rows.values()];
  for (const r of list) {
    r.netMarginCents = r.revenueCents - r.cogsCents - r.adsCents;
    r.marginPct = r.revenueCents > 0 ? r.netMarginCents / r.revenueCents : null;
  }
  return list.sort((a, b) => b.revenueCents - a.revenueCents);
}
