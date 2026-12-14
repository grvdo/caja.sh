// Catálogo de cuentas contables y canales de venta (constants del núcleo).

import type { Account } from './ledger';

export const CHANNELS = ['whatsapp', 'instagram', 'web', 'direct'] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_LABELS: Record<Channel, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  web: 'Catálogo Web',
  direct: 'Venta directa',
};

export function isChannel(value: string): value is Channel {
  return (CHANNELS as readonly string[]).includes(value);
}

export const ACCOUNT_IDS = {
  CASH: '1000',
  INVENTORY: '1200',
  PAYABLE: '2000',
  EQUITY: '3000',
  REV_WHATSAPP: '4000',
  REV_INSTAGRAM: '4100',
  REV_WEB: '4200',
  REV_DIRECT: '4300',
  REV_OTHER: '4900',
  COGS: '5000',
  ADS: '6000',
  SHIPPING: '6100',
  FEES: '6200',
  PACKAGING: '6300',
  OPEX: '6900',
} as const;

export const REVENUE_ACCOUNT_BY_CHANNEL: Record<Channel, string> = {
  whatsapp: ACCOUNT_IDS.REV_WHATSAPP,
  instagram: ACCOUNT_IDS.REV_INSTAGRAM,
  web: ACCOUNT_IDS.REV_WEB,
  direct: ACCOUNT_IDS.REV_DIRECT,
};

export const EXPENSE_ACCOUNT_IDS = [ACCOUNT_IDS.ADS, ACCOUNT_IDS.SHIPPING, ACCOUNT_IDS.FEES, ACCOUNT_IDS.PACKAGING, ACCOUNT_IDS.OPEX] as const;

export function defaultChart(): Account[] {
  return [
    { id: ACCOUNT_IDS.CASH, code: '1000', name: 'Caja y bancos', type: 'asset' },
    { id: ACCOUNT_IDS.INVENTORY, code: '1200', name: 'Inventario de mercancía', type: 'asset' },
    { id: ACCOUNT_IDS.PAYABLE, code: '2000', name: 'Cuentas por pagar', type: 'liability' },
    { id: ACCOUNT_IDS.EQUITY, code: '3000', name: 'Capital del propietario', type: 'equity' },
    { id: ACCOUNT_IDS.REV_WHATSAPP, code: '4000', name: 'Ventas · WhatsApp', type: 'revenue' },
    { id: ACCOUNT_IDS.REV_INSTAGRAM, code: '4100', name: 'Ventas · Instagram', type: 'revenue' },
    { id: ACCOUNT_IDS.REV_WEB, code: '4200', name: 'Ventas · Catálogo Web', type: 'revenue' },
    { id: ACCOUNT_IDS.REV_DIRECT, code: '4300', name: 'Ventas · Directas', type: 'revenue' },
    { id: ACCOUNT_IDS.REV_OTHER, code: '4900', name: 'Otros ingresos', type: 'revenue' },
    { id: ACCOUNT_IDS.COGS, code: '5000', name: 'Costo de mercancía vendida', type: 'cogs' },
    { id: ACCOUNT_IDS.ADS, code: '6000', name: 'Publicidad y pauta', type: 'expense' },
    { id: ACCOUNT_IDS.SHIPPING, code: '6100', name: 'Envíos y logística', type: 'expense' },
    { id: ACCOUNT_IDS.FEES, code: '6200', name: 'Comisiones de plataforma', type: 'expense' },
    { id: ACCOUNT_IDS.PACKAGING, code: '6300', name: 'Empaques y materiales', type: 'expense' },
    { id: ACCOUNT_IDS.OPEX, code: '6900', name: 'Gastos operativos', type: 'expense' },
  ];
}
