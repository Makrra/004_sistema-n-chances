import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { aplicarConjuntos, putResultado } from '../src/routes/jogos.js';
import * as conjuntos from '../src/routes/conjuntos.js';
import { criarBolao } from './fixtures.js';

function req(body, { method = 'POST', url = 'http://t/' } = {}) {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function criarConjunto({ nome, jogos, tipo, loteria = 'quina' }) {
  const res = await conjuntos.criar(env, req({
    nome, loteria, jogos, estrategia: { tipo },
  }, { url: 'http://t/api/conjuntos' }));
  const { conjunto } = await res.json();
  return conjunto.id;
}

const A = [1, 2, 3, 4, 5];
const B = [10, 20, 30, 40, 50];
const RESULTADO = { dezenas_sorteadas: [1, 2, 3, 4, 5] };

const aplicar = (bolaoId, ...ids) =>
  aplicarConjuntos(env, req({ conjuntos: ids.map(id => ({ id })) }), bolaoId);

const salvarResultado = (bolaoId, corpo = RESULTADO) =>
  putResultado(env, req(corpo, { method: 'PUT' }), bolaoId);

const arquivadoEm = async id =>
  (await env.DB.prepare(`SELECT arquivado_em FROM conjuntos_jogos WHERE id=?`).bind(id).first()).arquivado_em;

describe('conjunto de terceiros some da lista quando o sorteio sai', () => {
  it('arquiva o conjunto TERCEIROS aplicado ao salvar o resultado', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const t = await criarConjunto({ nome: 'T1', jogos: [A], tipo: 'TERCEIROS' });
    await aplicar(bolaoId, t);

    expect(await arquivadoEm(t)).toBeNull();
    await salvarResultado(bolaoId);
    expect(await arquivadoEm(t)).not.toBeNull();
  });

  it('não arquiva conjuntos de outros tipos aplicados ao mesmo bolão', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const t = await criarConjunto({ nome: 'T1', jogos: [A], tipo: 'TERCEIROS' });
    const s = await criarConjunto({ nome: 'S1', jogos: [B], tipo: 'SIMPLES' });
    await aplicar(bolaoId, t, s);

    await salvarResultado(bolaoId);
    expect(await arquivadoEm(t)).not.toBeNull();
    expect(await arquivadoEm(s)).toBeNull();
  });

  it('não arquiva conjunto TERCEIROS que não foi aplicado a este bolão', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const outro = await criarConjunto({ nome: 'T-outro', jogos: [A], tipo: 'TERCEIROS' });

    await salvarResultado(bolaoId);
    expect(await arquivadoEm(outro)).toBeNull();
  });

  it('não arquiva nada enquanto o resultado não é salvo', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const t = await criarConjunto({ nome: 'T1', jogos: [A], tipo: 'TERCEIROS' });
    await aplicar(bolaoId, t);

    expect(await arquivadoEm(t)).toBeNull();
  });

  it('respeita o desarquivamento manual: corrigir o resultado não arquiva de novo', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const t = await criarConjunto({ nome: 'T1', jogos: [A], tipo: 'TERCEIROS' });
    await aplicar(bolaoId, t);
    await salvarResultado(bolaoId);

    await conjuntos.setArquivamento(env, req({ arquivado: false }, { method: 'PUT' }), t);
    expect(await arquivadoEm(t)).toBeNull();

    await salvarResultado(bolaoId, { dezenas_sorteadas: [1, 2, 3, 4, 6] });
    expect(await arquivadoEm(t)).toBeNull();
  });

  it('o conjunto arquivado sai da lista padrão e continua em incluir_arquivados', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const t = await criarConjunto({ nome: 'T1', jogos: [A], tipo: 'TERCEIROS' });
    await aplicar(bolaoId, t);
    await salvarResultado(bolaoId);

    const ids = async url => (await (await conjuntos.listar(env, new Request(url))).json())
      .conjuntos.map(c => c.id);
    expect(await ids('http://t/api/conjuntos')).not.toContain(t);
    expect(await ids('http://t/api/conjuntos?incluir_arquivados=1')).toContain(t);
  });
});
