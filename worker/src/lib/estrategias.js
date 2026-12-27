// SIGLA_LOTERIA mora em negocio.js (serve tambem ao codigo do bolao) e e
// reusada aqui pelo nome automatico do conjunto, nao redeclarada.
import { SIGLA_LOTERIA } from './negocio.js';

// Tipos de estratégia de um bolão ou de um conjunto de jogos. Esta lista
// estava duplicada em routes/conjuntos.js e routes/jogos.js; acrescentar um
// tipo em só um dos dois aceitava o valor numa rota e o recusava na outra.
//
// O CHECK das tabelas conjuntos_jogos e bolao_estrategias precisa casar com
// esta lista (o de conjuntos_jogos nasceu na migração 0010; o de
// bolao_estrategias, na 0004, ampliado na 0005; a 0012 vale hoje para os dois) —
// mudar aqui sem migrar faz o INSERT falhar no banco em vez de responder 400.
export const TIPOS_ESTRATEGIA = ['SIMPLES', 'DESDOBRAMENTO', 'FECHAMENTO', 'SURPRESINHA', 'TERCEIROS'];

// Bolão de terceiros: o organizador entrou num bolão de outra pessoa. Não há
// estratégia própria a declarar nem dezenas-base a informar, e a tela nem
// oferece o campo — então o servidor descarta o valor em vez de recusar a
// requisição com um erro que o organizador não conseguiria explicar.
export const TIPO_SEM_DEZENAS_BASE = 'TERCEIROS';

// Desdobramento: a descrição livre não serve, porque um desdobramento se
// descreve por números ("garante uma quadra acertando 5 de um universo de 22,
// em 101 jogos"). Estes cinco campos são colunas próprias desde a migração
// 0015 e SÓ valem para DESDOBRAMENTO — em qualquer outro tipo o servidor os
// descarta em silêncio, mesma política de TIPO_SEM_DEZENAS_BASE acima (a tela
// nem oferece os campos; recusar a requisição daria um erro que o organizador
// não conseguiria explicar).
export const TIPO_COM_DESDOBRAMENTO = 'DESDOBRAMENTO';

// chave no corpo da requisição (dentro de `estrategia`) → coluna do banco.
export const CAMPOS_DESDOBRAMENTO = {
  universo: 'estrategia_universo',
  dezenas_por_jogo: 'estrategia_dezenas_por_jogo',
  jogos_totais: 'estrategia_jogos_totais',
  garante_acertos: 'estrategia_garante_acertos',
  acertos_necessarios: 'estrategia_acertos_necessarios',
};

// Tipo abreviado para o nome automático: TRÊS letras, sempre. Quem não está
// aqui entra inteiro (tipo fora de TIPOS_ESTRATEGIA não chega pela rota, mas a
// função não quebra se chegar).
const TIPO_ABREVIADO = {
  SIMPLES: 'SIM',
  DESDOBRAMENTO: 'DES',
  FECHAMENTO: 'FEC',
  SURPRESINHA: 'SUR',
  TERCEIROS: 'TER',
};

// Sufixo de versão do nome automático: `_v` + inteiro, no fim do nome, podendo
// ainda carregar o sufixo de colisão (`-2`, `-3`) que a rota acrescenta quando
// o nome final já existe.
const RE_VERSAO_NOME = /_v(\d+)(?:-\d+)?$/;

// Versão gravada num nome: o `n` de `_v{n}`, ou null quando o nome não tem
// versão nenhuma — nome digitado pelo organizador, dado importado, ou um
// conjunto do formato antigo (`MS-DESD-22-6-101-4em5`), que NÃO é renomeado
// retroativamente.
export function versaoDoNome(nome) {
  const achado = RE_VERSAO_NOME.exec(String(nome == null ? '' : nome));
  return achado ? Number(achado[1]) : null;
}

// O que vem ANTES do `_v{n}` final: `MS-DES_22x6x101_4em5_v7` →
// `MS-DES_22x6x101_4em5`. Null quando o nome não tem versão (digitado à mão,
// importado, ou do formato antigo `MS-DESD-22-6-101-4em5`).
//
// É este prefixo que identifica "a mesma estratégia": mesma loteria, mesmo
// tipo e, no desdobramento, os mesmos números.
export function prefixoDoNome(nome) {
  const texto = String(nome == null ? '' : nome);
  const achado = RE_VERSAO_NOME.exec(texto);
  return achado ? texto.slice(0, achado.index) : null;
}

// Próxima versão DE UMA ESTRATÉGIA: o MAIOR `v` já usado por nomes com o mesmo
// prefixo + 1. Cada configuração tem sua própria sequência, então o primeiro
// TERCEIROS de uma loteria é `_v1` mesmo que ela já tenha dez desdobramentos —
// antes a conta era por loteria inteira e ele herdava o contador dos outros.
//
// É o maior + 1, e não a quantidade de conjuntos: contando conjuntos, arquivar
// ou apagar um faria o número voltar atrás e colidir com um nome que ainda
// existe. Por isso a conta inclui os arquivados, e nomes sem versão não entram
// nela. Sem `prefixo`, nenhum nome casa e o resultado é 1.
export function proximaVersaoConjunto(nomes, prefixo = null) {
  let maior = 0;
  for (const nome of nomes) {
    if (prefixoDoNome(nome) !== prefixo) continue;
    const v = versaoDoNome(nome);
    if (v != null && v > maior) maior = v;
  }
  return maior + 1;
}

// Nome automático do conjunto, formato decidido pelo dono do produto:
//
//   MS-DES_22x6x101_4em5_v1   (Mega-Sena, desdobramento: universo 22, 6 dezenas
//                              por jogo, 101 jogos, garante 4 acertos acertando
//                              5 do universo; primeiro conjunto da loteria)
//   MS-DES_22x6x101_v2 · MS-DES_22x101_v3 · MS-DES_v4
//   MS-SIM_v5 · LF-FEC_v1 · DS-SUR_v1 · QN-TER_v1
//
// É `{SIGLA}-{TIPO3}`, depois blocos opcionais separados por `_`, e sempre o
// `_v{n}` no fim — inclusive no primeiro conjunto da loteria.
//
// REGRA PARA CAMPOS AUSENTES: dentro do bloco dos números a ordem é universo →
// dezenas por jogo → jogos totais, unidos por `x`; um campo vazio simplesmente
// não aparece e os outros não mudam de lugar — faltar o do meio dá `22x101`,
// igual ao que daria universo 22 com 101 dezenas por jogo e nenhum jogo total.
// A AMBIGUIDADE É DE PROPÓSITO: o nome é curto para o organizador ler, e quem
// garante a unicidade é o `_v{n}`. Sem número nenhum o bloco some inteiro
// (`MS-DES_v4`). A promessa é um bloco só e exige os DOIS números: `4em5`.
//
// `4em5` em vez de uma inicial porque "quadra" e "quina" começam com a mesma
// letra: na Mega-Sena e na Quina o nome não diria qual das duas é.
//
// `versao` vem de fora (rota ou tela) porque depende dos conjuntos que já
// existem naquela loteria, e esta função é pura — ver proximaVersaoConjunto e
// resolverNome em routes/conjuntos.js. O default 1 serve ao primeiro conjunto
// de uma loteria e a quem só quer ver o formato.
export function nomeAutomaticoConjunto(loteria, tipo, desdobramento = {}, versao = 1) {
  return `${prefixoAutomaticoConjunto(loteria, tipo, desdobramento)}_v${versao}`;
}

// O nome sem o `_v{n}`: é o que identifica a estratégia para contar a versão.
// Existe separado porque a versão depende dele — montar o nome e depois cortar
// o sufixo seria dar a volta pelo resultado para achar a própria entrada.
export function prefixoAutomaticoConjunto(loteria, tipo, desdobramento = {}) {
  const blocos = [`${SIGLA_LOTERIA[loteria] || 'OT'}-${TIPO_ABREVIADO[tipo] || tipo}`];
  if (tipo === TIPO_COM_DESDOBRAMENTO) {
    const { universo, dezenasPorJogo, jogosTotais, garanteAcertos, acertosNecessarios } = desdobramento;
    const numeros = [universo, dezenasPorJogo, jogosTotais].filter(v => v != null).map(String);
    if (numeros.length) blocos.push(numeros.join('x'));
    if (garanteAcertos != null && acertosNecessarios != null) {
      blocos.push(`${garanteAcertos}em${acertosNecessarios}`);
    }
  }
  return blocos.join('_');
}
