import { describe, expect, it } from 'vitest';
import { assertCents, centsToDecimal, formatCents, parseAmountToCents, sumCents, MoneyError } from '../src/core/money';

describe('money — centavos enteros exactos', () => {
  it('parsea montos con punto decimal', () => {
    expect(parseAmountToCents('1234.56')).toBe(123456);
    expect(parseAmountToCents('0.05')).toBe(5);
    expect(parseAmountToCents('12')).toBe(1200);
    expect(parseAmountToCents('0')).toBe(0);
  });

  it('acepta coma decimal (locale es)', () => {
    expect(parseAmountToCents('1234,56')).toBe(123456);
    expect(parseAmountToCents('0,99')).toBe(99);
  });

  it('maneja negativos', () => {
    expect(parseAmountToCents('-9.99')).toBe(-999);
    expect(parseAmountToCents('-100')).toBe(-10000);
  });

  it('evita los errores clásicos de punto flotante', () => {
    // 0.1 + 0.2 = 0.30000000000000004 en binario; el parseo debe dar 30 exactos
    expect(parseAmountToCents(0.1 + 0.2)).toBe(30);
    expect(parseAmountToCents(19.99)).toBe(1999);
    expect(parseAmountToCents(4.35)).toBe(435);
  });

  it('rechaza formatos inválidos', () => {
    expect(() => parseAmountToCents('1.234')).toThrow(MoneyError); // 3 decimales
    expect(() => parseAmountToCents('abc')).toThrow(MoneyError);
    expect(() => parseAmountToCents('')).toThrow(MoneyError);
    expect(() => parseAmountToCents('12.')).toThrow(MoneyError);
    expect(() => parseAmountToCents('1,234.5')).toThrow(MoneyError); // separador de miles
    expect(() => parseAmountToCents(NaN)).toThrow(MoneyError);
    expect(() => parseAmountToCents(Infinity)).toThrow(MoneyError);
  });

  it('assertCents exige enteros seguros', () => {
    expect(assertCents(1500)).toBe(1500);
    expect(() => assertCents(10.5)).toThrow(MoneyError);
    expect(() => assertCents(Number.NaN)).toThrow(MoneyError);
    expect(() => assertCents(2 ** 53)).toThrow(MoneyError); // fuera del rango seguro
  });

  it('sumCents verifica cada sumando', () => {
    expect(sumCents([100, 250, 33])).toBe(383);
    expect(() => sumCents([100, 2.5])).toThrow(MoneyError);
  });

  it('centsToDecimal es la inversa exacta del parseo', () => {
    for (const cents of [0, 1, 99, 100, 123456, -999, -1]) {
      expect(parseAmountToCents(centsToDecimal(cents))).toBe(cents);
    }
    expect(centsToDecimal(123456)).toBe('1234.56');
    expect(centsToDecimal(-50)).toBe('-0.50');
  });

  it('formatea como moneda', () => {
    expect(formatCents(123456, 'USD', 'es-MX')).toContain('1,234.56');
    expect(formatCents(-500, 'USD', 'es-MX')).toContain('5.00');
  });
});


describe('money — límites de enteros seguros', () => {
  it('rechaza montos y sumas fuera del rango representable en centavos', () => {
    expect(() => parseAmountToCents('90071992547409.92')).toThrow(MoneyError);
    expect(() => parseAmountToCents(1e21)).toThrow(MoneyError);
    expect(() => sumCents([Number.MAX_SAFE_INTEGER, 1])).toThrow(MoneyError);
  });
});
