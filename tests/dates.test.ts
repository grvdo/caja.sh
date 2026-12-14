import { describe, expect, it } from 'vitest';
import { formatISOLong, isValidISODate, isoAddDays, monthRange } from '../src/core/dates';

describe('dates — validación ISO', () => {
  it('rechaza fechas imposibles y reconoce años bisiestos', () => {
    expect(isValidISODate('2024-02-29')).toBe(true);
    expect(isValidISODate('2023-02-29')).toBe(false);
    expect(isValidISODate('2026-04-31')).toBe(false);
    expect(isValidISODate('2026-13-01')).toBe(false);
  });
  it('suma días gregorianos y rechaza fechas/deltas inválidos', () => {
    expect(isoAddDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(isoAddDays('2024-02-29', 1)).toBe('2024-03-01');
    expect(() => isoAddDays('2026-02-30', 1)).toThrow(RangeError);
    expect(() => isoAddDays('2026-01-01', 0.5)).toThrow(RangeError);
  });
  it('valida también las entradas de formateo y rango', () => {
    expect(monthRange('2026-02-12')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(() => monthRange('2026-02-30')).toThrow(RangeError);
    expect(() => formatISOLong('2026-00-01')).toThrow(RangeError);
  });
});
