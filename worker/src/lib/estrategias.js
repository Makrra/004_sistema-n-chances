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
