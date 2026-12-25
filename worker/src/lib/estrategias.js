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

// Tipo abreviado para o nome automático. Quem não está aqui entra inteiro.
const TIPO_ABREVIADO = {
  DESDOBRAMENTO: 'DESD',
  SURPRESINHA: 'SURP',
  FECHAMENTO: 'FECH',
};

// Nome automático do conjunto, formato compacto decidido pelo dono do
// produto: sigla da loteria + tipo abreviado, e, em desdobramento, os números
// da estratégia.
//
//   MS-SIMPLES · QN-TERCEIROS · LF-FECH
//   MS-DESD-22-6-101-4em5   (universo 22, 6 dezenas por jogo, 101 jogos,
//                            garante 4 acertos acertando 5 do universo)
//
// REGRA PARA CAMPOS AUSENTES: cada número é um segmento independente, na
// ordem universo → dezenas por jogo → jogos totais → promessa; um campo vazio
// simplesmente não gera segmento, e os outros não mudam de lugar
// (universo + jogos totais → `MS-DESD-22-101`; nenhum → `MS-DESD`). A
// promessa é um segmento só e exige os DOIS números: `4em5`. O nome fica
// ambíguo de propósito — dois desdobramentos diferentes podem gerar o mesmo
// nome, e é por isso que a rota resolve colisão com sufixo (`-2`, `-3`) em
// vez de recusar.
//
// `4em5` em vez de uma inicial porque "quadra" e "quina" começam com a mesma
// letra: na Mega-Sena e na Quina o nome não diria qual das duas é.
export function nomeAutomaticoConjunto(loteria, tipo, desdobramento = {}) {
  const partes = [SIGLA_LOTERIA[loteria] || 'OT', TIPO_ABREVIADO[tipo] || tipo];
  if (tipo === TIPO_COM_DESDOBRAMENTO) {
    const { universo, dezenasPorJogo, jogosTotais, garanteAcertos, acertosNecessarios } = desdobramento;
    if (universo != null) partes.push(String(universo));
    if (dezenasPorJogo != null) partes.push(String(dezenasPorJogo));
    if (jogosTotais != null) partes.push(String(jogosTotais));
    if (garanteAcertos != null && acertosNecessarios != null) {
      partes.push(`${garanteAcertos}em${acertosNecessarios}`);
    }
  }
  return partes.join('-');
}
