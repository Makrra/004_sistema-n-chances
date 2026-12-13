// Regra de aplicação de conjuntos de jogos a um bolão (ver
// docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md, seção 4).
//
// Função pura, sem acesso ao banco: as rotas leem os conjuntos do D1 e
// entregam prontos. Mesmo padrão de nome dos plan* de negocio.js.
import { validarJogo } from './loterias.js';

// Cópia ordenada — a ordem digitada não importa para a identidade do jogo.
export function normalizarDezenas(dezenas) {
  return [...dezenas].sort((a, b) => a - b);
}

export function chaveJogo(dezenas) {
  return normalizarDezenas(dezenas).join('-');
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

  const porChave = new Map();
  for (const item of sequencia) {
    const chave = chaveJogo(item.dezenas);
    const registro = porChave.get(chave);
    if (registro) {
      registro.vezes += 1;
      if (!registro.conjuntos.includes(item.origem)) registro.conjuntos.push(item.origem);
    } else {
      porChave.set(chave, { dezenas: normalizarDezenas(item.dezenas), vezes: 1, conjuntos: [item.origem] });
    }
  }
  const repetidos = [...porChave.values()].filter(r => r.vezes > 1);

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
