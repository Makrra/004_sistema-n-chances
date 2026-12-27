import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { getJogos, putJogos } from '../src/routes/jogos.js';
import * as conjuntos from '../src/routes/conjuntos.js';
import { criarBolao } from './fixtures.js';
import { ApiError } from '../src/lib/errors.js';

function req(body, { method = 'PUT', url = 'http://t/' } = {}) {
  return new Request(url, {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
}

const A = [1, 2, 3, 4, 5];
const B = [10, 20, 30, 40, 50];

describe('PUT /api/boloes/:id/jogos — repetidos', () => {
  it('avisa e não grava nada quando duplicados vem ausente', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const res = await putJogos(env, req({ jogos: [A, B, A] }), bolaoId);
    expect(res.status).toBe(409);
    const corpo = await res.json();
    expect(corpo.ok).toBe(false);
    expect(corpo.duplicados).toHaveLength(1);
    expect(corpo.duplicados[0].linhas).toEqual([1, 3]);

    const { jogos } = await (await getJogos(env, bolaoId)).json();
    expect(jogos).toHaveLength(0);
  });

  it('o 409 não apaga os jogos que o bolão já tinha', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await putJogos(env, req({ jogos: [B] }), bolaoId);
    const res = await putJogos(env, req({ jogos: [A, A] }), bolaoId);
    expect(res.status).toBe(409);

    const { jogos } = await (await getJogos(env, bolaoId)).json();
    expect(jogos.map(j => j.dezenas)).toEqual([B]);
  });

  it('a ordem digitada não esconde a repetição', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const res = await putJogos(env, req({ jogos: [[1, 2, 3, 4, 5], [5, 4, 3, 2, 1]] }), bolaoId);
    expect(res.status).toBe(409);
  });

  it('remover mantém a primeira ocorrência', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await putJogos(env, req({ jogos: [A, B, A], duplicados: 'remover' }), bolaoId);
    const { jogos } = await (await getJogos(env, bolaoId)).json();
    expect(jogos.map(j => j.dezenas)).toEqual([A, B]);
  });

  it('manter grava as duas', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await putJogos(env, req({ jogos: [A, B, A], duplicados: 'manter' }), bolaoId);
    const { jogos } = await (await getJogos(env, bolaoId)).json();
    expect(jogos).toHaveLength(3);
  });

  it('valor inválido de duplicados é 400', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await expect(putJogos(env, req({ jogos: [A, A], duplicados: 'remove' }), bolaoId))
      .rejects.toThrow(ApiError);
  });

  it('sem repetidos, grava normalmente mesmo sem duplicados', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const res = await putJogos(env, req({ jogos: [A, B] }), bolaoId);
    expect(res.status).toBe(200);
  });
});

describe('cadastro de conjunto — repetidos', () => {
  const corpo = (extra = {}) => ({
    nome: 'Com repetido', loteria: 'quina', estrategia: { tipo: 'SIMPLES' },
    jogos: [A, B, A], ...extra,
  });

  it('avisa e não cria o conjunto', async () => {
    const res = await conjuntos.criar(env, req(corpo(), { method: 'POST', url: 'http://t/api/conjuntos' }));
    expect(res.status).toBe(409);
    const { duplicados } = await res.json();
    expect(duplicados[0].linhas).toEqual([1, 3]);

    const lista = await (await conjuntos.listar(env, new Request('http://t/api/conjuntos'))).json();
    expect(lista.conjuntos).toHaveLength(0);
  });

  it('remover cria com os jogos únicos', async () => {
    const res = await conjuntos.criar(env, req(corpo({ duplicados: 'remover' }),
      { method: 'POST', url: 'http://t/api/conjuntos' }));
    const { conjunto } = await res.json();
    expect(conjunto.jogos.map(j => j.dezenas)).toEqual([A, B]);
  });

  it('manter cria com os três', async () => {
    const res = await conjuntos.criar(env, req(corpo({ duplicados: 'manter' }),
      { method: 'POST', url: 'http://t/api/conjuntos' }));
    const { conjunto } = await res.json();
    expect(conjunto.jogos).toHaveLength(3);
  });

  it('atualizar também avisa', async () => {
    const criado = await (await conjuntos.criar(env, req({
      nome: 'Ok', loteria: 'quina', estrategia: { tipo: 'SIMPLES' }, jogos: [A],
    }, { method: 'POST', url: 'http://t/api/conjuntos' }))).json();

    const res = await conjuntos.atualizar(env, req({
      nome: 'Ok', loteria: 'quina', estrategia: { tipo: 'SIMPLES' }, jogos: [A, A],
    }), criado.conjunto.id);
    expect(res.status).toBe(409);
  });

  const criarComB = async () => {
    const res = await conjuntos.criar(env, req(corpo({ nome: 'So B', jogos: [B] }),
      { method: 'POST', url: 'http://t/api/conjuntos' }));
    return (await res.json()).conjunto.id;
  };
  const jogosDoConjunto = async (id) => {
    const { conjunto } = await (await conjuntos.detalhe(env, id)).json();
    return conjunto.jogos.map(j => j.dezenas);
  };

  it('o 409 de atualizar não apaga os jogos que o conjunto já tinha', async () => {
    const id = await criarComB();
    const res = await conjuntos.atualizar(env, req(corpo({ nome: 'So B', jogos: [A, A] })), id);
    expect(res.status).toBe(409);
    expect(await jogosDoConjunto(id)).toEqual([B]);
  });

  it('atualizar com remover grava só os jogos únicos', async () => {
    const id = await criarComB();
    const res = await conjuntos.atualizar(env,
      req(corpo({ nome: 'So B', duplicados: 'remover' })), id);
    const { total } = await res.json();
    expect(total).toBe(2);
    expect(await jogosDoConjunto(id)).toEqual([A, B]);
  });
});
