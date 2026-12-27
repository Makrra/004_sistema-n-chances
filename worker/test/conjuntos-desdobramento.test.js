import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import * as conjuntos from '../src/routes/conjuntos.js';
import { ApiError } from '../src/lib/errors.js';
import {
  nomeAutomaticoConjunto, prefixoAutomaticoConjunto, prefixoDoNome,
  proximaVersaoConjunto, versaoDoNome,
} from '../src/lib/estrategias.js';

function req(body, { method = 'POST', url = 'http://t/api/conjuntos' } = {}) {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

// Desdobramento de verdade: universo de 22 números, jogos de 6 dezenas, 101
// jogos, garante uma quadra (4 acertos) se o sorteio bater 5 do universo.
const DESDOBRAMENTO = {
  tipo: 'DESDOBRAMENTO',
  universo: 22,
  dezenas_por_jogo: 6,
  jogos_totais: 101,
  garante_acertos: 4,
  acertos_necessarios: 5,
};

const CORPO = {
  nome: 'Desdobramento do grupo',
  loteria: 'mega-sena',
  estrategia: DESDOBRAMENTO,
  jogos: [[1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12]],
};

async function criar(extra = {}) {
  const res = await conjuntos.criar(env, req({ ...CORPO, ...extra }));
  expect(res.status).toBe(200);
  const { conjunto } = await res.json();
  return conjunto;
}

describe('migração 0015 — campos do desdobramento', () => {
  it('acrescenta as cinco colunas a conjuntos_jogos', async () => {
    const cols = await env.DB.prepare(`SELECT name FROM pragma_table_info('conjuntos_jogos')`).all();
    const nomes = cols.results.map(r => r.name);
    expect(nomes).toContain('estrategia_tipo');            // ancora: tabela certa
    expect(nomes).toContain('estrategia_universo');
    expect(nomes).toContain('estrategia_dezenas_por_jogo');
    expect(nomes).toContain('estrategia_jogos_totais');
    expect(nomes).toContain('estrategia_garante_acertos');
    expect(nomes).toContain('estrategia_acertos_necessarios');
  });

  it('não apaga nem renomeia as colunas de estratégia que já existiam', async () => {
    const cols = await env.DB.prepare(`SELECT name FROM pragma_table_info('conjuntos_jogos')`).all();
    const nomes = cols.results.map(r => r.name);
    expect(nomes).toContain('estrategia_dezenas_base');
    expect(nomes).toContain('estrategia_descricao');
  });

  it('aceita um conjunto antigo, sem nenhum campo de desdobramento', async () => {
    await env.DB.prepare(`
      INSERT INTO conjuntos_jogos (id, nome, loteria, estrategia_tipo, criado_em)
      VALUES ('c-antigo','Antigo','quina','SIMPLES','2026-12-01T00:00:00.000Z')
    `).run();
    const row = await env.DB.prepare(`SELECT * FROM conjuntos_jogos WHERE id='c-antigo'`).first();
    expect(row.estrategia_universo).toBeNull();
    expect(row.estrategia_dezenas_por_jogo).toBeNull();
    expect(row.estrategia_jogos_totais).toBeNull();
    expect(row.estrategia_garante_acertos).toBeNull();
    expect(row.estrategia_acertos_necessarios).toBeNull();
  });
});

describe('validação dos campos do desdobramento', () => {
  it('grava e devolve os cinco campos dentro de estrategia', async () => {
    const criado = await criar();
    expect(criado.estrategia).toEqual({
      tipo: 'DESDOBRAMENTO',
      dezenas_base: null,
      descricao: null,
      universo: 22,
      dezenas_por_jogo: 6,
      jogos_totais: 101,
      garante_acertos: 4,
      acertos_necessarios: 5,
    });
  });

  it('aceita desdobramento sem nenhum dos cinco campos', async () => {
    const criado = await criar({ estrategia: { tipo: 'DESDOBRAMENTO' } });
    expect(criado.estrategia.universo).toBeNull();
    expect(criado.estrategia.jogos_totais).toBeNull();
  });

  it('recusa texto no lugar de número', async () => {
    const corpo = { ...CORPO, estrategia: { ...DESDOBRAMENTO, universo: 'vinte e dois' } };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
  });

  it('recusa número não inteiro', async () => {
    const corpo = { ...CORPO, estrategia: { ...DESDOBRAMENTO, jogos_totais: 10.5 } };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
  });

  it('recusa zero e negativo', async () => {
    for (const universo of [0, -3]) {
      const corpo = { ...CORPO, estrategia: { ...DESDOBRAMENTO, universo } };
      await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
    }
  });

  it('recusa universo maior que a faixa da loteria', async () => {
    // Mega-Sena vai até 60.
    const corpo = { ...CORPO, estrategia: { ...DESDOBRAMENTO, universo: 61 } };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(/60/);
  });

  it('recusa dezenas por jogo abaixo do mínimo da loteria', async () => {
    const corpo = { ...CORPO, estrategia: { ...DESDOBRAMENTO, dezenas_por_jogo: 5 } };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(/6/);
  });

  it('recusa dezenas por jogo acima do máximo da loteria', async () => {
    const corpo = { ...CORPO, estrategia: { ...DESDOBRAMENTO, dezenas_por_jogo: 16 } };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(/15/);
  });

  it('recusa acertos necessários maiores que o universo', async () => {
    const corpo = {
      ...CORPO,
      estrategia: { ...DESDOBRAMENTO, universo: 10, acertos_necessarios: 11, garante_acertos: 4 },
    };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
  });

  it('recusa garantir mais acertos do que é preciso acertar', async () => {
    // Não se garante uma quina (5) acertando só 4 números do universo.
    const corpo = {
      ...CORPO,
      estrategia: { ...DESDOBRAMENTO, garante_acertos: 5, acertos_necessarios: 4 },
    };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
  });

  it('aceita garantir exatamente o que é preciso acertar', async () => {
    const criado = await criar({
      estrategia: { ...DESDOBRAMENTO, garante_acertos: 5, acertos_necessarios: 5 },
    });
    expect(criado.estrategia.garante_acertos).toBe(5);
  });

  it('descarta os campos em silêncio quando o tipo não é desdobramento', async () => {
    const criado = await criar({
      nome: 'Simples com lixo',
      estrategia: { ...DESDOBRAMENTO, tipo: 'SIMPLES' },
    });
    expect(criado.estrategia.tipo).toBe('SIMPLES');
    expect(criado.estrategia.universo).toBeNull();
    expect(criado.estrategia.dezenas_por_jogo).toBeNull();
    expect(criado.estrategia.jogos_totais).toBeNull();
    expect(criado.estrategia.garante_acertos).toBeNull();
    expect(criado.estrategia.acertos_necessarios).toBeNull();
  });

  it('não valida os campos de um tipo que os descarta', async () => {
    // universo 999 seria recusado em DESDOBRAMENTO; em TERCEIROS some sem erro.
    const criado = await criar({
      nome: 'Terceiros com lixo',
      estrategia: { tipo: 'TERCEIROS', universo: 999 },
    });
    expect(criado.estrategia.universo).toBeNull();
  });

  it('a atualização também grava e descarta os campos', async () => {
    const criado = await criar({ nome: 'Para editar' });
    const res = await conjuntos.atualizar(env, req({
      ...CORPO,
      nome: 'Para editar',
      estrategia: { ...DESDOBRAMENTO, jogos_totais: 77 },
    }, { method: 'PUT' }), criado.id);
    expect(res.status).toBe(200);
    const det = await (await conjuntos.detalhe(env, criado.id)).json();
    expect(det.conjunto.estrategia.jogos_totais).toBe(77);
  });
});

describe('nomeAutomaticoConjunto', () => {
  it('sigla da loteria + tipo em tres letras, e o _v sempre no fim', () => {
    expect(nomeAutomaticoConjunto('mega-sena', 'SIMPLES', {}, 2)).toBe('MS-SIM_v2');
    expect(nomeAutomaticoConjunto('quina', 'TERCEIROS', {}, 1)).toBe('QN-TER_v1');
    expect(nomeAutomaticoConjunto('lotofacil', 'FECHAMENTO', {}, 1)).toBe('LF-FEC_v1');
    expect(nomeAutomaticoConjunto('dupla-sena', 'SURPRESINHA', {}, 1)).toBe('DS-SUR_v1');
  });

  it('monta o nome completo do desdobramento', () => {
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', {
      universo: 22, dezenasPorJogo: 6, jogosTotais: 101, garanteAcertos: 4, acertosNecessarios: 5,
    }, 1)).toBe('MS-DES_22x6x101_4em5_v1');
  });

  it('omite os campos ausentes, mantendo a ordem dentro do bloco de numeros', () => {
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', {
      universo: 22, dezenasPorJogo: 6, jogosTotais: 101,
    }, 3)).toBe('MS-DES_22x6x101_v3');
    // Sem as dezenas por jogo o bloco encurta sem deslocar nada: ambiguidade
    // aceita de proposito, resolvida pelo _v.
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', {
      universo: 22, jogosTotais: 101,
    }, 4)).toBe('MS-DES_22x101_v4');
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', {}, 5)).toBe('MS-DES_v5');
    expect(nomeAutomaticoConjunto('quina', 'DESDOBRAMENTO', { dezenasPorJogo: 7 }, 1)).toBe('QN-DES_7_v1');
  });

  it('so poe a promessa quando os dois numeros dela vieram', () => {
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', { garanteAcertos: 4 }, 1)).toBe('MS-DES_v1');
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', { acertosNecessarios: 5 }, 1)).toBe('MS-DES_v1');
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', {
      garanteAcertos: 4, acertosNecessarios: 5,
    }, 1)).toBe('MS-DES_4em5_v1');
  });

  it('cai na sigla OT para loteria desconhecida', () => {
    expect(nomeAutomaticoConjunto('raspadinha', 'SIMPLES', {}, 1)).toBe('OT-SIM_v1');
  });

  it('sem versao explicita assume a primeira', () => {
    expect(nomeAutomaticoConjunto('mega-sena', 'SIMPLES')).toBe('MS-SIM_v1');
  });
});

describe('versaoDoNome e proximaVersaoConjunto', () => {
  it('le o numero do fim do nome, inclusive com sufixo de colisao', () => {
    expect(versaoDoNome('MS-DES_22x6x101_4em5_v7')).toBe(7);
    expect(versaoDoNome('MS-SIM_v12')).toBe(12);
    expect(versaoDoNome('MS-SIM_v3-2')).toBe(3);
  });

  it('devolve null para nome sem versao (formato antigo ou digitado a mao)', () => {
    expect(versaoDoNome('MS-DESD-22-6-101-4em5')).toBe(null);
    expect(versaoDoNome('Meu conjunto')).toBe(null);
    expect(versaoDoNome(null)).toBe(null);
  });

  it('separa o prefixo do _v final', () => {
    expect(prefixoDoNome('MS-DES_22x6x101_4em5_v7')).toBe('MS-DES_22x6x101_4em5');
    expect(prefixoDoNome('MS-TER_v1')).toBe('MS-TER');
    // Sufixo de colisao nao entra no prefixo: _v3-2 e a versao 3 do mesmo.
    expect(prefixoDoNome('MS-SIM_v3-2')).toBe('MS-SIM');
    expect(prefixoDoNome('MS-DESD-22-6-101-4em5')).toBe(null);
    expect(prefixoDoNome('Meu conjunto')).toBe(null);
    expect(prefixoDoNome(null)).toBe(null);
  });

  it('a proxima versao e o MAIOR v DAQUELE PREFIXO + 1, nao a quantidade de nomes', () => {
    expect(proximaVersaoConjunto([], 'MS-SIM')).toBe(1);
    expect(proximaVersaoConjunto(['MS-SIM_v1', 'MS-SIM_v2'], 'MS-SIM')).toBe(3);
    // O v2 foi apagado: a proxima ainda e 4, nunca volta para 3.
    expect(proximaVersaoConjunto(['MS-SIM_v1', 'MS-SIM_v3'], 'MS-SIM')).toBe(4);
    // Nomes sem versao nao contam como versao, mas nao derrubam a conta.
    expect(proximaVersaoConjunto(['Meu conjunto', 'MS-DESD-22-6-101', 'MS-SIM_v9'], 'MS-SIM')).toBe(10);
  });

  it('cada estrategia tem sua propria sequencia', () => {
    const naMega = ['MS-DES_22x6x101_4em5_v1', 'MS-DES_22x6x101_4em5_v2', 'MS-SIM_v1'];
    // O caso relatado: o primeiro TERCEIROS da loteria e _v1, e nao _v4 por
    // haver tres conjuntos de outras estrategias na mesma loteria.
    expect(proximaVersaoConjunto(naMega, 'MS-TER')).toBe(1);
    // O desdobramento daquela configuracao segue a sequencia dele.
    expect(proximaVersaoConjunto(naMega, 'MS-DES_22x6x101_4em5')).toBe(3);
    // Outro desdobramento, com numeros diferentes, comeca do zero.
    expect(proximaVersaoConjunto(naMega, 'MS-DES_30x6x200_5em6')).toBe(1);
    expect(proximaVersaoConjunto(naMega, 'MS-SIM')).toBe(2);
  });

  it('o prefixo automatico e o nome sem o _v', () => {
    const d = {
      universo: 22, dezenasPorJogo: 6, jogosTotais: 101,
      garanteAcertos: 4, acertosNecessarios: 5,
    };
    expect(prefixoAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', d)).toBe('MS-DES_22x6x101_4em5');
    expect(prefixoAutomaticoConjunto('mega-sena', 'TERCEIROS')).toBe('MS-TER');
    // E coerente com o nome montado: nome === prefixo + _v{n}, sempre.
    for (const tipo of ['SIMPLES', 'DESDOBRAMENTO', 'TERCEIROS', 'FECHAMENTO', 'SURPRESINHA']) {
      for (const v of [1, 7]) {
        expect(nomeAutomaticoConjunto('mega-sena', tipo, d, v))
          .toBe(`${prefixoAutomaticoConjunto('mega-sena', tipo, d)}_v${v}`);
      }
    }
  });
});

describe('nome automático, versão e unicidade', () => {
  const AUTO = {
    loteria: 'mega-sena',
    nome_automatico: true,
    estrategia: DESDOBRAMENTO,
    jogos: [[1, 2, 3, 4, 5, 6]],
  };

  it('gera o nome no servidor quando nome_automatico é true', async () => {
    const res = await conjuntos.criar(env, req(AUTO));
    const { conjunto } = await res.json();
    expect(conjunto.nome).toBe('MS-DES_22x6x101_4em5_v1');
  });

  it('dispensa o campo nome quando o nome é automático', async () => {
    const res = await conjuntos.criar(env, req({ ...AUTO, nome: undefined }));
    expect(res.status).toBe(200);
  });

  it('o v sobe a cada conjunto da loteria, em vez de repetir o nome', async () => {
    const nomes = [];
    for (let i = 0; i < 3; i++) {
      const res = await conjuntos.criar(env, req(AUTO));
      const { conjunto } = await res.json();
      nomes.push(conjunto.nome);
    }
    expect(nomes).toEqual([
      'MS-DES_22x6x101_4em5_v1',
      'MS-DES_22x6x101_4em5_v2',
      'MS-DES_22x6x101_4em5_v3',
    ]);
  });

  // Este teste ja afirmou o contrario: o v contava a loteria inteira, e o
  // primeiro conjunto de uma estrategia herdava o numero das outras
  // (MS-TER_v6 sendo o primeiro TERCEIROS). Cada estrategia conta a sua.
  it('o v conta so os conjuntos da MESMA estrategia', async () => {
    await conjuntos.criar(env, req({ ...AUTO, estrategia: { tipo: 'SIMPLES' } }));
    const { conjunto } = await (await conjuntos.criar(env, req(AUTO))).json();
    expect(conjunto.nome).toBe('MS-DES_22x6x101_4em5_v1');
  });

  it('o primeiro conjunto de um tipo novo e v1, mesmo com a loteria cheia', async () => {
    for (let i = 0; i < 5; i++) await conjuntos.criar(env, req(AUTO));
    const { conjunto } = await (await conjuntos.criar(env, req({
      ...AUTO, estrategia: { tipo: 'TERCEIROS' },
    }))).json();
    expect(conjunto.nome).toBe('MS-TER_v1');
  });

  it('desdobramentos com numeros diferentes sao sequencias diferentes', async () => {
    const { conjunto: a } = await (await conjuntos.criar(env, req(AUTO))).json();
    const { conjunto: b } = await (await conjuntos.criar(env, req({
      ...AUTO,
      estrategia: {
        ...DESDOBRAMENTO, universo: 30, jogos_totais: 200,
        garante_acertos: 5, acertos_necessarios: 6,
      },
    }))).json();
    expect(a.nome).toBe('MS-DES_22x6x101_4em5_v1');
    expect(b.nome).toBe('MS-DES_30x6x200_5em6_v1');
    // E o segundo da PRIMEIRA configuracao continua a sequencia dela.
    const { conjunto: c } = await (await conjuntos.criar(env, req(AUTO))).json();
    expect(c.nome).toBe('MS-DES_22x6x101_4em5_v2');
  });

  it('o v é por loteria', async () => {
    await conjuntos.criar(env, req(AUTO));
    const res = await conjuntos.criar(env, req({
      ...AUTO, loteria: 'quina', jogos: [[1, 2, 3, 4, 5]],
      estrategia: { ...DESDOBRAMENTO, dezenas_por_jogo: 5 },
    }));
    const { conjunto } = await res.json();
    expect(conjunto.nome).toBe('QN-DES_22x5x101_4em5_v1');
  });

  // O defeito que o v existe para evitar: se a conta fosse "quantidade de
  // conjuntos + 1", arquivar ou apagar um faria o número voltar atrás e colidir
  // com um nome que ainda existe.
  it('arquivar um conjunto não faz o v voltar atrás', async () => {
    const { conjunto: primeiro } = await (await conjuntos.criar(env, req(AUTO))).json();
    const { conjunto: segundo } = await (await conjuntos.criar(env, req(AUTO))).json();
    expect(segundo.nome).toBe('MS-DES_22x6x101_4em5_v2');
    await conjuntos.arquivar(env, segundo.id);
    const { conjunto: terceiro } = await (await conjuntos.criar(env, req(AUTO))).json();
    expect(terceiro.nome).toBe('MS-DES_22x6x101_4em5_v3');
    expect(terceiro.nome).not.toBe(primeiro.nome);
  });

  it('apagar um conjunto também não faz o v voltar atrás', async () => {
    const { conjunto } = await (await conjuntos.criar(env, req(AUTO))).json();
    expect(conjunto.nome).toBe('MS-DES_22x6x101_4em5_v1');
    await env.DB.prepare(`DELETE FROM conjunto_jogos_itens WHERE conjunto_id=?`).bind(conjunto.id).run();
    await env.DB.prepare(`DELETE FROM conjuntos_jogos WHERE id=?`).bind(conjunto.id).run();
    const { conjunto: novo } = await (await conjuntos.criar(env, req(AUTO))).json();
    expect(novo.nome).toBe('MS-DES_22x6x101_4em5_v1');
  });

  it('nome digitado pelo organizador que colide continua dando 409', async () => {
    await conjuntos.criar(env, req({ ...CORPO, nome: 'Meu conjunto' }));
    await expect(conjuntos.criar(env, req({ ...CORPO, nome: 'Meu conjunto' })))
      .rejects.toThrow(/Já existe um conjunto chamado "Meu conjunto" nessa loteria/);
  });

  it('a atualização com nome automático não colide com o próprio conjunto', async () => {
    const res = await conjuntos.criar(env, req(AUTO));
    const { conjunto } = await res.json();
    const put = await conjuntos.atualizar(env, req(AUTO, { method: 'PUT' }), conjunto.id);
    expect(put.status).toBe(200);
    const det = await (await conjuntos.detalhe(env, conjunto.id)).json();
    expect(det.conjunto.nome).toBe('MS-DES_22x6x101_4em5_v1');
  });

  // Editar não renumera: o v é do conjunto, não da edição, ENQUANTO ele segue
  // sendo a mesma estratégia. Aqui a observação muda e o prefixo não: o v2 do
  // segundo conjunto continua v2, mesmo havendo um v1 antes dele.
  it('editar preserva o v quando a estrategia continua a mesma', async () => {
    await conjuntos.criar(env, req(AUTO));
    const { conjunto: segundo } = await (await conjuntos.criar(env, req(AUTO))).json();
    expect(segundo.nome).toBe('MS-DES_22x6x101_4em5_v2');
    const put = await conjuntos.atualizar(
      env, req({ ...AUTO, observacao: 'outra nota' }, { method: 'PUT' }), segundo.id);
    expect((await put.json()).conjunto.nome).toBe('MS-DES_22x6x101_4em5_v2');
  });

  // O contrario: mudar os numeros muda a estrategia, e com ela a sequencia.
  // Sem recalcular, este conjunto sairia como MS-DES_22x6x77_4em5_v2 — um v2
  // numa sequencia onde nao existe v1, que e exatamente o tipo de numero sem
  // sentido que este ajuste veio corrigir.
  it('editar os numeros joga o conjunto na sequencia nova', async () => {
    await conjuntos.criar(env, req(AUTO));
    const { conjunto: segundo } = await (await conjuntos.criar(env, req(AUTO))).json();
    expect(segundo.nome).toBe('MS-DES_22x6x101_4em5_v2');
    const corpoNovo = { ...AUTO, estrategia: { ...DESDOBRAMENTO, jogos_totais: 77 } };
    const put = await conjuntos.atualizar(env, req(corpoNovo, { method: 'PUT' }), segundo.id);
    expect((await put.json()).conjunto.nome).toBe('MS-DES_22x6x77_4em5_v1');
  });

  it('editar trocando o TIPO cai na sequencia do tipo novo', async () => {
    for (let i = 0; i < 3; i++) await conjuntos.criar(env, req(AUTO));
    const { conjunto } = await (await conjuntos.criar(env, req(AUTO))).json();
    expect(conjunto.nome).toBe('MS-DES_22x6x101_4em5_v4');
    const put = await conjuntos.atualizar(
      env, req({ ...AUTO, estrategia: { tipo: 'TERCEIROS' } }, { method: 'PUT' }), conjunto.id);
    expect((await put.json()).conjunto.nome).toBe('MS-TER_v1');
  });

  it('a atualização devolve o conjunto salvo, com o nome que valeu', async () => {
    const { conjunto } = await (await conjuntos.criar(env, req(AUTO))).json();
    const corpoNovo = {
      ...AUTO,
      estrategia: { ...AUTO.estrategia, jogos_totais: 77 },
    };
    const put = await conjuntos.atualizar(env, req(corpoNovo, { method: 'PUT' }), conjunto.id);
    const corpoResposta = await put.json();
    expect(corpoResposta.conjunto.id).toBe(conjunto.id);
    expect(corpoResposta.conjunto.nome).toBe('MS-DES_22x6x77_4em5_v1');
    expect(corpoResposta.conjunto.jogos).toHaveLength(AUTO.jogos.length);
    // O corpo antigo continua inteiro: nada que já lia `total` quebra.
    expect(corpoResposta.ok).toBe(true);
    expect(corpoResposta.total).toBe(AUTO.jogos.length);
  });

  // Nome digitado à mão no formato novo conta como versão usada: o automático
  // pula para a seguinte em vez de repetir o nome. (O sufixo de colisão `-2`
  // segue no código como rede: o índice único idx_conjuntos_nome não aceitaria
  // uma duplicata vinda de outro caminho, como uma importação.)
  it('nome automático que esbarra num nome digitado à mão pula para o v seguinte', async () => {
    await conjuntos.criar(env, req({ ...CORPO, nome: 'MS-DES_22x6x101_4em5_v1' }));
    const { conjunto } = await (await conjuntos.criar(env, req(AUTO))).json();
    expect(conjunto.nome).toBe('MS-DES_22x6x101_4em5_v2');
  });

  // Conjuntos do formato antigo não são renomeados: o organizador já conhece o
  // nome deles. Editar com o nome automático DESLIGADO não toca no nome.
  it('conjunto antigo editado sem nome automático mantém o nome antigo', async () => {
    const { conjunto } = await (await conjuntos.criar(env, req({
      ...CORPO, nome: 'MS-DESD-22-6-101-4em5',
    }))).json();
    const put = await conjuntos.atualizar(env, req({
      ...CORPO, nome: 'MS-DESD-22-6-101-4em5', estrategia: { ...DESDOBRAMENTO, jogos_totais: 77 },
    }, { method: 'PUT' }), conjunto.id);
    expect((await put.json()).conjunto.nome).toBe('MS-DESD-22-6-101-4em5');
  });

  // E um nome antigo não atrapalha a conta do v: ele não tem versão nenhuma.
  it('nome antigo na loteria não impede o primeiro v', async () => {
    await conjuntos.criar(env, req({ ...CORPO, nome: 'MS-DESD-22-6-101-4em5' }));
    const { conjunto } = await (await conjuntos.criar(env, req(AUTO))).json();
    expect(conjunto.nome).toBe('MS-DES_22x6x101_4em5_v1');
  });
});

describe('as dezenas por jogo têm de caber no universo', () => {
  it('recusa jogos com mais dezenas do que o universo tem números', async () => {
    // Universo de 10 números não monta jogo de 15 dezenas.
    const corpo = {
      ...CORPO,
      estrategia: {
        ...DESDOBRAMENTO,
        universo: 10, dezenas_por_jogo: 15, garante_acertos: 4, acertos_necessarios: 5,
      },
    };
    await expect(conjuntos.criar(env, req(corpo)))
      .rejects.toThrow(/Não dá para montar jogos de 15 dezenas num universo de 10 números\./);
  });

  it('aceita jogos com exatamente o tamanho do universo', async () => {
    const criado = await criar({
      estrategia: {
        ...DESDOBRAMENTO,
        universo: 6, dezenas_por_jogo: 6, garante_acertos: 4, acertos_necessarios: 5,
      },
    });
    expect(criado.estrategia.dezenas_por_jogo).toBe(6);
  });
});

describe('as mensagens falam a língua do organizador', () => {
  const ROTULOS = {
    universo: 'universo de números',
    dezenas_por_jogo: 'dezenas por jogo',
    jogos_totais: 'jogos totais',
    garante_acertos: 'garante quantos acertos',
    acertos_necessarios: 'acertando quantos números',
  };

  for (const [campo, rotulo] of Object.entries(ROTULOS)) {
    it(`chama ${campo} de "${rotulo}" na mensagem`, async () => {
      const corpo = { ...CORPO, estrategia: { ...DESDOBRAMENTO, [campo]: 'xis' } };
      await expect(conjuntos.criar(env, req(corpo)))
        .rejects.toThrow(`Informe um número inteiro maior que zero em "${rotulo}".`);
    });
  }

  it('nenhuma mensagem mostra o nome da coluna', async () => {
    for (const campo of Object.keys(ROTULOS)) {
      const corpo = { ...CORPO, estrategia: { ...DESDOBRAMENTO, [campo]: -1 } };
      await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(
        expect.objectContaining({ message: expect.not.stringContaining('_') }),
      );
    }
  });
});

describe('só número ou texto numérico', () => {
  it('recusa booleano em vez de virar 1', async () => {
    const corpo = { ...CORPO, estrategia: { ...DESDOBRAMENTO, universo: true } };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
  });

  it('recusa lista em vez de ler o único item', async () => {
    const corpo = { ...CORPO, estrategia: { ...DESDOBRAMENTO, universo: [22] } };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
  });

  it('recusa objeto', async () => {
    const corpo = { ...CORPO, estrategia: { ...DESDOBRAMENTO, jogos_totais: { n: 101 } } };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
  });

  it('continua aceitando texto numérico e espaço em branco como ausência', async () => {
    const criado = await criar({
      estrategia: { ...DESDOBRAMENTO, universo: '22', jogos_totais: '   ' },
    });
    expect(criado.estrategia.universo).toBe(22);
    expect(criado.estrategia.jogos_totais).toBeNull();
  });

  it('continua tratando null e ausência como não informado', async () => {
    const criado = await criar({
      estrategia: { tipo: 'DESDOBRAMENTO', universo: null, dezenas_por_jogo: 6 },
    });
    expect(criado.estrategia.universo).toBeNull();
    expect(criado.estrategia.dezenas_por_jogo).toBe(6);
  });
});
