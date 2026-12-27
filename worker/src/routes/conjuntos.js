// Biblioteca de conjuntos de jogos reutilizáveis — organizador (autenticado
// via Cloudflare Access). Ver
// docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md.
import { json, readJson, requireString } from '../lib/http.js';
import { ApiError, classifyD1Error } from '../lib/errors.js';
import { newId, nowIso } from '../lib/ids.js';
import { LOTERIAS, regrasLoteria, validarJogo } from '../lib/loterias.js';
import { serializeConjunto } from '../lib/serializers.js';
import {
  TIPOS_ESTRATEGIA, TIPO_SEM_DEZENAS_BASE, TIPO_COM_DESDOBRAMENTO,
  CAMPOS_DESDOBRAMENTO, nomeAutomaticoConjunto, prefixoAutomaticoConjunto,
  prefixoDoNome, proximaVersaoConjunto, versaoDoNome,
} from '../lib/estrategias.js';
import { planJogosRepetidos, lerDuplicados } from '../lib/conjuntos.js';

// Campo opcional do comprovante: vazio é ausência; preenchido precisa estar no
// formato que os campos date/time do admin entendem. Fora dele o campo aparece
// vazio na edição, e salvar apagaria o comprovante sem aviso.
function lerFormatado(body, campo, formato, exemplo) {
  const valor = String(body[campo] || '').trim();
  if (!valor) return null;
  if (!formato.test(valor)) throw new ApiError(400, `${campo} deve estar no formato ${exemplo}.`);
  return valor;
}

// Os três campos do comprovante, aparados e validados. O conjunto não guarda
// comprovante (ele é reaproveitado em vários concursos): quem usa esta leitura
// são aplicarConjuntos (um comprovante por conjunto aplicado) e o comprovante
// legado de putEstrategia.
export function lerComprovante(body) {
  return {
    comprovanteNumero: String(body.comprovante_numero || '').trim() || null,
    comprovanteData: lerFormatado(body, 'comprovante_data', /^\d{4}-\d{2}-\d{2}$/, 'AAAA-MM-DD'),
    comprovanteHorario: lerFormatado(body, 'comprovante_horario', /^\d{2}:\d{2}$/, 'HH:MM'),
  };
}

// Os cinco campos do desdobramento (migração 0015). Inteiro positivo ou nulo —
// nada de texto, porque o nome automático e a tela leem esses números. Em
// qualquer tipo que não seja DESDOBRAMENTO os valores são DESCARTADOS em
// silêncio e nem chegam a ser validados, mesma política com que TERCEIROS já
// descarta dezenas_base (ver estrategias.js).
// Como cada campo se chama na tela. Quem lê o erro é o organizador do bolão,
// que nunca viu o nome da coluna — a mensagem fala o rótulo, não o campo.
const ROTULOS_DESDOBRAMENTO = {
  universo: 'universo de números',
  dezenas_por_jogo: 'dezenas por jogo',
  jogos_totais: 'jogos totais',
  garante_acertos: 'garante quantos acertos',
  acertos_necessarios: 'acertando quantos números',
};

// Número ou texto numérico, nada mais: `Number(true)` é 1 e `Number([22])` é
// 22, e nenhum dos dois é o que o organizador digitou num campo numérico.
function lerInteiroPositivo(bruto, rotulo) {
  const erro = new ApiError(400, `Informe um número inteiro maior que zero em "${rotulo}".`);
  let n;
  if (typeof bruto === 'number') {
    n = bruto;
  } else if (typeof bruto === 'string') {
    if (bruto.trim() === '') return null;           // vazio é ausência, não erro
    n = Number(bruto);
  } else {
    throw erro;
  }
  if (!Number.isInteger(n) || n <= 0) throw erro;
  return n;
}

function lerDesdobramento(estrategia, tipo, loteria) {
  const vazio = {
    universo: null, dezenasPorJogo: null, jogosTotais: null,
    garanteAcertos: null, acertosNecessarios: null,
  };
  if (tipo !== TIPO_COM_DESDOBRAMENTO) return vazio;

  const lido = {};
  for (const campo of Object.keys(CAMPOS_DESDOBRAMENTO)) {
    const bruto = estrategia[campo];
    if (bruto == null) { lido[campo] = null; continue; }
    lido[campo] = lerInteiroPositivo(bruto, ROTULOS_DESDOBRAMENTO[campo]);
  }

  const regra = regrasLoteria(loteria);
  const { universo, dezenas_por_jogo: dezenasPorJogo, jogos_totais: jogosTotais } = lido;
  const { garante_acertos: garanteAcertos, acertos_necessarios: acertosNecessarios } = lido;

  if (universo != null && regra.faixaMax != null && universo > regra.faixaMax) {
    throw new ApiError(400, `Universo de no máximo ${regra.faixaMax} números para ${regra.nome}.`);
  }
  if (dezenasPorJogo != null && regra.dezenasMin != null && dezenasPorJogo < regra.dezenasMin) {
    throw new ApiError(400, `Mínimo de ${regra.dezenasMin} dezenas por jogo para ${regra.nome}.`);
  }
  if (dezenasPorJogo != null && regra.dezenasMax != null && dezenasPorJogo > regra.dezenasMax) {
    throw new ApiError(400, `Máximo de ${regra.dezenasMax} dezenas por jogo para ${regra.nome}.`);
  }
  // Não se monta um jogo de 15 dezenas escolhendo entre 10 números.
  if (universo != null && dezenasPorJogo != null && dezenasPorJogo > universo) {
    throw new ApiError(400, `Não dá para montar jogos de ${dezenasPorJogo} dezenas num universo de ${universo} números.`);
  }
  if (universo != null && acertosNecessarios != null && acertosNecessarios > universo) {
    throw new ApiError(400, `Não dá para acertar ${acertosNecessarios} números num universo de ${universo}.`);
  }
  // Não se garante uma quina (5) acertando só 4 números do universo.
  if (garanteAcertos != null && acertosNecessarios != null && garanteAcertos > acertosNecessarios) {
    throw new ApiError(400, `A estratégia não garante ${garanteAcertos} acertos com apenas ${acertosNecessarios} números acertados.`);
  }

  return { universo, dezenasPorJogo, jogosTotais, garanteAcertos, acertosNecessarios };
}

// Valida e normaliza o corpo de criação/atualização. Lança ApiError na
// primeira coisa errada — o organizador corrige uma por vez, e é o que o
// admin já espera das outras telas.
function lerCorpo(body) {
  // `nome_automatico: true` no corpo diz que o nome foi gerado pelo servidor,
  // não digitado: nesse caso `nome` é dispensável (o servidor o monta) e uma
  // colisão vira sufixo em vez de 409. Ver resolverNome().
  const nomeAutomatico = body.nome_automatico === true;
  const nome = nomeAutomatico ? String(body.nome || '').trim() : requireString(body, 'nome');
  const loteria = requireString(body, 'loteria');
  if (!LOTERIAS[loteria]) throw new ApiError(400, `Loteria desconhecida: ${loteria}`);

  const estrategia = body.estrategia || {};
  const tipo = estrategia.tipo || 'SIMPLES';
  if (!TIPOS_ESTRATEGIA.includes(tipo)) throw new ApiError(400, 'Tipo de estratégia inválido.');

  const dezenasBase = tipo !== TIPO_SEM_DEZENAS_BASE
    && Array.isArray(estrategia.dezenas_base) && estrategia.dezenas_base.length
    ? JSON.stringify(estrategia.dezenas_base.map(Number))
    : null;

  const desdobramento = lerDesdobramento(estrategia, tipo, loteria);

  const jogosInput = body.jogos;
  if (!Array.isArray(jogosInput) || jogosInput.length === 0) {
    throw new ApiError(400, 'Informe ao menos um jogo.');
  }
  const erros = [];
  jogosInput.forEach((dezenas, i) => {
    const { valido, erro } = validarJogo(loteria, dezenas);
    if (!valido) erros.push(`Jogo ${i + 1}: ${erro}`);
  });
  if (erros.length) throw new ApiError(400, erros.join(' | '));

  const duplicados = lerDuplicados(body.duplicados);

  return {
    nome,
    nomeAutomatico,
    loteria,
    tipo,
    dezenasBase,
    desdobramento,
    descricao: estrategia.descricao || null,
    observacao: body.observacao || null,
    jogos: jogosInput.map(dezenas => dezenas.map(Number)),
    duplicados,
  };
}

// Os INSERT dos itens entram no mesmo env.DB.batch() do INSERT/UPDATE do
// conjunto: um erro no meio não pode deixar um conjunto sem jogos.
function statementsItens(env, conjuntoId, jogos, agora) {
  return jogos.map((dezenas, i) => env.DB.prepare(`
    INSERT INTO conjunto_jogos_itens (id, conjunto_id, ordem, dezenas, criado_em) VALUES (?,?,?,?,?)
  `).bind(newId(), conjuntoId, i + 1, JSON.stringify(dezenas), agora));
}

async function itensDe(env, conjuntoId) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM conjunto_jogos_itens WHERE conjunto_id=? ORDER BY ordem`
  ).bind(conjuntoId).all();
  return results;
}

async function getConjuntoOrThrow(env, id) {
  const row = await env.DB.prepare(`SELECT * FROM conjuntos_jogos WHERE id=?`).bind(id).first();
  if (!row) throw new ApiError(404, 'Conjunto não encontrado.');
  return row;
}

// Nome final do conjunto.
//
// DIGITADO pelo organizador: devolvido como veio, e uma colisão continua dando
// o 409 de sempre (ele escolheu o nome, só ele pode trocar). O `_v{n}` é só do
// nome automático — e é por isso que um conjunto do formato antigo
// (`MS-DESD-22-6-101-4em5`), editado com o nome automático desligado, continua
// com o nome que o organizador já conhece: nada é renomeado retroativamente.
//
// AUTOMÁTICO: o servidor monta o nome a partir da loteria, do tipo, dos números
// do desdobramento e de uma versão `_v{n}` sequencial POR ESTRATÉGIA — isto é,
// por prefixo do nome. Cada configuração tem sua própria contagem, então o
// primeiro TERCEIROS de uma loteria é `_v1` mesmo que ela já tenha dez
// desdobramentos.
//
//  - criando: a versão é o maior `v` já usado por nomes do MESMO prefixo + 1,
//    contando também os arquivados (ver proximaVersaoConjunto). Nunca a
//    quantidade de conjuntos: assim apagar ou arquivar um não faz o número
//    voltar atrás e bater num nome que ainda existe.
//  - editando: a versão é PRESERVADA enquanto o prefixo não muda (o conjunto
//    continua sendo a mesma estratégia), senão o nome mudaria a cada edição.
//    Três casos caem na versão nova: nome antigo sem `_v`, troca de loteria (o
//    `v` de uma não vale na outra — a consulta abaixo é por loteria, então o
//    conjunto nem aparece nela) e mudança de tipo ou dos números, que muda o
//    prefixo e portanto a sequência.
//
// O `_v{n}` garante a unicidade no caminho normal, mas não manda em nome
// digitado à mão nem em dado importado: se mesmo assim o nome final já existir
// nessa loteria, vale o menor sufixo livre (`-2`, `-3`, ...) em vez de recusar
// — o índice único idx_conjuntos_nome não aceitaria a duplicata.
// `idAtual` sai da conta da colisão: o conjunto não colide consigo mesmo.
async function resolverNome(env, dados, idAtual = null) {
  if (!dados.nomeAutomatico) return dados.nome;
  const { results } = await env.DB.prepare(
    `SELECT id, nome FROM conjuntos_jogos WHERE loteria=?`
  ).bind(dados.loteria).all();
  const prefixo = prefixoAutomaticoConjunto(dados.loteria, dados.tipo, dados.desdobramento);
  const atual = idAtual ? results.find(r => r.id === idAtual) : null;
  // Preservar a versão só vale enquanto o conjunto continua sendo A MESMA
  // estratégia. Mudar os números do desdobramento muda o prefixo, e com ele a
  // sequência: carregar o `v` antigo para a sequência nova daria um número que
  // não é dela (um `_v7` onde não existe `_v1`) e poderia bater num nome que já
  // existe. Nesse caso a versão é recalculada para o prefixo novo.
  const versaoAtual = atual && prefixoDoNome(atual.nome) === prefixo
    ? versaoDoNome(atual.nome)
    : null;
  const versao = versaoAtual != null
    ? versaoAtual
    : proximaVersaoConjunto(results.map(r => r.nome), prefixo);
  const base = nomeAutomaticoConjunto(dados.loteria, dados.tipo, dados.desdobramento, versao);
  const usados = new Set(results.filter(r => r.id !== idAtual).map(r => r.nome));
  if (!usados.has(base)) return base;
  let n = 2;
  while (usados.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

export async function listar(env, request) {
  const url = new URL(request.url);
  const loteria = url.searchParams.get('loteria');
  const incluirArquivados = url.searchParams.get('incluir_arquivados') === '1';

  const where = [];
  const binds = [];
  if (!incluirArquivados) where.push('c.arquivado_em IS NULL');
  if (loteria) { where.push('c.loteria = ?'); binds.push(loteria); }

  const { results } = await env.DB.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM conjunto_jogos_itens i WHERE i.conjunto_id = c.id) AS total_jogos
    FROM conjuntos_jogos c
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY c.loteria, c.nome
  `).bind(...binds).all();

  return json({ conjuntos: results.map(r => serializeConjunto(r)) });
}

export async function detalhe(env, id) {
  const row = await getConjuntoOrThrow(env, id);
  return json({ conjunto: serializeConjunto(row, await itensDe(env, id)) });
}

export async function criar(env, request) {
  const dados = lerCorpo(await readJson(request));
  // Este 409 NÃO é o de nome duplicado (ApiError, corpo `{ error }`): o de
  // jogos repetidos tem corpo `{ ok: false, duplicados }`, e é por `duplicados`
  // no corpo que a tela distingue os dois.
  const plano = planJogosRepetidos(dados.jogos, dados.duplicados);
  if (!plano.ok) return json({ ok: false, duplicados: plano.repetidos }, 409);
  const id = newId();
  const agora = nowIso();
  const nome = await resolverNome(env, dados);

  try {
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO conjuntos_jogos (id, nome, loteria, estrategia_tipo, estrategia_dezenas_base,
                                     estrategia_descricao, estrategia_universo,
                                     estrategia_dezenas_por_jogo, estrategia_jogos_totais,
                                     estrategia_garante_acertos, estrategia_acertos_necessarios,
                                     observacao, criado_em)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).bind(id, nome, dados.loteria, dados.tipo, dados.dezenasBase,
        dados.descricao, dados.desdobramento.universo, dados.desdobramento.dezenasPorJogo,
        dados.desdobramento.jogosTotais, dados.desdobramento.garanteAcertos,
        dados.desdobramento.acertosNecessarios, dados.observacao, agora),
      ...statementsItens(env, id, plano.jogos, agora),
    ]);
  } catch (err) {
    const classificado = classifyD1Error(err);
    if (classificado.status === 409) {
      throw new ApiError(409, `Já existe um conjunto chamado "${nome}" nessa loteria.`);
    }
    throw classificado;
  }

  const row = await getConjuntoOrThrow(env, id);
  return json({ conjunto: serializeConjunto(row, await itensDe(env, id)) });
}

// Substitui a lista de jogos inteira, mesma semântica de putJogos: o
// organizador cola o conjunto novo e salva, não edita jogo por jogo.
export async function atualizar(env, request, id) {
  await getConjuntoOrThrow(env, id);
  const dados = lerCorpo(await readJson(request));
  // Este 409 NÃO é o de nome duplicado (ApiError, corpo `{ error }`): o de
  // jogos repetidos tem corpo `{ ok: false, duplicados }`, e é por `duplicados`
  // no corpo que a tela distingue os dois.
  const plano = planJogosRepetidos(dados.jogos, dados.duplicados);
  if (!plano.ok) return json({ ok: false, duplicados: plano.repetidos }, 409);
  const agora = nowIso();
  const nome = await resolverNome(env, dados, id);

  try {
    await env.DB.batch([
      env.DB.prepare(`
        UPDATE conjuntos_jogos
        SET nome=?, loteria=?, estrategia_tipo=?, estrategia_dezenas_base=?,
            estrategia_descricao=?, estrategia_universo=?, estrategia_dezenas_por_jogo=?,
            estrategia_jogos_totais=?, estrategia_garante_acertos=?,
            estrategia_acertos_necessarios=?, observacao=?, atualizado_em=?
        WHERE id=?
      `).bind(nome, dados.loteria, dados.tipo, dados.dezenasBase,
        dados.descricao, dados.desdobramento.universo, dados.desdobramento.dezenasPorJogo,
        dados.desdobramento.jogosTotais, dados.desdobramento.garanteAcertos,
        dados.desdobramento.acertosNecessarios, dados.observacao, agora, id),
      env.DB.prepare(`DELETE FROM conjunto_jogos_itens WHERE conjunto_id=?`).bind(id),
      ...statementsItens(env, id, plano.jogos, agora),
    ]);
  } catch (err) {
    const classificado = classifyD1Error(err);
    if (classificado.status === 409) {
      throw new ApiError(409, `Já existe um conjunto chamado "${nome}" nessa loteria.`);
    }
    throw classificado;
  }

  // Devolve o conjunto salvo, como o POST: com nome automático quem decide o
  // nome é esta rota (e ela resolve colisão com sufixo -2, -3), então a tela só
  // consegue reexibir o nome que valeu se ele vier aqui. `ok` e `total` ficam
  // onde estavam — quem já lia o total continua lendo.
  const row = await getConjuntoOrThrow(env, id);
  return json({
    ok: true,
    total: plano.jogos.length,
    conjunto: serializeConjunto(row, await itensDe(env, id)),
  });
}

// Arquivar, não apagar: o conjunto sai do seletor e das listas, e nada é
// perdido. Exclusão definitiva fica fora de escopo de propósito.
export async function arquivar(env, id) {
  await getConjuntoOrThrow(env, id);
  const agora = nowIso();
  await env.DB.prepare(`UPDATE conjuntos_jogos SET arquivado_em=?, atualizado_em=? WHERE id=?`)
    .bind(agora, agora, id).run();
  return json({ ok: true });
}

export async function setArquivamento(env, request, id) {
  await getConjuntoOrThrow(env, id);
  const body = await readJson(request);
  const arquivado = body.arquivado === true;
  const agora = nowIso();
  await env.DB.prepare(`UPDATE conjuntos_jogos SET arquivado_em=?, atualizado_em=? WHERE id=?`)
    .bind(arquivado ? agora : null, agora, id).run();
  return json({ ok: true, arquivado });
}

// Lê conjuntos com os jogos já desserializados, na ordem dos ids pedidos
// (a ordem da escolha do organizador é o que define a ordem dos jogos no
// bolão). Ids inexistentes são omitidos; quem chama decide o que fazer com
// a diferença de tamanho.
export async function lerConjuntos(env, ids) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const marcadores = ids.map(() => '?').join(',');

  const { results: linhas } = await env.DB.prepare(
    `SELECT * FROM conjuntos_jogos WHERE id IN (${marcadores})`
  ).bind(...ids).all();
  const { results: itens } = await env.DB.prepare(
    `SELECT * FROM conjunto_jogos_itens WHERE conjunto_id IN (${marcadores}) ORDER BY conjunto_id, ordem`
  ).bind(...ids).all();

  const porId = new Map(linhas.map(l => [l.id, l]));
  const jogosPorId = new Map();
  for (const item of itens) {
    if (!jogosPorId.has(item.conjunto_id)) jogosPorId.set(item.conjunto_id, []);
    jogosPorId.get(item.conjunto_id).push(JSON.parse(item.dezenas));
  }

  return ids
    .map(id => porId.get(id))
    .filter(Boolean)
    .map(l => ({
      id: l.id,
      nome: l.nome,
      loteria: l.loteria,
      estrategia_tipo: l.estrategia_tipo,
      estrategia_dezenas_base: l.estrategia_dezenas_base ? JSON.parse(l.estrategia_dezenas_base) : null,
      estrategia_descricao: l.estrategia_descricao,
      jogos: jogosPorId.get(l.id) || [],
    }));
}
