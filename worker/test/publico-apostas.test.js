import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { aplicarConjuntos, putEstrategia } from '../src/routes/jogos.js';
import * as conjuntos from '../src/routes/conjuntos.js';
import { detailPublico } from '../src/routes/public.js';
import { detail } from '../src/routes/boloes.js';
import { criarBolao } from './fixtures.js';

function req(body, { method = 'POST', url = 'http://t/' } = {}) {
  return new Request(url, {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
}

async function criarConjunto({ nome, jogos, loteria = 'quina', tipo = 'SIMPLES' }) {
  const res = await conjuntos.criar(env, req({
    nome, loteria, jogos, estrategia: { tipo },
  }, { url: 'http://t/api/conjuntos' }));
  const { conjunto } = await res.json();
  return conjunto.id;
}

async function inserirAposta(bolaoId, {
  ordem, numero = null, data = null, horario = null, conjuntoId = null,
}) {
  await env.DB.prepare(`
    INSERT INTO bolao_apostas (id, bolao_id, ordem, conjunto_id, comprovante_numero,
                               comprovante_data, comprovante_horario, criado_em)
    VALUES (?,?,?,?,?,?,?,?)
  `).bind(crypto.randomUUID(), bolaoId, ordem, conjuntoId, numero, data, horario,
    new Date().toISOString()).run();
}

// Envolve env.DB para guardar as linhas que cada consulta traz do banco. O
// serializador descarta colunas extras, então a resposta HTTP não mostra se a
// consulta as buscou: só olhando as linhas cruas.
function espiarLinhas(envReal) {
  const linhas = [];
  const envolver = stmt => ({
    bind: (...args) => envolver(stmt.bind(...args)),
    all: async () => {
      const res = await stmt.all();
      linhas.push(...res.results);
      return res;
    },
    first: async () => {
      const row = await stmt.first();
      if (row) linhas.push(row);
      return row;
    },
  });
  const DB = { prepare: sql => envolver(envReal.DB.prepare(sql)) };
  return { envEspiao: { ...envReal, DB }, linhas };
}

const A = [1, 2, 3, 4, 5];

describe('GET /api/public/boloes/:codigo — apostas registradas', () => {
  it('devolve os comprovantes das apostas registradas', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    // criarBolao nao tem parametro `codigo`: a coluna e preenchida por UPDATE,
    // como ja fazem os testes existentes (conjuntos-aplicar.test.js).
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880010', bolaoId).run();
    await inserirAposta(bolaoId, { ordem: 1, numero: '111', data: '2026-12-14', horario: '19:32' });
    await inserirAposta(bolaoId, { ordem: 2, numero: '222' });

    const { apostas } = await (await detailPublico(env, 'QN-88880010')).json();
    expect(apostas).toHaveLength(2);
    expect(apostas[0]).toEqual({
      comprovante_numero: '111', comprovante_data: '2026-12-14', comprovante_horario: '19:32',
    });
  });

  it('as apostas saem por ordem, não por inserção, data ou número', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880013', bolaoId).run();
    // Número e data sobem e descem no meio da sequência: nenhuma ordenação por
    // eles, crescente ou decrescente, reproduz a ordem de escolha.
    await inserirAposta(bolaoId, { ordem: 3, numero: '999', data: '2026-12-14' });
    await inserirAposta(bolaoId, { ordem: 1, numero: '555', data: '2026-12-07' });
    await inserirAposta(bolaoId, { ordem: 2, numero: '111', data: '2026-12-01' });

    const { apostas } = await (await detailPublico(env, 'QN-88880013')).json();
    expect(apostas.map(a => a.comprovante_numero)).toEqual(['555', '111', '999']);
  });

  it('o comprovante legado continua aparecendo quando não há apostas', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    // criarBolao nao tem parametro `codigo`: a coluna e preenchida por UPDATE,
    // como ja fazem os testes existentes (conjuntos-aplicar.test.js).
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880011', bolaoId).run();
    await putEstrategia(env, req({
      tipo: 'SIMPLES', comprovante_numero: 'LEGADO-1', comprovante_data: '2026-11-01',
    }, { method: 'PUT' }), bolaoId);

    const corpo = await (await detailPublico(env, 'QN-88880011')).json();
    expect(corpo.apostas).toEqual([]);
    expect(corpo.estrategia.comprovante_numero).toBe('LEGADO-1');
  });

  // Toda aplicação de conjunto vira aposta, inclusive sem comprovante. A página
  // pública existe para MOSTRAR a prova: aposta sem nenhum dos três campos não
  // tem o que exibir e fica de fora da listagem — senão o visitante vê um item
  // em branco sob "Apostas registradas".
  it('aposta sem nenhum comprovante fica fora da listagem pública', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880015', bolaoId).run();
    await inserirAposta(bolaoId, { ordem: 1, numero: '111' });
    await inserirAposta(bolaoId, { ordem: 2 });
    await inserirAposta(bolaoId, { ordem: 3, data: '2026-12-14' });

    const { apostas } = await (await detailPublico(env, 'QN-88880015')).json();
    expect(apostas).toEqual([
      { comprovante_numero: '111', comprovante_data: null, comprovante_horario: null },
      { comprovante_numero: null, comprovante_data: '2026-12-14', comprovante_horario: null },
    ]);
  });

  // Só apostas sem prova: a página não pode mostrar o cabeçalho "Apostas
  // registradas" com nada embaixo, nem esconder o comprovante legado.
  it('bolão só com apostas sem comprovante não devolve aposta alguma', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880016', bolaoId).run();
    await inserirAposta(bolaoId, { ordem: 1 });
    await inserirAposta(bolaoId, { ordem: 2 });

    const { apostas } = await (await detailPublico(env, 'QN-88880016')).json();
    expect(apostas).toEqual([]);
  });

  it('a aposta não carrega id nem nome do conjunto', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    // criarBolao nao tem parametro `codigo`: a coluna e preenchida por UPDATE,
    // como ja fazem os testes existentes (conjuntos-aplicar.test.js).
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880012', bolaoId).run();
    const p = await criarConjunto({ nome: 'NOME-SENTINELA', jogos: [A] });
    await aplicarConjuntos(env, req({ conjuntos: [{ id: p, comprovante_numero: '111' }] }), bolaoId);

    const texto = await (await detailPublico(env, 'QN-88880012')).text();
    expect(texto).not.toContain('NOME-SENTINELA');
    expect(texto).not.toContain(p);
    expect(Object.keys(JSON.parse(texto).apostas[0])).toEqual([
      'comprovante_numero', 'comprovante_data', 'comprovante_horario',
    ]);
  });

  // Primeira camada de privacidade, testada à parte do serializador: trocar o
  // SELECT da rota por SELECT * tem de deixar este teste vermelho.
  it('a consulta pública não busca o conjunto_id no banco', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880014', bolaoId).run();
    const p = await criarConjunto({ nome: 'Origem', jogos: [A] });
    await aplicarConjuntos(env, req({ conjuntos: [{ id: p, comprovante_numero: '111' }] }), bolaoId);

    const { envEspiao, linhas } = espiarLinhas(env);
    await detailPublico(envEspiao, 'QN-88880014');

    // Âncora: sem ela o teste passaria se o espião não visse linha nenhuma.
    expect(linhas.filter(l => l.comprovante_numero === '111')).toHaveLength(1);
    expect(linhas.filter(l => 'conjunto_id' in l)).toEqual([]);
  });
});

describe('GET /api/boloes/:id — apostas registradas', () => {
  // O admin usa esta lista para avisar que salvar jogos digitados apaga os
  // comprovantes.
  it('devolve as apostas do bolão, ou lista vazia', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    expect((await (await detail(env, bolaoId)).json()).apostas).toEqual([]);

    await inserirAposta(bolaoId, { ordem: 1, numero: '111' });
    expect((await (await detail(env, bolaoId)).json()).apostas).toEqual([
      { comprovante_numero: '111', comprovante_data: null, comprovante_horario: null, ordem: 1, conjunto_id: null },
    ]);
  });

  // O admin precisa do vínculo para corrigir um comprovante digitado errado.
  it('devolve o conjunto de origem de cada aposta', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const p = await criarConjunto({ nome: 'Origem', jogos: [A] });
    await aplicarConjuntos(env, req({ conjuntos: [{ id: p, comprovante_numero: '111' }] }), bolaoId);

    const { apostas } = await (await detail(env, bolaoId)).json();
    expect(apostas.map(a => a.conjunto_id)).toEqual([p]);
  });
});
