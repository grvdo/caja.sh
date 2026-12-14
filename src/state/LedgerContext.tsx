// Estado de la app: live-queries de Dexie + derivaciones memoizadas del libro.

import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { computeBalances, incomeStatement, type Account, type AccountBalance, type IncomeStatement, type JournalEntry } from '../core/ledger';
import { computeInventory, inventoryValueCents, type InventoryPosition } from '../core/inventory';
import { formatCents } from '../core/money';
import { readLedgerSnapshot } from '../db/repo';
import { DEFAULT_SETTINGS, type AppSettings, type Product } from '../types';
import type { InventoryLot } from '../core/inventory';

export interface LedgerContextValue {
  settings: AppSettings;
  accounts: Account[];
  accountMap: ReadonlyMap<string, Account>;
  products: Product[];
  productMap: ReadonlyMap<string, Product>;
  entries: JournalEntry[];
  lots: InventoryLot[];
  balances: AccountBalance[];
  balanceOf: (accountId: string) => number;
  inventory: ReadonlyMap<string, InventoryPosition>;
  inventoryOf: (sku: string) => InventoryPosition | undefined;
  inventoryValue: number;
  income: IncomeStatement;
  fmt: (cents: number) => string;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export function LedgerProvider({ children }: { children: ReactNode }) {
  const snapshot = useLiveQuery(() => readLedgerSnapshot(), [], { settings: DEFAULT_SETTINGS, accounts: [], products: [], entries: [], lots: [] });
  const { settings, accounts, products, entries, lots } = snapshot;

  const balances = useMemo(() => computeBalances(entries, accounts), [entries, accounts]);
  const inventory = useMemo(() => computeInventory(entries, lots), [entries, lots]);
  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.sku, p])), [products]);
  const income = useMemo(() => incomeStatement(entries, accounts), [entries, accounts]);

  const balanceOf = useCallback((accountId: string) => balances.find((b) => b.account.id === accountId)?.balance ?? 0, [balances]);
  const inventoryOf = useCallback((sku: string) => inventory.get(sku), [inventory]);
  const fmt = useCallback((cents: number) => formatCents(cents, settings.currency), [settings.currency]);

  const value: LedgerContextValue = {
    settings,
    accounts,
    accountMap,
    products,
    productMap,
    entries,
    lots,
    balances,
    balanceOf,
    inventory,
    inventoryOf,
    inventoryValue: inventoryValueCents(inventory),
    income,
    fmt,
  };
  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

export function useLedger(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) throw new Error('useLedger debe usarse dentro de LedgerProvider');
  return ctx;
}
