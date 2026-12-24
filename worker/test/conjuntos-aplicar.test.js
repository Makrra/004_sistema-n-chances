import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { aplicarConjuntos, getEstrategia, getJogos, putEstrategia, putJogos } from '../src/routes/jogos.js';
import * as conjuntos from '../src/routes/conjuntos.js';
import { criarBolao, criarParticipacao, criarUsuario } from './fixtures.js';
import { ApiError } from '../src/lib/errors.js';
import { detailPublico } from '../src/routes/public.js';

function req(body, { method = 'POST', url = 'http://t/' } = {}) {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function criarConjunto({
  nome, jogos, loteria = 'quina', tipo = 'SIMPLES', descricao = null, ...comprovante
}) {
  const res = await conjuntos.criar(env, req({
    nome, loteria, jogos, estrategia: { tipo, descricao }, ...comprovante,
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
  it('putEstrategia aceita TERCEIROS e descarta dezenas-base', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const res = await putEstrategia(env, req({
      tipo: 'TERCEIROS', dezenas_base: [1, 2, 3],
    }, { method: 'PUT' }), bolaoId);
    expect(res.status).toBe(200);
    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.tipo).toBe('TERCEIROS');
    expect(estrategia.dezenas_base).toBeNull();
  });

  it('putEstrategia apara o comprovante e trata só espaços como ausência', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await putEstrategia(env, req({
      comprovante_numero: '   ', comprovante_data: '  ', comprovante_horario: ' ',
    }, { method: 'PUT' }), bolaoId);
    let { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.comprovante_numero).toBeNull();
    expect(estrategia.comprovante_data).toBeNull();
    expect(estrategia.comprovante_horario).toBeNull();

    await putEstrategia(env, req({
      comprovante_numero: ' 111 ', comprovante_data: ' 2026-12-14 ', comprovante_horario: ' 19:32 ',
    }, { method: 'PUT' }), bolaoId);
    ({ estrategia } = await (await getEstrategia(env, bolaoId)).json());
    expect(estrategia.comprovante_numero).toBe('111');
    expect(estrategia.comprovante_data).toBe('2026-12-14');
    expect(estrategia.comprovante_horario).toBe('19:32');
  });

  it.each([
    ['comprovante_data', '14/12/2026'],
    ['comprovante_horario', '19h32'],
  ])('putEstrategia recusa %s fora do formato', async (campo, valor) => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await expect(putEstrategia(env, req({ [campo]: valor }, { method: 'PUT' }), bolaoId))
      .rejects.toMatchObject({ status: 400 });
    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia).toBeNull();
  });

  it('dois conjuntos TERCEIROS dão um bolão TERCEIROS', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const p = await criarConjunto({ nome: 'T1', jogos: [A], tipo: 'TERCEIROS' });
    const s = await criarConjunto({ nome: 'T2', jogos: [B], tipo: 'TERCEIROS' });
    await aplicarConjuntos(env, req({ conjunto_ids: [p, s] }), bolaoId);
    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.tipo).toBe('TERCEIROS');
  });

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

  async function bolaoComComprovanteLegado() {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await putEstrategia(env, req({
      tipo: 'SIMPLES', comprovante_numero: '1234567890',
      comprovante_data: '2026-12-18', comprovante_horario: '19:30',
    }, { method: 'PUT' }), bolaoId);
    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.comprovante_numero).toBe('1234567890');
    return bolaoId;
  }

  async function esperarSemComprovanteLegado(bolaoId) {
    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.comprovante_numero).toBeNull();
    expect(estrategia.comprovante_data).toBeNull();
    expect(estrategia.comprovante_horario).toBeNull();
  }

  it('aplicar conjuntos apaga o comprovante legado do bolão', async () => {
    const bolaoId = await bolaoComComprovanteLegado();
    const id = await criarConjunto({ nome: 'Qualquer', jogos: [A] });

    await aplicarConjuntos(env, req({ conjunto_ids: [id] }), bolaoId);

    await esperarSemComprovanteLegado(bolaoId);
  });

  it('salvar jogos digitados apaga o comprovante legado do bolão', async () => {
    const bolaoId = await bolaoComComprovanteLegado();

    await putJogos(env, req({ jogos: [C] }, { method: 'PUT' }), bolaoId);

    await esperarSemComprovanteLegado(bolaoId);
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

  // Sem esta validação, 'remove' (sem o R final) seria tratado como "mantém
  // tudo" e os jogos repetidos entrariam no bolão sem ninguém pedir.
  it('recusa duplicados com valor fora da lista', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const id = await criarConjunto({ nome: 'Qualquer', jogos: [A] });
    try {
      await aplicarConjuntos(env, req({ conjunto_ids: [id], duplicados: 'remove' }), bolaoId);
      throw new Error('deveria ter recusado');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.message).toContain('duplicados');
    }
    expect(await jogosDoBolao(bolaoId)).toEqual([]);
  });

  it('aceita duplicados ausente, tratando como avisar', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const primeiro = await criarConjunto({ nome: 'Primeiro', jogos: [A] });
    const segundo = await criarConjunto({ nome: 'Segundo', jogos: [A] });

    const res = await aplicarConjuntos(env, req({ conjunto_ids: [primeiro, segundo] }), bolaoId);
    expect(res.status).toBe(409);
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

  async function apostasDoBolao(bolaoId) {
    const { results } = await env.DB.prepare(
      `SELECT * FROM bolao_apostas WHERE bolao_id=? ORDER BY ordem`
    ).bind(bolaoId).all();
    return results;
  }

  it('grava uma aposta por conjunto que tem comprovante, na ordem escolhida', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const p = await criarConjunto({ nome: 'P', jogos: [A], comprovante_numero: '111', comprovante_data: '2026-12-14' });
    const s = await criarConjunto({ nome: 'S', jogos: [B] }); // sem comprovante
    const t = await criarConjunto({ nome: 'T', jogos: [C], comprovante_numero: '333' });

    await aplicarConjuntos(env, req({ conjunto_ids: [t, s, p] }), bolaoId);

    const apostas = await apostasDoBolao(bolaoId);
    expect(apostas).toHaveLength(2);
    expect(apostas.map(a => a.comprovante_numero)).toEqual(['333', '111']);
    expect(apostas.map(a => a.ordem)).toEqual([1, 2]);
    expect(apostas[1].comprovante_data).toBe('2026-12-14');
  });

  it('reaplicar substitui as apostas, não acumula', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const p = await criarConjunto({ nome: 'P', jogos: [A], comprovante_numero: '111' });
    const s = await criarConjunto({ nome: 'S', jogos: [B], comprovante_numero: '222' });

    await aplicarConjuntos(env, req({ conjunto_ids: [p, s] }), bolaoId);
    await aplicarConjuntos(env, req({ conjunto_ids: [s] }), bolaoId);

    const apostas = await apostasDoBolao(bolaoId);
    expect(apostas).toHaveLength(1);
    expect(apostas[0].comprovante_numero).toBe('222');
  });

  it('uma aplicação recusada por repetidos não mexe nas apostas que já existiam', async () => {
    const bolaoId = await bolaoComDuasApostas();
    const antes = await apostasDoBolao(bolaoId);
    const r = await criarConjunto({ nome: 'R', jogos: [C], comprovante_numero: '333' });
    const u = await criarConjunto({ nome: 'U', jogos: [C], comprovante_numero: '444' });

    const res = await aplicarConjuntos(env, req({ conjunto_ids: [r, u] }), bolaoId);

    expect(res.status).toBe(409);
    expect(await apostasDoBolao(bolaoId)).toEqual(antes);
  });

  it('aplicar só conjunto sem comprovante apaga as apostas antigas', async () => {
    const bolaoId = await bolaoComDuasApostas();
    const id = await criarConjunto({ nome: 'Sem', jogos: [C] });

    await aplicarConjuntos(env, req({ conjunto_ids: [id] }), bolaoId);

    expect(await apostasDoBolao(bolaoId)).toHaveLength(0);
    expect(await jogosDoBolao(bolaoId)).toEqual([C]);
  });

  it('basta a data ou o horário para o conjunto virar aposta', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const d = await criarConjunto({ nome: 'D', jogos: [A], comprovante_data: '2026-12-14' });
    const h = await criarConjunto({ nome: 'H', jogos: [B], comprovante_horario: '19:30' });

    await aplicarConjuntos(env, req({ conjunto_ids: [d, h] }), bolaoId);

    const apostas = await apostasDoBolao(bolaoId);
    expect(apostas.map(a => [a.comprovante_numero, a.comprovante_data, a.comprovante_horario]))
      .toEqual([[null, '2026-12-14', null], [null, null, '19:30']]);
  });

  it('conjunto sem comprovante nenhum não gera aposta', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const p = await criarConjunto({ nome: 'P', jogos: [A] });
    await aplicarConjuntos(env, req({ conjunto_ids: [p] }), bolaoId);
    expect(await apostasDoBolao(bolaoId)).toHaveLength(0);
  });

  async function bolaoComDuasApostas() {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const p = await criarConjunto({ nome: 'P', jogos: [A], comprovante_numero: '111' });
    const s = await criarConjunto({ nome: 'S', jogos: [B], comprovante_numero: '222' });
    await aplicarConjuntos(env, req({ conjunto_ids: [p, s] }), bolaoId);
    expect(await apostasDoBolao(bolaoId)).toHaveLength(2);
    return bolaoId;
  }

  it('salvar jogos digitados apaga as apostas registradas', async () => {
    const bolaoId = await bolaoComDuasApostas();

    const res = await putJogos(env, req({ jogos: [C] }, { method: 'PUT' }), bolaoId);

    expect(res.status).toBe(200);
    expect(await apostasDoBolao(bolaoId)).toHaveLength(0);
    expect(await jogosDoBolao(bolaoId)).toEqual([C]);
  });

  it('jogos digitados recusados por repetidos não apagam as apostas', async () => {
    const bolaoId = await bolaoComDuasApostas();
    const antes = await apostasDoBolao(bolaoId);

    const res = await putJogos(env, req({ jogos: [C, C] }, { method: 'PUT' }), bolaoId);

    expect(res.status).toBe(409);
    expect(await apostasDoBolao(bolaoId)).toEqual(antes);
    expect(await jogosDoBolao(bolaoId)).toEqual([A, B]);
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

  // O caso acima aplica UM conjunto, e com um só conjunto a resolução da
  // estratégia usa a descrição do próprio conjunto — o nome nunca entra, em
  // nenhuma implementação. O único caminho em que um nome pode vazar é o de
  // tipos divergentes, que exige dois conjuntos; é o que este teste cobre.
  it('não expõe os nomes dos conjuntos quando os tipos divergem', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('XYZ789', bolaoId).run();

    const nomeUm = 'Conjunto-sentinela-aaa111-um';
    const nomeDois = 'Conjunto-sentinela-bbb222-dois';
    const idUm = await criarConjunto({
      nome: nomeUm, jogos: [A], tipo: 'FECHAMENTO', comprovante_numero: '111',
    });
    const idDois = await criarConjunto({
      nome: nomeDois, jogos: [B], tipo: 'SURPRESINHA', comprovante_numero: '222',
    });

    const aplicada = await aplicarConjuntos(env, req({ conjunto_ids: [idUm, idDois] }), bolaoId);
    expect(aplicada.status).toBe(200);

    // Sem participante no bolão, as negativas sobre ele não provariam nada.
    const telefone = '5584900000001';
    const participante = 'Participante-sentinela-ccc333';
    await criarUsuario({ telefone, nome: participante });
    await criarParticipacao({ bolaoId, telefone, valorTotalCentavos: 987654321 });

    // A estratégia gravada realmente caiu no ramo de tipos divergentes: sem
    // isto o teste poderia passar por não ter exercitado o ramo nenhum.
    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.tipo).toBe('SIMPLES');

    const corpo = await (await detailPublico(env, 'XYZ789')).text();
    // O corpo foi populado de verdade: os jogos copiados e os dados legítimos
    // do bolão estão lá. Sem isto, um corpo vazio passaria nas negativas.
    expect(corpo).toContain('"dezenas":[1,2,3,4,5]');
    expect(corpo).toContain('"dezenas":[10,20,30,40,50]');
    expect(corpo).toContain('XYZ789');
    expect(corpo).toContain('quina');
    // As apostas estão no corpo, então as negativas abaixo cobrem esse campo.
    expect(JSON.parse(corpo).apostas.map(a => a.comprovante_numero)).toEqual(['111', '222']);
    // E nenhum nome nem id de conjunto chegou ao público.
    expect(corpo).not.toContain(nomeUm);
    expect(corpo).not.toContain(nomeDois);
    expect(corpo).not.toContain('sentinela');
    expect(corpo).not.toContain(idUm);
    expect(corpo).not.toContain(idDois);
    // Nem telefone, nome ou valor de participação (em centavos ou em reais).
    expect(corpo).not.toContain(telefone);
    expect(corpo).not.toContain(participante);
    expect(corpo).not.toContain('987654321');
    expect(corpo).not.toContain('9876543.21');
  });
});
