import { describe, expect, it } from 'vitest';
import { chaveJogo, detectarRepetidos, normalizarDezenas, planAplicarConjuntos } from '../src/lib/conjuntos.js';

// Conjuntos de quina (5 a 15 dezenas, faixa 1-80) para não brigar com a
// validação por loteria nos casos que não são sobre isso.
function conjunto({
  nome, jogos, tipo = 'SIMPLES', dezenasBase = null, descricao = null, loteria = 'quina',
}) {
  return {
    id: `id-${nome}`,
    nome,
    loteria,
    estrategia_tipo: tipo,
    estrategia_dezenas_base: dezenasBase,
    estrategia_descricao: descricao,
    jogos,
  };
}

const A = [1, 2, 3, 4, 5];
const B = [10, 20, 30, 40, 50];
const C = [11, 22, 33, 44, 55];

describe('normalizarDezenas e chaveJogo', () => {
  it('ordena sem alterar o array original', () => {
    const original = [7, 3, 1];
    expect(normalizarDezenas(original)).toEqual([1, 3, 7]);
    expect(original).toEqual([7, 3, 1]);
  });

  it('dá a mesma chave para o mesmo jogo digitado em ordens diferentes', () => {
    expect(chaveJogo([7, 3, 1])).toBe(chaveJogo([1, 3, 7]));
  });

  it('dá chaves diferentes para jogos diferentes', () => {
    expect(chaveJogo([1, 2, 3, 4, 5])).not.toBe(chaveJogo([1, 2, 3, 4, 6]));
  });
});

describe('planAplicarConjuntos — ordem e concatenação', () => {
  it('concatena na ordem dos conjuntos e na ordem dos jogos dentro deles', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [A, B] }), conjunto({ nome: 'Segundo', jogos: [C] })],
    });
    expect(r.ok).toBe(true);
    expect(r.jogos).toEqual([A, B, C]);
  });

  it('recusa lista de conjuntos vazia', () => {
    const r = planAplicarConjuntos({ loteriaBolao: 'quina', conjuntos: [] });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe('vazio');
  });

  it('recusa conjunto sem nenhum jogo', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Vazio', jogos: [] })],
    });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe('vazio');
  });
});

describe('planAplicarConjuntos — loteria', () => {
  it('recusa conjunto de loteria diferente da do bolão', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'De outra', jogos: [A], loteria: 'mega-sena' })],
    });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe('loteria');
    expect(r.erro).toContain('De outra');
  });

  it('recusa jogo que não vale para a loteria do bolão', () => {
    // 5 dezenas servem na quina, mas a mega-sena exige no mínimo 6.
    const r = planAplicarConjuntos({
      loteriaBolao: 'mega-sena',
      conjuntos: [conjunto({ nome: 'Curto', jogos: [A], loteria: 'mega-sena' })],
    });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe('jogo_invalido');
    expect(r.erro).toContain('Curto');
  });
});

describe('planAplicarConjuntos — jogos repetidos', () => {
  it('avisa sem gravar quando o mesmo jogo está em dois conjuntos', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [A, B] }), conjunto({ nome: 'Segundo', jogos: [A, C] })],
    });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe('duplicados');
    expect(r.jogos).toBeNull();
    expect(r.duplicados).toHaveLength(1);
    expect(r.duplicados[0]).toMatchObject({ dezenas: A, vezes: 2 });
    expect(r.duplicados[0].conjuntos).toEqual(['Primeiro', 'Segundo']);
  });

  it('detecta repetição dentro do mesmo conjunto', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Só ele', jogos: [A, A] })],
    });
    expect(r.ok).toBe(false);
    expect(r.duplicados[0]).toMatchObject({ vezes: 2, conjuntos: ['Só ele'] });
  });

  it('conta como repetido o mesmo jogo em ordem diferente', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [[5, 4, 3, 2, 1]] }), conjunto({ nome: 'Segundo', jogos: [A] })],
    });
    expect(r.ok).toBe(false);
    expect(r.duplicados[0].vezes).toBe(2);
  });

  it("'remover' mantém a primeira ocorrência e descarta as demais", () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      duplicados: 'remover',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [A, B] }), conjunto({ nome: 'Segundo', jogos: [A, C] })],
    });
    expect(r.ok).toBe(true);
    expect(r.jogos).toEqual([A, B, C]);
  });

  it("'manter' preserva as repetições", () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      duplicados: 'manter',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [A] }), conjunto({ nome: 'Segundo', jogos: [A] })],
    });
    expect(r.ok).toBe(true);
    expect(r.jogos).toEqual([A, A]);
  });

  it("'avisar' sem repetição alguma grava normalmente", () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [A] }), conjunto({ nome: 'Segundo', jogos: [B] })],
    });
    expect(r.ok).toBe(true);
    expect(r.duplicados).toEqual([]);
  });
});

describe('planAplicarConjuntos — estratégia', () => {
  it('preserva tipo, dezenas-base e descrição quando há um único conjunto', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({
        nome: 'Fechamento 20 em 6', jogos: [A], tipo: 'FECHAMENTO',
        dezenasBase: [1, 4, 7, 12], descricao: 'Fechamento 20 dezenas em 6',
      })],
    });
    expect(r.estrategia).toEqual({
      tipo: 'FECHAMENTO',
      dezenas_base: [1, 4, 7, 12],
      descricao: 'Fechamento 20 dezenas em 6',
    });
  });

  it('mantém o tipo e junta as descrições quando todos os conjuntos têm o mesmo tipo', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [
        conjunto({ nome: 'F1', jogos: [A], tipo: 'FECHAMENTO', descricao: 'Fechamento A' }),
        conjunto({ nome: 'F2', jogos: [B], tipo: 'FECHAMENTO', descricao: 'Fechamento B' }),
      ],
    });
    expect(r.estrategia.tipo).toBe('FECHAMENTO');
    expect(r.estrategia.descricao).toBe('Fechamento A + Fechamento B');
  });

  it('descarta as dezenas-base quando há mais de um conjunto', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [
        conjunto({ nome: 'F1', jogos: [A], tipo: 'FECHAMENTO', dezenasBase: [1, 4, 7] }),
        conjunto({ nome: 'F2', jogos: [B], tipo: 'FECHAMENTO', dezenasBase: [9, 11] }),
      ],
    });
    expect(r.estrategia.dezenas_base).toBeNull();
  });

  // A descrição vai parar em `bolao_estrategias` e sai na página pública: ela
  // diz o que aconteceu sem nomear nenhum conjunto (spec, seção 6).
  it('cai em SIMPLES sem nomear os conjuntos quando os tipos divergem', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [
        conjunto({ nome: 'Fechamento 20 em 6', jogos: [A], tipo: 'FECHAMENTO' }),
        conjunto({ nome: 'Surpresinhas de outubro', jogos: [B], tipo: 'SURPRESINHA' }),
      ],
    });
    expect(r.estrategia.tipo).toBe('SIMPLES');
    expect(r.estrategia.descricao).toBe('Jogos de mais de um tipo de estratégia.');
    expect(r.estrategia.descricao).not.toContain('Fechamento 20 em 6');
    expect(r.estrategia.descricao).not.toContain('Surpresinhas de outubro');
    expect(r.estrategia.dezenas_base).toBeNull();
  });

  it('deixa a descrição nula quando nenhum conjunto tem descrição e o tipo é único', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'A', jogos: [A] }), conjunto({ nome: 'B', jogos: [B] })],
    });
    expect(r.estrategia.descricao).toBeNull();
  });
});

describe('detectarRepetidos', () => {
  it('devolve vazio quando não há repetidos', () => {
    expect(detectarRepetidos([[1, 2, 3, 4, 5], [10, 20, 30, 40, 50]])).toEqual([]);
  });

  it('ignora a ordem digitada — o jogo é o conjunto de dezenas', () => {
    const r = detectarRepetidos([[1, 2, 3, 4, 5], [5, 4, 3, 2, 1]]);
    expect(r).toHaveLength(1);
    expect(r[0].dezenas).toEqual([1, 2, 3, 4, 5]);
    expect(r[0].vezes).toBe(2);
  });

  it('reporta todas as linhas de cada repetição, 1-based', () => {
    const r = detectarRepetidos([
      [1, 2, 3, 4, 5],
      [10, 20, 30, 40, 50],
      [1, 2, 3, 4, 5],
      [11, 22, 33, 44, 55],
      [1, 2, 3, 4, 5],
    ]);
    expect(r).toHaveLength(1);
    expect(r[0].linhas).toEqual([1, 3, 5]);
    expect(r[0].vezes).toBe(3);
  });

  it('reporta mais de um jogo repetido', () => {
    const r = detectarRepetidos([[1, 2, 3, 4, 5], [10, 20, 30, 40, 50], [1, 2, 3, 4, 5], [10, 20, 30, 40, 50]]);
    expect(r).toHaveLength(2);
    expect(r.map(x => x.linhas)).toEqual([[1, 3], [2, 4]]);
  });

  it('aceita lista vazia', () => {
    expect(detectarRepetidos([])).toEqual([]);
  });
});
