import { describe, it, expect } from 'vitest';
import { toCotasMeias, fromCotasMeias, valorPorCotasMeias } from '../src/lib/cotas.js';
import { toCentavos } from '../src/lib/money.js';

// Cotas são guardadas em "meias-cotas" (INTEGER): 1 cota inteira = 2.
describe('toCotasMeias', () => {
  it('converte cotas em meias-cotas', () => {
    expect(toCotasMeias(1)).toBe(2);
    expect(toCotasMeias(0.5)).toBe(1);
    expect(toCotasMeias(2.5)).toBe(5);
    expect(toCotasMeias(0)).toBe(0);
  });

  it('aceita string, como vem do JSON do front-end', () => {
    expect(toCotasMeias('1.5')).toBe(3);
  });

  it('arredonda frações que não existem no domínio', () => {
    // Não existe 1/4 de cota: 0.25 vira meia-cota (arredondamento).
    expect(toCotasMeias(0.25)).toBe(1);
    expect(toCotasMeias(0.2)).toBe(0);
  });

  it('devolve 0 para entrada inválida, sem lançar erro', () => {
    expect(toCotasMeias('abc')).toBe(0);
    expect(toCotasMeias(undefined)).toBe(0);
  });
});

describe('fromCotasMeias', () => {
  it('converte meias-cotas de volta em cotas', () => {
    expect(fromCotasMeias(2)).toBe(1);
    expect(fromCotasMeias(1)).toBe(0.5);
    expect(fromCotasMeias(5)).toBe(2.5);
    expect(fromCotasMeias(0)).toBe(0);
  });

  it('não perde valor na ida e volta', () => {
    for (const cotas of [0, 0.5, 1, 1.5, 10, 37.5]) {
      expect(fromCotasMeias(toCotasMeias(cotas))).toBe(cotas);
    }
  });
});

describe('valorPorCotasMeias', () => {
  // A meia cota pode custar mais que a metade da inteira — é por isso que a
  // função recebe os dois preços em vez de dividir por dois.
  const INTEIRA = toCentavos(20); // R$ 20,00
  const MEIA = toCentavos(12); // R$ 12,00 — mais que metade, de propósito

  it('cobra só cotas inteiras quando não há meia', () => {
    expect(valorPorCotasMeias(2, INTEIRA, MEIA)).toBe(2000);
    expect(valorPorCotasMeias(6, INTEIRA, MEIA)).toBe(6000);
  });

  it('usa o preço da meia cota, e não metade da inteira', () => {
    expect(valorPorCotasMeias(1, INTEIRA, MEIA)).toBe(1200);
    // 1,5 cota = uma inteira + uma meia = 20 + 12 = 32, não 30.
    expect(valorPorCotasMeias(3, INTEIRA, MEIA)).toBe(3200);
  });

  it('é zero quando não há cotas', () => {
    expect(valorPorCotasMeias(0, INTEIRA, MEIA)).toBe(0);
  });

  it('funciona quando a meia custa exatamente metade', () => {
    expect(valorPorCotasMeias(3, 2000, 1000)).toBe(3000);
  });

  it('acumula sem deriva de ponto flutuante em somas repetidas', () => {
    // O motivo de tudo ser inteiro: somar 0,1 trezentas vezes em float erra.
    let total = 0;
    for (let i = 0; i < 300; i++) total += valorPorCotasMeias(1, INTEIRA, MEIA);
    expect(total).toBe(300 * 1200);
    expect(Number.isInteger(total)).toBe(true);
  });
});
