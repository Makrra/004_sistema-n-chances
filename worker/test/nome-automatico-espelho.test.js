// PORTÃO DA DUPLICAÇÃO DELIBERADA do nome automático do conjunto.
//
// `worker/public/index.html` é um bundle estático sem import compartilhado com
// o Worker, então a regra do nome automático existe duas vezes: a canônica em
// `src/lib/estrategias.js` (nomeAutomaticoConjunto) e o espelho da tela
// (nomeAutomaticoConjuntoAdmin), que só serve à pré-visualização. Mudar uma e
// esquecer a outra faz a tela prometer um nome que o servidor não grava — e,
// sem este teste, ninguém notaria.
//
// Aqui o espelho é EXTRAÍDO do HTML por regex e executado de verdade, contra a
// função canônica, numa varredura ampla de casos. Se alguém mexer num dos dois
// lados sozinho, este arquivo fica vermelho.
//
// A extração é por regex porque o espelho é JS solto dentro de um <script> de
// um HTML de ~3900 linhas: não há como importá-lo. Em troca, as regexes exigem
// os trechos EXATAMENTE como estão (nome, `const`/`function`, chave de
// fechamento na coluna zero) e falham alto se não acharem — uma renomeação no
// HTML derruba este teste em vez de passar medindo nada.
import { describe, it, expect } from 'vitest';
// O HTML entra como texto via `?raw` (mesmo caminho de
// test/publico-formatacao.test.js): os testes rodam dentro do workerd, que não
// tem acesso ao sistema de arquivos.
import HTML from '../public/index.html?raw';
import {
  nomeAutomaticoConjunto, prefixoAutomaticoConjunto, prefixoDoNome,
  proximaVersaoConjunto, versaoDoNome, TIPOS_ESTRATEGIA,
} from '../src/lib/estrategias.js';
import { SIGLA_LOTERIA } from '../src/lib/negocio.js';

// Cada trecho do espelho, recortado do HTML. `[\s\S]*?` porque as tabelas e a
// função ocupam várias linhas; o `\n}` ancora o fim no fechamento em coluna 0.
const TRECHOS = {
  siglas: /const SIGLA_LOTERIA_ADMIN = \{[\s\S]*?\n\};/,
  tipos: /const TIPO_ABREVIADO_ADMIN = \{[\s\S]*?\n\};/,
  // Espelho da conta do `_v{n}`: a regex e as duas funções, em bloco.
  // Espelho da conta do `_v{n}`: a regex e as tres funcoes, em bloco.
  versoes: /const RE_VERSAO_NOME_ADMIN = [\s\S]*?\nfunction proximaVersaoConjuntoAdmin\(nomes, prefixo = null\) \{[\s\S]*?\n\}/,
  funcao: /function nomeAutomaticoConjuntoAdmin\(loteria, tipo, d = \{\}, versao = 1\) \{[\s\S]*?\n\}/,
  prefixo: /function prefixoAutomaticoConjuntoAdmin\(loteria, tipo, d = \{\}\) \{[\s\S]*?\n\}/,
};

function extrairEspelho() {
  const partes = Object.entries(TRECHOS).map(([nome, re]) => {
    const achado = HTML.match(re);
    if (!achado) {
      throw new Error(
        `Não achei o trecho "${nome}" em public/index.html. Se o espelho do nome ` +
        'automático foi renomeado ou removido, ajuste as regexes deste teste — ' +
        'não o apague: ele é o que impede a tela e o servidor de divergirem.',
      );
    }
    return achado[0];
  });
  // eslint-disable-next-line no-new-func
  return new Function(`${partes.join('\n')}\nreturn { nomeAutomaticoConjuntoAdmin, prefixoAutomaticoConjuntoAdmin, versaoDoNomeAdmin, prefixoDoNomeAdmin, proximaVersaoConjuntoAdmin };`)();
}

describe('o nome automático da tela espelha o do servidor', () => {
  const espelho = extrairEspelho();
  const nomeAdmin = espelho.nomeAutomaticoConjuntoAdmin;

  it('extraiu funções de verdade do HTML', () => {
    expect(typeof nomeAdmin).toBe('function');
    expect(typeof espelho.versaoDoNomeAdmin).toBe('function');
    expect(typeof espelho.proximaVersaoConjuntoAdmin).toBe('function');
    expect(typeof espelho.prefixoDoNomeAdmin).toBe('function');
    expect(typeof espelho.prefixoAutomaticoConjuntoAdmin).toBe('function');
    // Prova que é a função certa, e não qualquer coisa que devolva string:
    expect(nomeAdmin('mega-sena', 'DESDOBRAMENTO', {
      universo: 22, dezenas_por_jogo: 6, jogos_totais: 101,
      garante_acertos: 4, acertos_necessarios: 5,
    }, 1)).toBe('MS-DES_22x6x101_4em5_v1');
  });

  // Loterias: todas as conhecidas, mais duas desconhecidas (os dois lados têm
  // de cair no mesmo 'OT').
  const LOTERIAS = [...Object.keys(SIGLA_LOTERIA), 'nao-existe', ''];
  // Tipos: todos os válidos, mais um fora da lista (os dois lados têm de usar o
  // tipo inteiro quando não há abreviação).
  const TIPOS = [...TIPOS_ESTRATEGIA, 'INVENTADO'];
  // Versões: a primeira, uma qualquer e uma de dois dígitos.
  const VERSOES = [1, 7, 42];

  // Combinações dos cinco números, incluindo campos faltando em todas as
  // posições e a promessa pela metade (um dos dois números ausente).
  const VALORES = {
    universo: [null, 22, 60],
    dezenas_por_jogo: [null, 6],
    jogos_totais: [null, 101],
    garante_acertos: [null, 4],
    acertos_necessarios: [null, 5],
  };
  const CASOS_DESDOBRAMENTO = Object.entries(VALORES).reduce(
    (acc, [campo, opcoes]) => acc.flatMap(caso => opcoes.map(v => ({ ...caso, [campo]: v }))),
    [{}],
  );

  // O espelho recebe as chaves do corpo da requisição (snake_case) e a função
  // canônica as do Worker (camelCase). A tradução é explícita: se alguém
  // renomear uma chave de um dos lados, o campo chega `undefined` lá e o nome
  // diverge — que é exatamente o que este teste tem de pegar.
  const paraServidor = d => ({
    universo: d.universo,
    dezenasPorJogo: d.dezenas_por_jogo,
    jogosTotais: d.jogos_totais,
    garanteAcertos: d.garante_acertos,
    acertosNecessarios: d.acertos_necessarios,
  });

  it('dá o mesmo nome em toda a varredura de casos', () => {
    const divergencias = [];
    let comparados = 0;
    for (const loteria of LOTERIAS) {
      for (const tipo of TIPOS) {
        for (const d of CASOS_DESDOBRAMENTO) {
          for (const versao of VERSOES) {
            const daTela = nomeAdmin(loteria, tipo, d, versao);
            const doServidor = nomeAutomaticoConjunto(loteria, tipo, paraServidor(d), versao);
            comparados += 1;
            if (daTela !== doServidor) {
              divergencias.push({ loteria, tipo, d, versao, daTela, doServidor });
            }
          }
        }
      }
    }
    // Guarda contra um teste que "passa" sem comparar nada: a varredura tem de
    // ser grande mesmo (8 loterias × 6 tipos × 48 combinações × 3 versões).
    expect(comparados).toBe(
      LOTERIAS.length * TIPOS.length * CASOS_DESDOBRAMENTO.length * VERSOES.length);
    expect(comparados).toBeGreaterThan(600);
    expect(divergencias).toEqual([]);
  });

  // A tela só mostra o `_v{n}` certo se contar a versão como o servidor conta.
  it('conta a próxima versão igual ao servidor', () => {
    const LISTAS = [
      [],
      ['MS-SIM_v1'],
      ['MS-SIM_v1', 'MS-DES_22x6x101_4em5_v2'],
      ['MS-SIM_v1', 'MS-DES_v3'],
      ['MS-SIM_v9', 'MS-DESD-22-6-101-4em5', 'Meu conjunto'],
      ['MS-SIM_v3-2'],
      ['MS-SIM_v12', 'MS-SIM_v2'],
    ];
    // Cada lista e conferida contra VARIOS prefixos, inclusive um que nao
    // existe nela e o null (nome sem versao): a conta e por prefixo agora, e
    // comparar so com o default esconderia justamente a divergencia nova.
    const PREFIXOS = [
      null, 'MS-SIM', 'MS-DES', 'MS-TER', 'MS-DES_22x6x101_4em5', 'MS-DES_30x6x200_5em6',
    ];
    for (const nomes of LISTAS) {
      for (const prefixo of PREFIXOS) {
        expect(espelho.proximaVersaoConjuntoAdmin(nomes, prefixo))
          .toBe(proximaVersaoConjunto(nomes, prefixo));
      }
    }
    for (const nome of LISTAS.flat().concat(['', 'MS-SIM_vX'])) {
      expect(espelho.versaoDoNomeAdmin(nome)).toBe(versaoDoNome(nome));
      expect(espelho.prefixoDoNomeAdmin(nome)).toBe(prefixoDoNome(nome));
    }
  });

  it('sem desdobramento nenhum número entra no nome, dos dois lados', () => {
    const cheio = {
      universo: 22, dezenas_por_jogo: 6, jogos_totais: 101,
      garante_acertos: 4, acertos_necessarios: 5,
    };
    for (const tipo of TIPOS_ESTRATEGIA.filter(t => t !== 'DESDOBRAMENTO')) {
      expect(nomeAdmin('quina', tipo, cheio, 2))
        .toBe(nomeAutomaticoConjunto('quina', tipo, paraServidor(cheio), 2));
      const TRES = { SIMPLES: 'SIM', FECHAMENTO: 'FEC', SURPRESINHA: 'SUR', TERCEIROS: 'TER' };
      expect(nomeAdmin('quina', tipo, cheio, 2)).toBe(`QN-${TRES[tipo]}_v2`);
    }
  });

  it('a função canônica também aceita desdobramento sem argumento', () => {
    expect(nomeAdmin('lotofacil', 'DESDOBRAMENTO')).toBe(nomeAutomaticoConjunto('lotofacil', 'DESDOBRAMENTO'));
  });
});
