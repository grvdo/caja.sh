// Tipos compartidos de la aplicación (capa neutral: los usan core, db y ui).
export type {
  Account,
  AccountBalance,
  AccountType,
  EntryKind,
  EntryMeta,
  IncomeStatement,
  JournalEntry,
  LedgerLine,
} from './core/ledger';
export type { InventoryLot, InventoryPosition, InventoryState } from './core/inventory';

export interface Product {
  sku: string;
  name: string;
  defaultPriceCents: number;
  createdAt: number;
}

export interface AppSettings {
  theme: 'light' | 'dark';
  currency: string;
  businessName: string;
  lowStockThreshold: number;
  /** Siguiente consecutivo de asiento (AS-000001…). */
  seq: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  currency: 'USD',
  businessName: 'Mi Negocio',
  lowStockThreshold: 3,
  seq: 1,
};

export const CURRENCIES = ['USD', 'EUR', 'MXN', 'COP', 'ARS', 'CLP', 'PEN', 'BRL', 'DOP', 'GTQ'] as const;
