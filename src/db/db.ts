// Esquema Dexie v1. Las tablas son solo almacenamiento: la verdad contable
// pasa siempre por los planners puros de src/core/posting.ts.

import Dexie, { type Table } from 'dexie';
import type { Account, JournalEntry } from '../core/ledger';
import type { InventoryLot } from '../core/inventory';
import type { Product } from '../types';
import { LEGACY_DB_NAME } from './legacyCompatibility';

export interface SettingRow {
  key: string;
  value: unknown;
}

export class CajaDB extends Dexie {
  accounts!: Table<Account, string>;
  entries!: Table<JournalEntry, string>;
  products!: Table<Product, string>;
  lots!: Table<InventoryLot, string>;
  settings!: Table<SettingRow, string>;

  constructor(name = LEGACY_DB_NAME) {
    super(name);
    this.version(1).stores({
      accounts: 'id, code, type',
      entries: 'id, date, createdAt, meta.kind, meta.sku, meta.channel, meta.reversalOf',
      products: 'sku, name',
      lots: 'id, sku, entryId, date, createdAt',
      settings: 'key',
    });
  }
}

export const db = new CajaDB();
