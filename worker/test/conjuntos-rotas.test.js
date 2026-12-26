import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import * as conjuntos from '../src/routes/conjuntos.js';
import { ApiError } from '../src/lib/errors.js';

// As rotas recebem (env, request, params) e devolvem Response — os testes
// chamam os handlers direto, sem passar pelo roteador, porque em produção o
// Cloudflare Access fica na frente e não há o que simular aqui.
function req(body, { method = 'POST', url = 'http://t/api/conjuntos' } = {}) {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const CORPO_VALIDO = {
  nome: 'Fechamento 20 em 6',
  loteria: 'quina',
  estrategia: { tipo: 'FECHAMENTO', dezenas_base: [1, 4, 7, 12], descricao: 'Fechamento 20 dezenas em 6' },
  observacao: 'Montado com o grupo',
  jogos: [[3, 7, 15, 22, 41], [1, 2, 3, 4, 5]],
};

async function criarValido(extra = {}) {
  const res = await conjuntos.criar(env, req({ ...CORPO_VALIDO, ...extra }));
  expect(res.status).toBe(200);
  const { conjunto } = await res.json();
  return conjunto;
}

describe('POST /api/conjuntos', () => {
  it('cria o conjunto com os jogos na ordem enviada', async () => {
    const criado = await criarValido();
    expect(criado.nome).toBe('Fechamento 20 em 6');
    expect(criado.total_jogos).toBe(2);
    expect(criado.jogos.map(j => j.ordem)).toEqual([1, 2]);
    expect(criado.jogos[0].dezenas).toEqual([3, 7, 15, 22, 41]);
    expect(criado.estrategia.tipo).toBe('FECHAMENTO');
  });

  it('recusa nome vazio', async () => {
    await expect(conjuntos.criar(env, req({ ...CORPO_VALIDO, nome: '  ' }))).rejects.toThrow(ApiError);
  });

  it('recusa loteria desconhecida', async () => {
    await expect(conjuntos.criar(env, req({ ...CORPO_VALIDO, loteria: 'raspadinha' }))).rejects.toThrow(ApiError);
  });

  it('recusa tipo de estratégia inválido', async () => {
    const corpo = { ...CORPO_VALIDO, estrategia: { tipo: 'INVENTADO' } };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
  });

  it('recusa jogo que não vale para a loteria do conjunto', async () => {
    // 3 dezenas não servem na quina (mínimo 5).
    const corpo = { ...CORPO_VALIDO, jogos: [[1, 2, 3]] };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
  });

  it('recusa lista de jogos vazia', async () => {
    await expect(conjuntos.criar(env, req({ ...CORPO_VALIDO, jogos: [] }))).rejects.toThrow(ApiError);
  });

  it('recusa nome repetido na mesma loteria com 409', async () => {
    await criarValido();
    try {
      await conjuntos.criar(env, req(CORPO_VALIDO));
      throw new Error('deveria ter recusado');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(409);
    }
  });

  it('aceita o mesmo nome em outra loteria', async () => {
    await criarValido();
    const outro = await criarValido({ loteria: 'mega-sena', jogos: [[1, 2, 3, 4, 5, 6]] });
    expect(outro.loteria).toBe('mega-sena');
  });

  it('aceita o tipo TERCEIROS', async () => {
    const res = await conjuntos.criar(env, req({
      nome: 'Bolão do escritório', loteria: 'quina',
      estrategia: { tipo: 'TERCEIROS' },
      jogos: [[1, 2, 3, 4, 5]],
    }, { url: 'http://t/api/conjuntos' }));
    const { conjunto } = await res.json();
    expect(conjunto.estrategia.tipo).toBe('TERCEIROS');
  });

  it('descarta dezenas-base quando o tipo é TERCEIROS', async () => {
    const res = await conjuntos.criar(env, req({
      nome: 'Terceiros com base', loteria: 'quina',
      estrategia: { tipo: 'TERCEIROS', dezenas_base: [1, 2, 3, 4, 5, 6] },
      jogos: [[1, 2, 3, 4, 5]],
    }, { url: 'http://t/api/conjuntos' }));
    expect(res.status).toBe(200);
    const { conjunto } = await res.json();
    expect(conjunto.estrategia.dezenas_base).toBeNull();
  });
});

describe('GET /api/conjuntos', () => {
  it('lista com a contagem de jogos, sem a lista de jogos', async () => {
    await criarValido();
    const res = await conjuntos.listar(env, req(undefined, { method: 'GET' }));
    const { conjuntos: lista } = await res.json();
    expect(lista).toHaveLength(1);
    expect(lista[0].total_jogos).toBe(2);
    expect(lista[0].jogos).toBeUndefined();
  });

  it('filtra por loteria', async () => {
    await criarValido();
    await criarValido({ loteria: 'mega-sena', jogos: [[1, 2, 3, 4, 5, 6]] });
    const res = await conjuntos.listar(env, req(undefined, { method: 'GET', url: 'http://t/api/conjuntos?loteria=mega-sena' }));
    const { conjuntos: lista } = await res.json();
    expect(lista).toHaveLength(1);
    expect(lista[0].loteria).toBe('mega-sena');
  });
});

describe('PUT /api/conjuntos/:id', () => {
  it('substitui a lista de jogos inteira', async () => {
    const criado = await criarValido();
    const res = await conjuntos.atualizar(env, req({
      ...CORPO_VALIDO, jogos: [[9, 18, 27, 36, 45]],
    }, { method: 'PUT' }), criado.id);
    expect(res.status).toBe(200);

    const detalhe = await (await conjuntos.detalhe(env, criado.id)).json();
    expect(detalhe.conjunto.jogos).toHaveLength(1);
    expect(detalhe.conjunto.jogos[0].dezenas).toEqual([9, 18, 27, 36, 45]);
    expect(detalhe.conjunto.jogos[0].ordem).toBe(1);
  });

  it('grava atualizado_em', async () => {
    const criado = await criarValido();
    await conjuntos.atualizar(env, req({ ...CORPO_VALIDO, observacao: 'outra' }, { method: 'PUT' }), criado.id);
    const detalhe = await (await conjuntos.detalhe(env, criado.id)).json();
    expect(detalhe.conjunto.atualizado_em).toBeTruthy();
    expect(detalhe.conjunto.observacao).toBe('outra');
  });

  it('recusa conjunto inexistente com 404', async () => {
    try {
      await conjuntos.atualizar(env, req(CORPO_VALIDO, { method: 'PUT' }), 'nao-existe');
      throw new Error('deveria ter recusado');
    } catch (err) {
      expect(err.status).toBe(404);
    }
  });
});

describe('arquivamento', () => {
  it('DELETE arquiva e tira da listagem padrão', async () => {
    const criado = await criarValido();
    await conjuntos.arquivar(env, criado.id);

    const padrao = await (await conjuntos.listar(env, req(undefined, { method: 'GET' }))).json();
    expect(padrao.conjuntos).toHaveLength(0);

    const comArquivados = await (await conjuntos.listar(env, req(undefined, {
      method: 'GET', url: 'http://t/api/conjuntos?incluir_arquivados=1',
    }))).json();
    expect(comArquivados.conjuntos).toHaveLength(1);
    expect(comArquivados.conjuntos[0].arquivado_em).toBeTruthy();
  });

  it('desarquivar devolve o conjunto à listagem padrão', async () => {
    const criado = await criarValido();
    await conjuntos.arquivar(env, criado.id);
    await conjuntos.setArquivamento(env, req({ arquivado: false }, { method: 'PUT' }), criado.id);

    const padrao = await (await conjuntos.listar(env, req(undefined, { method: 'GET' }))).json();
    expect(padrao.conjuntos).toHaveLength(1);
    expect(padrao.conjuntos[0].arquivado_em).toBeNull();
  });

  it('arquivar apaga os itens? não — os jogos continuam lá', async () => {
    const criado = await criarValido();
    await conjuntos.arquivar(env, criado.id);
    const detalhe = await (await conjuntos.detalhe(env, criado.id)).json();
    expect(detalhe.conjunto.jogos).toHaveLength(2);
  });
});

describe('lerConjuntos', () => {
  it('devolve na ordem pedida, com os jogos desserializados', async () => {
    const a = await criarValido({ nome: 'A' });
    const b = await criarValido({ nome: 'B', jogos: [[9, 18, 27, 36, 45]] });

    const lidos = await conjuntos.lerConjuntos(env, [b.id, a.id]);
    expect(lidos.map(c => c.nome)).toEqual(['B', 'A']);
    expect(lidos[0].jogos).toEqual([[9, 18, 27, 36, 45]]);
    expect(lidos[1].estrategia_dezenas_base).toEqual([1, 4, 7, 12]);
  });

  it('omite id inexistente em vez de estourar', async () => {
    const a = await criarValido();
    const lidos = await conjuntos.lerConjuntos(env, ['nao-existe', a.id]);
    expect(lidos).toHaveLength(1);
    expect(lidos[0].id).toBe(a.id);
  });
});

// O comprovante pertence à aplicação do conjunto num bolão, não ao conjunto: o
// mesmo conjunto é apostado em vários concursos, cada um com o seu.
describe('o conjunto não guarda comprovante', () => {
  const COMPROVANTE = {
    comprovante_numero: '999', comprovante_data: '2026-12-20', comprovante_horario: '19:30',
  };

  function esperarSemComprovante(conjunto) {
    expect(conjunto).not.toHaveProperty('comprovante_numero');
    expect(conjunto).not.toHaveProperty('comprovante_data');
    expect(conjunto).not.toHaveProperty('comprovante_horario');
  }

  it('ignora comprovante enviado ao criar conjunto', async () => {
    const criado = await criarValido(COMPROVANTE);
    esperarSemComprovante(criado);

    const { conjunto } = await (await conjuntos.detalhe(env, criado.id)).json();
    esperarSemComprovante(conjunto);
    const { conjuntos: lista } = await (await conjuntos.listar(env, req(undefined, { method: 'GET' }))).json();
    esperarSemComprovante(lista[0]);
    const [lido] = await conjuntos.lerConjuntos(env, [criado.id]);
    esperarSemComprovante(lido);
  });

  // A tela antiga segue mandando os campos até ser trocada: ignorar, não recusar.
  it('ignora comprovante enviado ao atualizar, mesmo fora do formato', async () => {
    const criado = await criarValido();
    const res = await conjuntos.atualizar(env, req({
      ...CORPO_VALIDO, observacao: 'nova', ...COMPROVANTE, comprovante_data: '20/12/2026',
    }, { method: 'PUT' }), criado.id);
    expect(res.status).toBe(200);

    const { conjunto } = await (await conjuntos.detalhe(env, criado.id)).json();
    expect(conjunto.observacao).toBe('nova');
    expect(conjunto.atualizado_em).toBeTruthy();
    esperarSemComprovante(conjunto);
  });
});

// lerComprovante continua em uso pelo comprovante de putEstrategia.
describe('lerComprovante', () => {
  it.each(['14/12/2026', '2026-1-4', '2026-12-14T19:32'])('recusa data fora do formato: %s', data => {
    expect(() => conjuntos.lerComprovante({ comprovante_data: data })).toThrow('AAAA-MM-DD');
  });

  it.each(['9:05', '19h32', '19:32:00'])('recusa horario fora do formato: %s', horario => {
    expect(() => conjuntos.lerComprovante({ comprovante_horario: horario })).toThrow('HH:MM');
  });

  it.each([undefined, null, '', '  '])('trata %j como ausência', vazio => {
    expect(conjuntos.lerComprovante({
      comprovante_numero: vazio, comprovante_data: vazio, comprovante_horario: vazio,
    })).toEqual({ comprovanteNumero: null, comprovanteData: null, comprovanteHorario: null });
  });
});
