// Regra de aplicação de conjuntos de jogos a um bolão (ver
// docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md, seção 4).
//
// Função pura, sem acesso ao banco: as rotas leem os conjuntos do D1 e
// entregam prontos. Mesmo padrão de nome dos plan* de negocio.js.
import { validarJogo } from './loterias.js';
import { ApiError } from './errors.js';

// Cópia ordenada — a ordem digitada não importa para a identidade do jogo.
export function normalizarDezenas(dezenas) {
  return [...dezenas].sort((a, b) => a - b);
}

export function chaveJogo(dezenas) {
  return normalizarDezenas(dezenas).join('-');
}

// Única definição de "jogo repetido" no sistema: usada pelo cadastro de jogos
// de um bolão, pelo cadastro de um conjunto e pela aplicação de conjuntos a um
// bolão. A chave é chaveJogo(dezenas) — a ordem digitada não importa.
//
// `linhas` guarda TODAS as ocorrências (1-based) para a mensagem poder dizer
// "linhas 2 e 7"; `vezes` é a contagem, igual a linhas.length.
export function detectarRepetidos(jogos) {
  const porChave = new Map();
  jogos.forEach((dezenas, i) => {
    const chave = chaveJogo(dezenas);
    const registro = porChave.get(chave);
    if (registro) {
      registro.vezes += 1;
      registro.linhas.push(i + 1);
    } else {
      porChave.set(chave, { dezenas: normalizarDezenas(dezenas), vezes: 1, linhas: [i + 1] });
    }
  });
  return [...porChave.values()].filter(r => r.vezes > 1);
}

// Política de jogos repetidos, igual no cadastro e na aplicação de conjuntos.
// Estava em routes/jogos.js sem export; as três rotas que a usam agora
// importam daqui, para não haver duas listas de valores válidos.
export const DUPLICADOS_VALIDOS = ['avisar', 'manter', 'remover'];

// Lê o campo `duplicados` do corpo: ausente vale 'avisar', fora da lista é 400.
export function lerDuplicados(valor) {
  const duplicados = valor == null ? 'avisar' : valor;
  if (!DUPLICADOS_VALIDOS.includes(duplicados)) {
    throw new ApiError(400, `duplicados deve ser um de: ${DUPLICADOS_VALIDOS.join(', ')}.`);
  }
  return duplicados;
}

// Resolve a política de repetidos de um cadastro: devolve `repetidos` quando o
// chamador deve responder 409, ou a lista de jogos já tratada. Não lança nem
// monta Response: a rota decide o formato, como todo plan* deste projeto.
export function planJogosRepetidos(jogos, duplicados = 'avisar') {
  const repetidos = detectarRepetidos(jogos);
  if (duplicados === 'avisar' && repetidos.length) return { ok: false, repetidos, jogos: null };
  if (duplicados === 'remover') {
    const vistos = new Set();
    const unicos = [];
    for (const dezenas of jogos) {
      const chave = chaveJogo(dezenas);
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      unicos.push(dezenas);
    }
    return { ok: true, repetidos, jogos: unicos };
  }
  return { ok: true, repetidos, jogos };
}

function recusa(motivo, erro, duplicados = []) {
  return { ok: false, motivo, erro, jogos: null, estrategia: null, duplicados };
}

// Decide a estratégia do bolão a partir dos conjuntos escolhidos. Com tipo
// único, o tipo é mantido e as descrições são juntadas. Com tipos
// divergentes não há tipo honesto a declarar: SIMPLES, e a descrição apenas
// registra o que aconteceu, SEM nomear os conjuntos — a descrição é gravada
// em `bolao_estrategias` e sai na página pública do bolão, e o nome do
// conjunto é texto livre do organizador, digitado atrás do Access (ver a
// seção 6 da spec, "Página pública"). As dezenas-base só sobrevivem quando há
// um único conjunto — somar bases de fechamentos diferentes não significa nada.
function resolverEstrategia(conjuntos) {
  const tipos = [...new Set(conjuntos.map(c => c.estrategia_tipo))];
  const dezenasBase = conjuntos.length === 1 ? (conjuntos[0].estrategia_dezenas_base ?? null) : null;

  if (tipos.length === 1) {
    const descricoes = conjuntos.map(c => c.estrategia_descricao).filter(Boolean);
    return {
      tipo: tipos[0],
      dezenas_base: dezenasBase,
      descricao: descricoes.length ? descricoes.join(' + ') : null,
    };
  }

  return {
    tipo: 'SIMPLES',
    dezenas_base: null,
    descricao: 'Jogos de mais de um tipo de estratégia.',
  };
}

export function planAplicarConjuntos({ loteriaBolao, conjuntos, duplicados = 'avisar' }) {
  if (!Array.isArray(conjuntos) || conjuntos.length === 0) {
    return recusa('vazio', 'Escolha ao menos um conjunto de jogos.');
  }

  const semJogos = conjuntos.find(c => !Array.isArray(c.jogos) || c.jogos.length === 0);
  if (semJogos) {
    return recusa('vazio', `O conjunto "${semJogos.nome}" não tem nenhum jogo.`);
  }

  const deOutraLoteria = conjuntos.find(c => c.loteria !== loteriaBolao);
  if (deOutraLoteria) {
    return recusa('loteria', `O conjunto "${deOutraLoteria.nome}" é de outra loteria.`);
  }

  // Revalida contra as regras da loteria do bolão, mesmo que o conjunto
  // tenha sido validado quando foi criado: a regra pode ter mudado desde
  // então, e o servidor nunca confia no que já está gravado.
  for (const c of conjuntos) {
    for (let i = 0; i < c.jogos.length; i++) {
      const { valido, erro } = validarJogo(loteriaBolao, c.jogos[i]);
      if (!valido) {
        return recusa('jogo_invalido', `Conjunto "${c.nome}", jogo ${i + 1}: ${erro}`);
      }
    }
  }

  // Jogos em sequência, com o nome do conjunto de origem ao lado, para o
  // relatório de repetidos poder dizer de onde cada um veio.
  const sequencia = conjuntos.flatMap(c => c.jogos.map(dezenas => ({ dezenas, origem: c.nome })));

  // Reusa a detecção comum e acrescenta de onde cada repetido veio — `linhas`
  // é a posição na sequência concatenada, que não quer dizer nada para quem
  // escolheu conjuntos, então vira `conjuntos`.
  const repetidos = detectarRepetidos(sequencia.map(item => item.dezenas)).map(r => {
    const origens = [];
    for (const linha of r.linhas) {
      const origem = sequencia[linha - 1].origem;
      if (!origens.includes(origem)) origens.push(origem);
    }
    return { dezenas: r.dezenas, vezes: r.vezes, conjuntos: origens };
  });

  if (duplicados === 'avisar' && repetidos.length) {
    return recusa('duplicados', null, repetidos);
  }

  let jogos;
  if (duplicados === 'remover') {
    const vistos = new Set();
    jogos = [];
    for (const item of sequencia) {
      const chave = chaveJogo(item.dezenas);
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      jogos.push(item.dezenas);
    }
  } else {
    jogos = sequencia.map(item => item.dezenas);
  }

  return {
    ok: true,
    motivo: null,
    erro: null,
    jogos,
    estrategia: resolverEstrategia(conjuntos),
    duplicados: repetidos,
  };
}
