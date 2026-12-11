import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { aplicarConjuntos, getEstrategia, getJogos, putEstrategia } from '../src/routes/jogos.js';
import * as conjuntos from '../src/routes/conjuntos.js';
import { criarBolao } from './fixtures.js';
import { ApiError } from '../src/lib/errors.js';
import { detailPublico } from '../src/routes/public.js';

function req(body, { method = 'POST', url = 'http://t/' } = {}) {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function criarConjunto({ nome, jogos, loteria = 'quina', tipo = 'SIMPLES', descricao = null }) {
  const res = await conjuntos.criar(env, req({
    nome, loteria, jogos, estrategia: { tipo, descricao },
  }, { url: 'http://t/api/conjuntos' }));
  const { conjunto } = await res.json();
  return conjunto.id;
}

const A = [1, 2, 3, 4, 5];
const B = [10, 20, 30, 40, 50];
const C = [11, 22, 33, 44, 55];

async function jogosDoBolao(bolaoId) {
  const { jogos } = await (await getJogos(env, bolaoId)).json();
  return jogos.map(j => j.dezenas);
}

describe('POST /api/boloes/:id/jogos/conjuntos', () => {
  it('grava os jogos dos conjuntos na ordem escolhida', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const primeiro = await criarConjunto({ nome: 'Primeiro', jogos: [A, B] });
    const segundo = await criarConjunto({ nome: 'Segundo', jogos: [C] });

    const res = await aplicarConjuntos(env, req({ conjunto_ids: [segundo, primeiro] }), bolaoId);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 3 });
    expect(await jogosDoBolao(bolaoId)).toEqual([C, A, B]);
  });

  it('grava a estratégia resolvida a partir dos conjuntos', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const id = await criarConjunto({
      nome: 'Fechamento', jogos: [A], tipo: 'FECHAMENTO', descricao: 'Fechamento 20 em 6',
    });

    await aplicarConjuntos(env, req({ conjunto_ids: [id] }), bolaoId);

    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.tipo).toBe('FECHAMENTO');
    expect(estrategia.descricao).toBe('Fechamento 20 em 6');
  });

  it('preserva o comprovante que já estava no bolão', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await putEstrategia(env, req({
      tipo: 'SIMPLES', comprovante_numero: '1234567890',
      comprovante_data: '2026-12-18', comprovante_horario: '19:30',
    }, { method: 'PUT' }), bolaoId);

    const id = await criarConjunto({ nome: 'Qualquer', jogos: [A] });
    await aplicarConjuntos(env, req({ conjunto_ids: [id] }), bolaoId);

    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.comprovante_numero).toBe('1234567890');
    expect(estrategia.comprovante_data).toBe('2026-12-18');
    expect(estrategia.comprovante_horario).toBe('19:30');
  });

  it('substitui os jogos que o bolão já tinha', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const primeiro = await criarConjunto({ nome: 'Primeiro', jogos: [A] });
    const segundo = await criarConjunto({ nome: 'Segundo', jogos: [B, C] });

    await aplicarConjuntos(env, req({ conjunto_ids: [primeiro] }), bolaoId);
    await aplicarConjuntos(env, req({ conjunto_ids: [segundo] }), bolaoId);

    expect(await jogosDoBolao(bolaoId)).toEqual([B, C]);
  });

  it('devolve 409 com o relatório de repetidos e não grava nada', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const primeiro = await criarConjunto({ nome: 'Primeiro', jogos: [A, B] });
    const segundo = await criarConjunto({ nome: 'Segundo', jogos: [A, C] });

    const res = await aplicarConjuntos(env, req({ conjunto_ids: [primeiro, segundo] }), bolaoId);
    expect(res.status).toBe(409);
    const corpo = await res.json();
    expect(corpo.ok).toBe(false);
    expect(corpo.duplicados).toHaveLength(1);
    expect(corpo.duplicados[0].conjuntos).toEqual(['Primeiro', 'Segundo']);
    expect(await jogosDoBolao(bolaoId)).toEqual([]);
    const estrategia = await env.DB.prepare(`SELECT * FROM bolao_estrategias WHERE bolao_id=?`)
      .bind(bolaoId).first();
    expect(estrategia).toBeNull();
  });

  it("grava sem os repetidos quando mandam 'remover'", async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const primeiro = await criarConjunto({ nome: 'Primeiro', jogos: [A, B] });
    const segundo = await criarConjunto({ nome: 'Segundo', jogos: [A, C] });

    const res = await aplicarConjuntos(env, req({
      conjunto_ids: [primeiro, segundo], duplicados: 'remover',
    }), bolaoId);
    expect(res.status).toBe(200);
    expect(await jogosDoBolao(bolaoId)).toEqual([A, B, C]);
  });

  it("grava com os repetidos quando mandam 'manter'", async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const primeiro = await criarConjunto({ nome: 'Primeiro', jogos: [A] });
    const segundo = await criarConjunto({ nome: 'Segundo', jogos: [A] });

    await aplicarConjuntos(env, req({
      conjunto_ids: [primeiro, segundo], duplicados: 'manter',
    }), bolaoId);
    expect(await jogosDoBolao(bolaoId)).toEqual([A, A]);
  });

  it('recusa conjunto de outra loteria', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const id = await criarConjunto({
      nome: 'Da mega', jogos: [[1, 2, 3, 4, 5, 6]], loteria: 'mega-sena',
    });
    await expect(aplicarConjuntos(env, req({ conjunto_ids: [id] }), bolaoId)).rejects.toThrow(ApiError);
  });

  it('recusa lista de conjuntos vazia', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await expect(aplicarConjuntos(env, req({ conjunto_ids: [] }), bolaoId)).rejects.toThrow(ApiError);
  });

  it('recusa mais de 20 conjuntos de uma vez', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const ids = Array.from({ length: 21 }, (_, i) => `id-${i}`);
    try {
      await aplicarConjuntos(env, req({ conjunto_ids: ids }), bolaoId);
      throw new Error('deveria ter recusado');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.message).toContain('20');
    }
  });

  it('recusa conjunto_ids com item que não é texto', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    try {
      await aplicarConjuntos(env, req({ conjunto_ids: [123] }), bolaoId);
      throw new Error('deveria ter recusado');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
    }
  });

  it('recusa id de conjunto inexistente', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    try {
      await aplicarConjuntos(env, req({ conjunto_ids: ['nao-existe'] }), bolaoId);
      throw new Error('deveria ter recusado');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
    }
  });

  it('recusa bolão inexistente com 404', async () => {
    const id = await criarConjunto({ nome: 'Qualquer', jogos: [A] });
    try {
      await aplicarConjuntos(env, req({ conjunto_ids: [id] }), 'nao-existe');
      throw new Error('deveria ter recusado');
    } catch (err) {
      expect(err.status).toBe(404);
    }
  });
});

// Fronteira de privacidade: a biblioteca de conjuntos é do organizador.
// Depois de aplicar um conjunto, a página pública do bolão mostra os jogos
// (que são cópia) e nada mais — nem o nome do conjunto, nem o id dele.
// O teste usa o detalhe público de verdade (bolão + estratégia + jogos): checar
// só o serializador de resumo não bastaria, porque ele lê uma lista fixa de
// colunas de `boloes` e daria o mesmo resultado com ou sem vazamento.
describe('aplicar conjuntos não vaza nada para a página pública', () => {
  it('não expõe nome nem id de conjunto no detalhe público', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('ABC123', bolaoId).run();
    const nome = 'Nome-secreto-zq81x-do-conjunto';
    const id = await criarConjunto({ nome, jogos: [A], tipo: 'FECHAMENTO', descricao: 'Fechamento público' });
    await aplicarConjuntos(env, req({ conjunto_ids: [id] }), bolaoId);

    const corpo = await (await detailPublico(env, 'ABC123')).text();
    expect(corpo).toContain('"dezenas":[1,2,3,4,5]');
    expect(corpo).toContain('Fechamento público');
    expect(corpo).not.toContain(nome);
    expect(corpo).not.toContain(id);
  });
});
