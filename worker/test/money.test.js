import { describe, it, expect } from 'vitest';
import { toCentavos, fromCentavos } from '../src/lib/money.js';

// Dinheiro é guardado em centavos (INTEGER) no D1 e trafega em reais no JSON.
// Estes testes fixam o comportamento ATUAL, inclusive onde ele é discutível
// (entrada inválida virando 0) — para que uma mudança futura seja uma
// decisão consciente, e não um acidente.
describe('toCentavos', () => {
  it('converte reais em centavos', () => {
    expect(toCentavos(10)).toBe(1000);
    expect(toCentavos(0.5)).toBe(50);
    expect(toCentavos('25.50')).toBe(2550);
  });

  it('arredonda em vez de truncar', () => {
    expect(toCentavos(10.005)).toBe(1001);
    expect(toCentavos(10.004)).toBe(1000);
  });

  it('não sofre com a imprecisão de ponto flutuante de 0.1 + 0.2', () => {
    // 1.15 * 100 dá 114.99999999999999 em float; Math.round salva.
    expect(toCentavos(1.15)).toBe(115);
    expect(toCentavos(8.37)).toBe(837);
  });

  it('preserva valores negativos (usados em ajustes de extrato)', () => {
    expect(toCentavos(-7.25)).toBe(-725);
  });

  it('devolve 0 para entrada inválida, sem lançar erro', () => {
    // Comportamento atual: silencioso. Se um dia virar erro explícito,
    // este teste falha de propósito e força a decisão.
    expect(toCentavos('abc')).toBe(0);
    expect(toCentavos(undefined)).toBe(0);
    expect(toCentavos(NaN)).toBe(0);
  });

  it('trata null e string vazia como zero (Number() os converte para 0)', () => {
    expect(toCentavos(null)).toBe(0);
    expect(toCentavos('')).toBe(0);
  });
});

describe('fromCentavos', () => {
  it('converte centavos em reais', () => {
    expect(fromCentavos(1000)).toBe(10);
    expect(fromCentavos(2550)).toBe(25.5);
    expect(fromCentavos(1)).toBe(0.01);
  });

  it('devolve null para null ou undefined, distinguindo "sem valor" de zero', () => {
    expect(fromCentavos(null)).toBeNull();
    expect(fromCentavos(undefined)).toBeNull();
    expect(fromCentavos(0)).toBe(0);
  });

  it('preserva negativos', () => {
    expect(fromCentavos(-725)).toBe(-7.25);
  });
});

describe('ida e volta', () => {
  it('não perde valor ao converter reais -> centavos -> reais', () => {
    for (const reais of [0, 0.01, 1.15, 8.37, 25.5, 1234.56]) {
      expect(fromCentavos(toCentavos(reais))).toBe(reais);
    }
  });
});
