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

async function criarConjunto({ nome, jogos, loteria = 'quina', tipo = 'SIMPLES',
  comprovante_numero = null, comprovante_data = null, comprovante_horario = null }) {
  const res = await conjuntos.criar(env, req({
    nome, loteria, jogos, estrategia: { tipo },
    comprovante_numero, comprovante_data, comprovante_horario,
  }, { url: 'http://t/api/conjuntos' }));
  const { conjunto } = await res.json();
  return conjunto.id;
}

const A = [1, 2, 3, 4, 5];
const B = [10, 20, 30, 40, 50];

describe('GET /api/public/boloes/:codigo — apostas registradas', () => {
  it('devolve os comprovantes dos conjuntos aplicados', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    // criarBolao nao tem parametro `codigo`: a coluna e preenchida por UPDATE,
    // como ja fazem os testes existentes (conjuntos-aplicar.test.js).
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880010', bolaoId).run();
    const p = await criarConjunto({ nome: 'P', jogos: [A], comprovante_numero: '111', comprovante_data: '2026-12-14', comprovante_horario: '19:32' });
    const s = await criarConjunto({ nome: 'S', jogos: [B], comprovante_numero: '222' });
    await aplicarConjuntos(env, req({ conjunto_ids: [p, s] }), bolaoId);

    const { apostas } = await (await detailPublico(env, 'QN-88880010')).json();
    expect(apostas).toHaveLength(2);
    expect(apostas[0]).toEqual({
      comprovante_numero: '111', comprovante_data: '2026-12-14', comprovante_horario: '19:32',
    });
  });

  it('as apostas saem por ordem, não por inserção, data ou número', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880013', bolaoId).run();
    const inserir = (ordem, numero, data) => env.DB.prepare(`
      INSERT INTO bolao_apostas (id, bolao_id, ordem, comprovante_numero, comprovante_data, criado_em)
      VALUES (?,?,?,?,?,?)
    `).bind(crypto.randomUUID(), bolaoId, ordem, numero, data, new Date().toISOString()).run();
    // Número e data sobem e descem no meio da sequência: nenhuma ordenação por
    // eles, crescente ou decrescente, reproduz a ordem de escolha.
    await inserir(3, '999', '2026-12-14');
    await inserir(1, '555', '2026-12-07');
    await inserir(2, '111', '2026-12-01');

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

  it('a aposta não carrega id nem nome do conjunto', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    // criarBolao nao tem parametro `codigo`: a coluna e preenchida por UPDATE,
    // como ja fazem os testes existentes (conjuntos-aplicar.test.js).
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880012', bolaoId).run();
    const p = await criarConjunto({ nome: 'NOME-SENTINELA', jogos: [A], comprovante_numero: '111' });
    await aplicarConjuntos(env, req({ conjunto_ids: [p] }), bolaoId);

    const texto = await (await detailPublico(env, 'QN-88880012')).text();
    expect(texto).not.toContain('NOME-SENTINELA');
    expect(texto).not.toContain(p);
    expect(Object.keys(JSON.parse(texto).apostas[0])).toEqual([
      'comprovante_numero', 'comprovante_data', 'comprovante_horario',
    ]);
  });
});

describe('GET /api/boloes/:id — apostas registradas', () => {
  // O admin usa esta lista para avisar que salvar jogos digitados apaga os
  // comprovantes.
  it('devolve as apostas do bolão, ou lista vazia', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    expect((await (await detail(env, bolaoId)).json()).apostas).toEqual([]);

    const p = await criarConjunto({ nome: 'ADM', jogos: [A], comprovante_numero: '111' });
    await aplicarConjuntos(env, req({ conjunto_ids: [p] }), bolaoId);
    expect((await (await detail(env, bolaoId)).json()).apostas).toEqual([
      { comprovante_numero: '111', comprovante_data: null, comprovante_horario: null },
    ]);
  });
});
