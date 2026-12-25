import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { aplicarConjuntos, editarComprovanteAposta, getJogos } from '../src/routes/jogos.js';
import * as conjuntos from '../src/routes/conjuntos.js';
import { detailPublico } from '../src/routes/public.js';
import { detail } from '../src/routes/boloes.js';
import { criarBolao } from './fixtures.js';

function req(body, { method = 'PATCH', url = 'http://t/' } = {}) {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function criarConjunto({ nome, jogos, loteria = 'quina' }) {
  const res = await conjuntos.criar(env, req({
    nome, loteria, jogos, estrategia: { tipo: 'SIMPLES' },
  }, { method: 'POST', url: 'http://t/api/conjuntos' }));
  const { conjunto } = await res.json();
  return conjunto.id;
}

const A = [1, 2, 3, 4, 5];
const B = [10, 20, 30, 40, 50];

async function apostasDoBolao(bolaoId) {
  const { results } = await env.DB.prepare(
    `SELECT ordem, conjunto_id, comprovante_numero, comprovante_data, comprovante_horario
     FROM bolao_apostas WHERE bolao_id=? ORDER BY ordem`
  ).bind(bolaoId).all();
  return results;
}

async function jogosDoBolao(bolaoId) {
  const { jogos } = await (await getJogos(env, bolaoId)).json();
  return jogos.map(j => j.dezenas);
}

// Dois conjuntos aplicados, com comprovante, para ter aposta vizinha a preservar.
async function cenario({ loteria = 'quina' } = {}) {
  const bolaoId = await criarBolao({ loteria });
  const p1 = await criarConjunto({ nome: `Um ${crypto.randomUUID()}`, jogos: [A], loteria });
  const p2 = await criarConjunto({ nome: `Dois ${crypto.randomUUID()}`, jogos: [B], loteria });
  await aplicarConjuntos(env, req({
    conjuntos: [
      { id: p1, comprovante_numero: '111', comprovante_data: '2026-12-20', comprovante_horario: '19:30' },
      { id: p2, comprovante_numero: '222' },
    ],
  }, { method: 'POST' }), bolaoId);
  return { bolaoId, p1, p2 };
}

describe('PATCH /api/boloes/:id/apostas/:ordem/comprovante', () => {
  it('corrige o comprovante sem tocar nos jogos, na vizinha nem no conjunto_id', async () => {
    const { bolaoId, p1, p2 } = await cenario();
    const jogosAntes = await jogosDoBolao(bolaoId);

    const res = await editarComprovanteAposta(env, req({
      comprovante_numero: ' 999 ', comprovante_data: ' 2026-12-21 ', comprovante_horario: ' 20:45 ',
    }), bolaoId, '1');
    expect(res.status).toBe(200);

    expect(await apostasDoBolao(bolaoId)).toEqual([
      {
        ordem: 1, conjunto_id: p1, comprovante_numero: '999',
        comprovante_data: '2026-12-21', comprovante_horario: '20:45',
      },
      {
        ordem: 2, conjunto_id: p2, comprovante_numero: '222',
        comprovante_data: null, comprovante_horario: null,
      },
    ]);
    expect(await jogosDoBolao(bolaoId)).toEqual(jogosAntes);
  });

  it('limpar os três campos é edição legítima', async () => {
    const { bolaoId } = await cenario();
    const res = await editarComprovanteAposta(env, req({
      comprovante_numero: '', comprovante_data: '', comprovante_horario: '',
    }), bolaoId, '1');
    expect(res.status).toBe(200);

    const [primeira] = await apostasDoBolao(bolaoId);
    expect(primeira).toMatchObject({
      comprovante_numero: null, comprovante_data: null, comprovante_horario: null,
    });
  });

  // O filtro da consulta pública testa IS NOT NULL; a página testa valor falsy.
  // Gravar '' faria a aposta entrar no JSON público sem nada a mostrar.
  it('não grava string vazia: a aposta limpa some do JSON público', async () => {
    const { bolaoId } = await cenario();
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880030', bolaoId).run();

    await editarComprovanteAposta(env, req({
      comprovante_numero: '   ', comprovante_data: '  ', comprovante_horario: ' ',
    }), bolaoId, '1');

    const { results } = await env.DB.prepare(`
      SELECT COUNT(*) AS n FROM bolao_apostas
      WHERE bolao_id=? AND (comprovante_numero='' OR comprovante_data='' OR comprovante_horario='')
    `).bind(bolaoId).all();
    expect(results[0].n).toBe(0);

    const { apostas } = await (await detailPublico(env, 'QN-88880030')).json();
    expect(apostas).toEqual([
      { comprovante_numero: '222', comprovante_data: null, comprovante_horario: null },
    ]);
  });

  it.each([
    ['comprovante_data', '21/12/2026', 'comprovante_data deve estar no formato AAAA-MM-DD.'],
    ['comprovante_horario', '20h45', 'comprovante_horario deve estar no formato HH:MM.'],
  ])('recusa %s fora do formato sem gravar nada', async (campo, valor, mensagem) => {
    const { bolaoId } = await cenario();
    const antes = await apostasDoBolao(bolaoId);

    await expect(editarComprovanteAposta(env, req({ [campo]: valor }), bolaoId, '1'))
      .rejects.toMatchObject({ status: 400, message: mensagem });

    expect(await apostasDoBolao(bolaoId)).toEqual(antes);
  });

  it('não edita aposta de outro bolão', async () => {
    const { bolaoId: bolaoA } = await cenario();
    const { bolaoId: bolaoB } = await cenario();
    const antesB = await apostasDoBolao(bolaoB);

    // Bolão sem aposta alguma: a ordem 1 existe nos outros dois, não aqui.
    const vazio = await criarBolao({ loteria: 'quina' });
    await expect(editarComprovanteAposta(env, req({ comprovante_numero: '777' }), vazio, '1'))
      .rejects.toMatchObject({ status: 404 });

    // E corrigir o bolão A não encosta no B, que tem aposta de mesma ordem.
    await editarComprovanteAposta(env, req({ comprovante_numero: '777' }), bolaoA, '1');
    expect(await apostasDoBolao(bolaoB)).toEqual(antesB);
  });

  it('404 quando o bolão não existe e quando a ordem não existe', async () => {
    const { bolaoId } = await cenario();
    await expect(editarComprovanteAposta(env, req({ comprovante_numero: '1' }), 'nao-existe', '1'))
      .rejects.toMatchObject({ status: 404, message: 'Bolão não encontrado.' });
    await expect(editarComprovanteAposta(env, req({ comprovante_numero: '1' }), bolaoId, '9'))
      .rejects.toMatchObject({ status: 404, message: 'Aposta não encontrada neste bolão.' });
  });

  it('recusa ordem que não é número inteiro positivo', async () => {
    const { bolaoId } = await cenario();
    await expect(editarComprovanteAposta(env, req({ comprovante_numero: '1' }), bolaoId, '0'))
      .rejects.toMatchObject({ status: 400 });
    await expect(editarComprovanteAposta(env, req({ comprovante_numero: '1' }), bolaoId, 'abc'))
      .rejects.toMatchObject({ status: 400 });
  });

  // A tela do admin identifica a aposta pela `ordem`, então ela precisa chegar lá.
  it('o detalhe do admin traz a ordem de cada aposta', async () => {
    const { bolaoId } = await cenario();
    const { apostas } = await (await detail(env, bolaoId)).json();
    expect(apostas.map(a => a.ordem)).toEqual([1, 2]);
  });
});
