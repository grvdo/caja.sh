// Repositorio: la única puerta de escritura hacia las tablas contables.
// Cada operación = planner puro + transacción Dexie (leer contexto → plan → persistir).

import { computeInventory, EMPTY_INVENTORY, type InventoryLot, type InventoryPosition, type InventoryState } from '../core/inventory';
import { defaultChart, ACCOUNT_IDS } from '../core/accounts';
import { LedgerError, reverseEntry, validateEntry, type Account, type JournalEntry } from '../core/ledger';
import { newId } from '../core/ids';
import { todayISO } from '../core/dates';
import type { PlannedPost, PostingContext } from '../core/posting';
import { DEFAULT_SETTINGS, type AppSettings, type Product } from '../types';
import { db } from './db';
import { LEGACY_APP_NAME } from './legacyCompatibility';

function isRecord(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v); }
function safeSettings(v: unknown): AppSettings { const s = isRecord(v) ? v : {}; return {
 theme: s.theme === 'dark' || s.theme === 'light' ? s.theme : DEFAULT_SETTINGS.theme,
 currency: typeof s.currency === 'string' && s.currency.length > 0 && s.currency.length <= 8 ? s.currency : DEFAULT_SETTINGS.currency,
 businessName: typeof s.businessName === 'string' && s.businessName.length <= 200 ? s.businessName : DEFAULT_SETTINGS.businessName,
 lowStockThreshold: Number.isSafeInteger(s.lowStockThreshold) && (s.lowStockThreshold as number) >= 0 ? s.lowStockThreshold as number : DEFAULT_SETTINGS.lowStockThreshold,
 seq: Number.isSafeInteger(s.seq) && (s.seq as number) > 0 ? s.seq as number : DEFAULT_SETTINGS.seq }; }
function assertSettings(v: unknown): AppSettings { if (!isRecord(v)) throw new LedgerError('Ajustes del respaldo corruptos');
 if (v.theme !== undefined && v.theme !== 'light' && v.theme !== 'dark') throw new LedgerError('Tema inválido');
 if (v.currency !== undefined && (typeof v.currency !== 'string' || !v.currency || v.currency.length > 8)) throw new LedgerError('Moneda inválida');
 if (v.businessName !== undefined && (typeof v.businessName !== 'string' || v.businessName.length > 200)) throw new LedgerError('Nombre del negocio inválido');
 if (v.lowStockThreshold !== undefined && (!Number.isSafeInteger(v.lowStockThreshold) || (v.lowStockThreshold as number) < 0)) throw new LedgerError('Umbral inválido');
 if (v.seq !== undefined && (!Number.isSafeInteger(v.seq) || (v.seq as number) < 1)) throw new LedgerError('Consecutivo inválido'); return safeSettings(v); }
export async function getSettings(): Promise<AppSettings> { return safeSettings((await db.settings.get('settings'))?.value); }
export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> { return db.transaction('rw', db.settings, async () => {
 const current = safeSettings((await db.settings.get('settings'))?.value); const requested = Number.isSafeInteger(patch.seq) && (patch.seq as number) > 0 ? patch.seq as number : current.seq;
 const next = assertSettings({ ...current, ...patch, seq: Math.max(current.seq, requested) }); await db.settings.put({ key: 'settings', value: next }); return next; }); }
export async function initDB(): Promise<void> { return db.transaction('rw', [db.accounts, db.settings], async () => {
 if ((await db.accounts.count()) === 0) await db.accounts.bulkAdd(defaultChart());
 if (!(await db.settings.get('settings'))) await db.settings.add({ key: 'settings', value: DEFAULT_SETTINGS }); }); }

export function seqLabel(entry: JournalEntry): string {
  return `AS-${String(entry.meta.seq ?? 0).padStart(6, '0')}`;
}

async function readContext(): Promise<{ accounts: Map<string, Account>; products: Map<string, Product>; inventory: Map<string, InventoryPosition>; settings: AppSettings }> {
 const [accounts, products, entries, lots, row] = await Promise.all([db.accounts.toArray(), db.products.toArray(), db.entries.toArray(), db.lots.toArray(), db.settings.get('settings')]);
 return { accounts: new Map(accounts.map(x => [x.id,x])), products: new Map(products.map(x => [x.sku,x])), inventory: computeInventory(entries,lots), settings: safeSettings(row?.value) }; }
export interface LedgerSnapshot { settings: AppSettings; accounts: Account[]; products: Product[]; entries: JournalEntry[]; lots: InventoryLot[] }
export async function readLedgerSnapshot(): Promise<LedgerSnapshot> { return db.transaction('r',[db.settings,db.accounts,db.products,db.entries,db.lots],async()=>{
 const [row,accounts,products,entries,lots]=await Promise.all([db.settings.get('settings'),db.accounts.toArray(),db.products.toArray(),db.entries.orderBy('createdAt').toArray(),db.lots.toArray()]);
 return {settings:safeSettings(row?.value),accounts,products,entries,lots}; }); }

/** Ejecuta un planner puro dentro de una transacción y persiste su resultado. */
export async function commitPlan(build: (ctx: PostingContext) => PlannedPost): Promise<JournalEntry> {
  return db.transaction('rw', [db.entries, db.lots, db.products, db.accounts, db.settings], async () => {
    const snap = await readContext();
    const ctx: PostingContext = {
      accounts: snap.accounts,
      products: snap.products,
      inventoryOf: (sku) => {
        const pos = snap.inventory.get(sku);
        return pos ? { qty: pos.qtyOnHand, valueCents: pos.valueCents } : EMPTY_INVENTORY;
      },
      newId: () => newId('as'),
      seq: snap.settings.seq,
      today: todayISO(),
      now: Date.now(),
    };
    const plan = build(ctx);
    validateEntry(plan.entry, snap.accounts);
    await db.entries.add(plan.entry);
    if (plan.lot) await db.lots.add(plan.lot);
    await db.settings.put({ key: 'settings', value: { ...snap.settings, seq: snap.settings.seq + 1 } });
    return plan.entry;
  });
}

/** Genera y persiste el contra-asiento de un asiento existente. */
export async function commitReversal(entryId: string, date?: string): Promise<JournalEntry> {
  return db.transaction('rw', [db.entries, db.settings], async () => {
    const original = await db.entries.get(entryId);
    if (!original) throw new LedgerError('No existe el asiento que se quiere revertir');
    if (original.meta.kind === 'reversal') throw new LedgerError('No se puede revertir una reversión');
    const existing = await db.entries.where('meta.reversalOf').equals(entryId).first();
    if (existing) throw new LedgerError(`Este asiento ya fue revertido por ${seqLabel(existing as JournalEntry)}`);
    const settings = safeSettings((await db.settings.get('settings'))?.value);
    const reversal = reverseEntry(original, { id: newId('as'), date: date ?? todayISO(), createdAt: Date.now(), seq: settings.seq });
    await db.entries.add(reversal);
    await db.settings.put({ key: 'settings', value: { ...settings, seq: settings.seq + 1 } });
    return reversal;
  });
}

export async function putProduct(product: Product): Promise<void> {
  if (!/^[A-Za-z0-9-]{2,24}$/.test(product.sku)) throw new LedgerError('El SKU debe tener 2–24 caracteres (letras, números o guiones)');
  if (!product.name.trim()) throw new LedgerError('El producto necesita un nombre');
  if (!Number.isSafeInteger(product.defaultPriceCents) || product.defaultPriceCents < 0) throw new LedgerError('Precio inválido');
  await db.products.put(product);
}

// ---------------------------------------------------------------------------
// Respaldos
// ---------------------------------------------------------------------------

export interface BackupPayload { app: 'caja.sh'; schema: number; exportedAt: string; settings: AppSettings; accounts: Account[]; products: Product[]; entries: JournalEntry[]; lots: InventoryLot[] }
export async function buildPayload(): Promise<BackupPayload> { return {app:'caja.sh',schema:1,exportedAt:new Date().toISOString(),...(await readLedgerSnapshot())}; }
const AT=new Set(['asset','liability','equity','revenue','cogs','expense']); const EK=new Set(['sale','purchase','ad_spend','expense','capital','draw','reversal']);
function unique<T>(rows:T[],key:(x:T)=>string,label:string):void { const keys=new Set<string>(); for(const row of rows){const k=key(row);if(!k||keys.has(k))throw new LedgerError(`${label}: clave vacía o duplicada`);keys.add(k);} }
function nextSeq(settings:AppSettings,entries:readonly JournalEntry[]):number{return Math.max(settings.seq,entries.reduce((m,e)=>Math.max(m,e.meta.seq??0),0)+1);}
export function validatePayload(raw: unknown): BackupPayload {
 if(!isRecord(raw))throw new LedgerError('Formato de respaldo inválido');const p=raw;
 if(p.app!=='caja.sh'&&p.app!==LEGACY_APP_NAME)throw new LedgerError('Respaldo no válido para caja.sh');
 if(p.schema!==undefined&&p.schema!==1)throw new LedgerError('Versión de respaldo no soportada');
 if(!Array.isArray(p.accounts)||!Array.isArray(p.entries))throw new LedgerError('Faltan catálogo o libro diario');
 if(p.products!==undefined&&!Array.isArray(p.products)||p.lots!==undefined&&!Array.isArray(p.lots))throw new LedgerError('Colección de respaldo inválida');
 if(p.exportedAt!==undefined&&(typeof p.exportedAt!=='string'||!Number.isFinite(Date.parse(p.exportedAt))))throw new LedgerError('Fecha de exportación inválida');
 const accounts=p.accounts as Account[];for(const x of accounts)if(!isRecord(x)||typeof x.id!=='string'||!x.id.trim()||typeof x.code!=='string'||!x.code.trim()||typeof x.name!=='string'||typeof x.type!=='string'||!AT.has(x.type))throw new LedgerError('Catálogo de cuentas corrupto');
 unique(accounts,x=>x.id,'Cuentas');unique(accounts,x=>x.code,'Códigos');const amap=new Map(accounts.map(x=>[x.id,x]));
 const entries:JournalEntry[]=[];for(const x of p.entries){if(!isRecord(x)||!isRecord(x.meta)||typeof x.meta.kind!=='string'||!EK.has(x.meta.kind))throw new LedgerError('Asiento malformado');if(x.meta.seq!==undefined&&(!Number.isSafeInteger(x.meta.seq)||(x.meta.seq as number)<1))throw new LedgerError('Consecutivo inválido');const e=x as unknown as JournalEntry;validateEntry(e,amap);entries.push(e);}unique(entries,x=>x.id,'Asientos');const ids=new Set(entries.map(x=>x.id));
 const products=(p.products??[]) as Product[];for(const x of products)if(!isRecord(x)||typeof x.sku!=='string'||!/^[A-Za-z0-9-]{2,24}$/.test(x.sku)||typeof x.name!=='string'||!x.name.trim()||!Number.isSafeInteger(x.defaultPriceCents)||(x.defaultPriceCents as number)<0||typeof x.createdAt!=='number'||!Number.isFinite(x.createdAt))throw new LedgerError('Producto corrupto');unique(products,x=>x.sku,'Productos');
 const lots=(p.lots??[]) as InventoryLot[];for(const x of lots)if(!isRecord(x)||typeof x.id!=='string'||!x.id.trim()||typeof x.sku!=='string'||!x.sku.trim()||typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||typeof x.entryId!=='string'||!ids.has(x.entryId)||!Number.isSafeInteger(x.qty)||(x.qty as number)<=0||!Number.isSafeInteger(x.unitCostCents)||(x.unitCostCents as number)<0||typeof x.createdAt!=='number'||!Number.isFinite(x.createdAt))throw new LedgerError('Lotes corruptos');unique(lots,x=>x.id,'Lotes');
 const settings=assertSettings(p.settings===undefined?DEFAULT_SETTINGS:p.settings);settings.seq=nextSeq(settings,entries);return{app:'caja.sh',schema:1,exportedAt:typeof p.exportedAt==='string'?p.exportedAt:new Date().toISOString(),settings,accounts,products,entries,lots}; }
async function mergeAdd<T extends object>(table:{toArray:()=>Promise<T[]>;bulkAdd:(rows:T[])=>Promise<unknown>},rows:T[],key:(x:T)=>string,label:string):Promise<void>{const have=new Map((await table.toArray()).map(x=>[key(x),x]));const add:T[]=[];for(const x of rows){const k=key(x),old=have.get(k);if(old){if(JSON.stringify(old)!==JSON.stringify(x))throw new LedgerError(`Conflicto al fusionar ${label} ${k}`);}else{have.set(k,x);add.push(x);}}if(add.length)await table.bulkAdd(add);}
export async function importPayload(raw:unknown,mode:'replace'|'merge'):Promise<{entries:number;products:number;lots:number}>{if(mode!=='replace'&&mode!=='merge')throw new LedgerError('Modo inválido');const p=validatePayload(raw);await db.transaction('rw',[db.accounts,db.entries,db.products,db.lots,db.settings],async()=>{
 if(mode==='replace'){await Promise.all([db.accounts.clear(),db.entries.clear(),db.products.clear(),db.lots.clear(),db.settings.clear()]);if(p.accounts.length)await db.accounts.bulkAdd(p.accounts);if(p.products.length)await db.products.bulkAdd(p.products);if(p.entries.length)await db.entries.bulkAdd(p.entries);if(p.lots.length)await db.lots.bulkAdd(p.lots);await db.settings.add({key:'settings',value:{...p.settings,seq:nextSeq(p.settings,p.entries)}});}else{await mergeAdd(db.accounts,p.accounts,x=>x.id,'cuenta');await mergeAdd(db.products,p.products,x=>x.sku,'producto');await mergeAdd(db.entries,p.entries,x=>x.id,'asiento');await mergeAdd(db.lots,p.lots,x=>x.id,'lote');const current=safeSettings((await db.settings.get('settings'))?.value);await db.settings.put({key:'settings',value:{...current,seq:nextSeq(current,await db.entries.toArray())}});}});return{entries:p.entries.length,products:p.products.length,lots:p.lots.length};}

export async function resetAll(): Promise<void> {
  await db.transaction('rw', [db.accounts, db.entries, db.products, db.lots, db.settings], async () => {
    await Promise.all([db.accounts.clear(), db.entries.clear(), db.products.clear(), db.lots.clear(), db.settings.clear()]);
    await db.accounts.bulkAdd(defaultChart());
    await db.settings.put({ key: 'settings', value: DEFAULT_SETTINGS });
  });
}

/** Cuenta clave usada por reportes de gasto publicitario. */
export const ADS_ACCOUNT_ID = ACCOUNT_IDS.ADS;
