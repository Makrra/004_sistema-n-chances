import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import * as conjuntos from '../src/routes/conjuntos.js';
import { ApiError } from '../src/lib/errors.js';
import { nomeAutomaticoConjunto } from '../src/lib/estrategias.js';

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
  it('sigla da loteria + tipo para estratégias sem números', () => {
    expect(nomeAutomaticoConjunto('mega-sena', 'SIMPLES')).toBe('MS-SIMPLES');
    expect(nomeAutomaticoConjunto('quina', 'TERCEIROS')).toBe('QN-TERCEIROS');
    expect(nomeAutomaticoConjunto('lotofacil', 'FECHAMENTO')).toBe('LF-FECH');
    expect(nomeAutomaticoConjunto('dupla-sena', 'SURPRESINHA')).toBe('DS-SURP');
  });

  it('monta o nome completo do desdobramento', () => {
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', {
      universo: 22, dezenasPorJogo: 6, jogosTotais: 101, garanteAcertos: 4, acertosNecessarios: 5,
    })).toBe('MS-DESD-22-6-101-4em5');
  });

  it('omite os campos ausentes, mantendo a ordem', () => {
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', {
      universo: 22, jogosTotais: 101,
    })).toBe('MS-DESD-22-101');
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', {})).toBe('MS-DESD');
    expect(nomeAutomaticoConjunto('quina', 'DESDOBRAMENTO', { dezenasPorJogo: 7 })).toBe('QN-DESD-7');
  });

  it('só põe a promessa quando os dois números dela vieram', () => {
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', { garanteAcertos: 4 })).toBe('MS-DESD');
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', { acertosNecessarios: 5 })).toBe('MS-DESD');
    expect(nomeAutomaticoConjunto('mega-sena', 'DESDOBRAMENTO', {
      garanteAcertos: 4, acertosNecessarios: 5,
    })).toBe('MS-DESD-4em5');
  });

  it('cai na sigla OT para loteria desconhecida', () => {
    expect(nomeAutomaticoConjunto('raspadinha', 'SIMPLES')).toBe('OT-SIMPLES');
  });
});

describe('nome automático e unicidade', () => {
  const AUTO = {
    loteria: 'mega-sena',
    nome_automatico: true,
    estrategia: DESDOBRAMENTO,
    jogos: [[1, 2, 3, 4, 5, 6]],
  };

  it('gera o nome no servidor quando nome_automatico é true', async () => {
    const res = await conjuntos.criar(env, req(AUTO));
    const { conjunto } = await res.json();
    expect(conjunto.nome).toBe('MS-DESD-22-6-101-4em5');
  });

  it('dispensa o campo nome quando o nome é automático', async () => {
    const res = await conjuntos.criar(env, req({ ...AUTO, nome: undefined }));
    expect(res.status).toBe(200);
  });

  it('acrescenta sufixo numérico em vez de recusar o nome repetido', async () => {
    const nomes = [];
    for (let i = 0; i < 3; i++) {
      const res = await conjuntos.criar(env, req(AUTO));
      const { conjunto } = await res.json();
      nomes.push(conjunto.nome);
    }
    expect(nomes).toEqual([
      'MS-DESD-22-6-101-4em5',
      'MS-DESD-22-6-101-4em5-2',
      'MS-DESD-22-6-101-4em5-3',
    ]);
  });

  it('o sufixo é por loteria', async () => {
    await conjuntos.criar(env, req(AUTO));
    const res = await conjuntos.criar(env, req({
      ...AUTO, loteria: 'quina', jogos: [[1, 2, 3, 4, 5]],
      estrategia: { ...DESDOBRAMENTO, dezenas_por_jogo: 5 },
    }));
    const { conjunto } = await res.json();
    expect(conjunto.nome).toBe('QN-DESD-22-5-101-4em5');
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
    expect(det.conjunto.nome).toBe('MS-DESD-22-6-101-4em5');
  });

  // A tela precisa reexibir o nome que FOI gravado (o automático pode ter
  // ganho sufixo), e para isso o PUT tem de devolver o conjunto, como o POST.
  it('a atualização devolve o conjunto salvo, com o nome que valeu', async () => {
    const { conjunto } = await (await conjuntos.criar(env, req(AUTO))).json();
    const corpoNovo = {
      ...AUTO,
      estrategia: { ...AUTO.estrategia, jogos_totais: 77 },
    };
    const put = await conjuntos.atualizar(env, req(corpoNovo, { method: 'PUT' }), conjunto.id);
    const corpoResposta = await put.json();
    expect(corpoResposta.conjunto.id).toBe(conjunto.id);
    expect(corpoResposta.conjunto.nome).toBe('MS-DESD-22-6-77-4em5');
    expect(corpoResposta.conjunto.jogos).toHaveLength(AUTO.jogos.length);
    // O corpo antigo continua inteiro: nada que já lia `total` quebra.
    expect(corpoResposta.ok).toBe(true);
    expect(corpoResposta.total).toBe(AUTO.jogos.length);
  });

  it('a atualização devolve o nome com sufixo quando o automático colide', async () => {
    await conjuntos.criar(env, req({ ...AUTO, nome_automatico: false, nome: 'MS-DESD-22-6-101-4em5' }));
    const { conjunto } = await (await conjuntos.criar(env, req({
      ...AUTO, nome_automatico: false, nome: 'Outro qualquer',
    }))).json();
    const put = await conjuntos.atualizar(env, req(AUTO, { method: 'PUT' }), conjunto.id);
    expect((await put.json()).conjunto.nome).toBe('MS-DESD-22-6-101-4em5-2');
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
