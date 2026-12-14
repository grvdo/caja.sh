// Datos de ejemplo: se generan CON los planners puros sobre un estado de
// inventario en memoria → consistencia contable garantizada por construcción.

import { ACCOUNT_IDS, defaultChart, type Channel } from '../core/accounts';
import { applyPurchase, applySale, EMPTY_INVENTORY, type InventoryLot, type InventoryState } from '../core/inventory';
import { reverseEntry, type JournalEntry } from '../core/ledger';
import { newId } from '../core/ids';
import { todayISO } from '../core/dates';
import { planAdSpend, planCapital, planDraw, planExpense, planPurchase, planSale, type PlannedPost, type PostingContext } from '../core/posting';
import { DEFAULT_SETTINGS, type AppSettings, type Product } from '../types';
import type { BackupPayload } from './repo';

const DAY = 24 * 60 * 60 * 1000;

export function demoPayload(now = Date.now()): BackupPayload {
  const accounts = defaultChart();
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const products: Product[] = [
    { sku: 'TAZA-01', name: 'Taza artesanal esmaltada', defaultPriceCents: 18000, createdAt: now - 30 * DAY },
    { sku: 'LAMP-01', name: 'Lámpara de macramé', defaultPriceCents: 65000, createdAt: now - 30 * DAY },
    { sku: 'SERUM-01', name: 'Sérum facial natural 30 ml', defaultPriceCents: 32000, createdAt: now - 30 * DAY },
  ];
  const productMap = new Map(products.map((p) => [p.sku, p]));
  const inventory = new Map<string, InventoryState>();

  const entries: JournalEntry[] = [];
  const lots: InventoryLot[] = [];
  let seq = 1;
  let clock = now;

  const ctx = (): PostingContext => ({
    accounts: accountMap,
    products: productMap,
    inventoryOf: (sku) => inventory.get(sku) ?? EMPTY_INVENTORY,
    newId: () => newId('as'),
    seq,
    today: todayISO(new Date(clock)),
    now: clock,
  });
  const commit = (plan: PlannedPost): void => {
    entries.push(plan.entry);
    if (plan.lot) lots.push(plan.lot);
    seq += 1;
  };
  const at = (daysAgo: number, minutes: number): number => now - daysAgo * DAY + minutes * 60_000;

  const buy = (daysAgo: number, sku: string, qty: number, unitCostCents: number, paid = true, supplier?: string): void => {
    clock = at(daysAgo, 60);
    const plan = planPurchase(ctx(), { sku, qty, unitCostCents, paid, supplier });
    commit(plan);
    inventory.set(sku, applyPurchase(inventory.get(sku) ?? EMPTY_INVENTORY, qty, unitCostCents));
  };
  const sell = (daysAgo: number, channel: Channel, sku: string, qty: number, unitPriceCents?: number): void => {
    clock = at(daysAgo, 600);
    const plan = planSale(ctx(), { channel, sku, qty, unitPriceCents: unitPriceCents ?? productMap.get(sku)!.defaultPriceCents });
    commit(plan);
    inventory.set(sku, applySale(inventory.get(sku) ?? EMPTY_INVENTORY, qty).state);
  };
  const ads = (daysAgo: number, amountCents: number, channel?: Channel, sku?: string): void => {
    clock = at(daysAgo, 300);
    commit(planAdSpend(ctx(), { amountCents, channel, sku }));
  };
  const spend = (daysAgo: number, expenseAccountId: string, amountCents: number, memo: string): void => {
    clock = at(daysAgo, 420);
    commit(planExpense(ctx(), { expenseAccountId, amountCents, memo }));
  };

  // Apertura y compras
  clock = at(23, 60);
  commit(planCapital(ctx(), { amountCents: 250000, memo: 'Aporte inicial' }));
  buy(22, 'TAZA-01', 30, 4500, true, 'Cerámica Local');
  buy(22, 'LAMP-01', 15, 12000, false, 'Taller Macramé');
  buy(19, 'SERUM-01', 40, 8000, true, 'Cosmética Natural SA');
  buy(12, 'TAZA-01', 20, 5000, true, 'Cerámica Local');

  // Ventas por canal
  sell(21, 'whatsapp', 'TAZA-01', 3);
  sell(21, 'instagram', 'LAMP-01', 1);
  sell(20, 'instagram', 'LAMP-01', 1);
  sell(19, 'whatsapp', 'SERUM-01', 2);
  sell(18, 'web', 'TAZA-01', 2);
  sell(17, 'instagram', 'SERUM-01', 3);
  sell(15, 'direct', 'TAZA-01', 4);
  sell(14, 'web', 'SERUM-01', 4);
  sell(13, 'whatsapp', 'TAZA-01', 3);
  sell(12, 'instagram', 'SERUM-01', 2);
  sell(11, 'direct', 'LAMP-01', 2);
  sell(10, 'whatsapp', 'TAZA-01', 2);
  sell(9, 'web', 'SERUM-01', 5);
  sell(8, 'whatsapp', 'TAZA-01', 5, 15300); // promo −15%
  sell(7, 'direct', 'LAMP-01', 1);
  sell(6, 'web', 'TAZA-01', 3);
  sell(5, 'direct', 'LAMP-01', 2);
  sell(4, 'instagram', 'TAZA-01', 4);
  sell(2, 'whatsapp', 'TAZA-01', 3);
  sell(1, 'web', 'SERUM-01', 4);
  sell(0, 'instagram', 'TAZA-01', 2);

  // Pauta publicitaria (una general por canal y otra atribuida a producto)
  ads(20, 12000, 'instagram');
  ads(16, 8000, 'web', 'SERUM-01');
  ads(13, 15000, 'instagram');
  ads(9, 9000, 'whatsapp');
  ads(5, 11000, 'direct', 'LAMP-01');
  ads(2, 8000, 'instagram');

  // Gastos operativos
  spend(21, ACCOUNT_IDS.SHIPPING, 6000, 'Paquetería semanal');
  spend(14, ACCOUNT_IDS.FEES, 4500, 'Comisión marketplace');
  spend(7, ACCOUNT_IDS.PACKAGING, 5200, 'Cajas y papel');
  spend(1, ACCOUNT_IDS.OPEX, 25000, 'Internet y telefonía');

  // Retiro del propietario
  clock = at(3, 800);
  commit(planDraw(ctx(), { amountCents: 15000, memo: 'Retiro para gastos personales' }));

  // Ejemplo de reversión: se anula la pauta de WhatsApp del día 9
  const adToReverse = entries.find((e) => e.meta.kind === 'ad_spend' && e.meta.channel === 'whatsapp');
  if (adToReverse) {
    clock = at(8, 900);
    const reversal = reverseEntry(adToReverse, { id: newId('as'), createdAt: clock, seq });
    entries.push(reversal);
    seq += 1;
  }

  const settings: AppSettings = { ...DEFAULT_SETTINGS, seq };
  return {
    app: 'caja.sh',
    schema: 1,
    exportedAt: new Date(now).toISOString(),
    settings,
    accounts,
    products,
    entries,
    lots,
  };
}
