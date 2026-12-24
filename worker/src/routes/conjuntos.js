// Biblioteca de conjuntos de jogos reutilizáveis — organizador (autenticado
// via Cloudflare Access). Ver
// docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md.
import { json, readJson, requireString } from '../lib/http.js';
import { ApiError, classifyD1Error } from '../lib/errors.js';
import { newId, nowIso } from '../lib/ids.js';
import { LOTERIAS, validarJogo } from '../lib/loterias.js';
import { serializeConjunto } from '../lib/serializers.js';
import { TIPOS_ESTRATEGIA, TIPO_SEM_DEZENAS_BASE } from '../lib/estrategias.js';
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

// Os três campos do comprovante, aparados e validados. Mesma leitura para o
// conjunto e para o comprovante legado de putEstrategia.
export function lerComprovante(body) {
  return {
    comprovanteNumero: String(body.comprovante_numero || '').trim() || null,
    comprovanteData: lerFormatado(body, 'comprovante_data', /^\d{4}-\d{2}-\d{2}$/, 'AAAA-MM-DD'),
    comprovanteHorario: lerFormatado(body, 'comprovante_horario', /^\d{2}:\d{2}$/, 'HH:MM'),
  };
}

// Valida e normaliza o corpo de criação/atualização. Lança ApiError na
// primeira coisa errada — o organizador corrige uma por vez, e é o que o
// admin já espera das outras telas.
function lerCorpo(body) {
  const nome = requireString(body, 'nome');
  const loteria = requireString(body, 'loteria');
  if (!LOTERIAS[loteria]) throw new ApiError(400, `Loteria desconhecida: ${loteria}`);

  const estrategia = body.estrategia || {};
  const tipo = estrategia.tipo || 'SIMPLES';
  if (!TIPOS_ESTRATEGIA.includes(tipo)) throw new ApiError(400, 'Tipo de estratégia inválido.');

  const dezenasBase = tipo !== TIPO_SEM_DEZENAS_BASE
    && Array.isArray(estrategia.dezenas_base) && estrategia.dezenas_base.length
    ? JSON.stringify(estrategia.dezenas_base.map(Number))
    : null;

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
    loteria,
    tipo,
    dezenasBase,
    descricao: estrategia.descricao || null,
    observacao: body.observacao || null,
    // Na raiz do conjunto, não dentro de `estrategia`: o comprovante não é
    // estratégia, é a prova de que esta aposta foi registrada na lotérica.
    ...lerComprovante(body),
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

  try {
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO conjuntos_jogos (id, nome, loteria, estrategia_tipo, estrategia_dezenas_base,
                                     estrategia_descricao, observacao, comprovante_numero,
                                     comprovante_data, comprovante_horario, criado_em)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)
      `).bind(id, dados.nome, dados.loteria, dados.tipo, dados.dezenasBase,
        dados.descricao, dados.observacao, dados.comprovanteNumero,
        dados.comprovanteData, dados.comprovanteHorario, agora),
      ...statementsItens(env, id, plano.jogos, agora),
    ]);
  } catch (err) {
    const classificado = classifyD1Error(err);
    if (classificado.status === 409) {
      throw new ApiError(409, `Já existe um conjunto chamado "${dados.nome}" nessa loteria.`);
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

  try {
    await env.DB.batch([
      env.DB.prepare(`
        UPDATE conjuntos_jogos
        SET nome=?, loteria=?, estrategia_tipo=?, estrategia_dezenas_base=?,
            estrategia_descricao=?, observacao=?, comprovante_numero=?,
            comprovante_data=?, comprovante_horario=?, atualizado_em=?
        WHERE id=?
      `).bind(dados.nome, dados.loteria, dados.tipo, dados.dezenasBase,
        dados.descricao, dados.observacao, dados.comprovanteNumero,
        dados.comprovanteData, dados.comprovanteHorario, agora, id),
      env.DB.prepare(`DELETE FROM conjunto_jogos_itens WHERE conjunto_id=?`).bind(id),
      ...statementsItens(env, id, plano.jogos, agora),
    ]);
  } catch (err) {
    const classificado = classifyD1Error(err);
    if (classificado.status === 409) {
      throw new ApiError(409, `Já existe um conjunto chamado "${dados.nome}" nessa loteria.`);
    }
    throw classificado;
  }

  return json({ ok: true, total: plano.jogos.length });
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
      comprovante_numero: l.comprovante_numero,
      comprovante_data: l.comprovante_data,
      comprovante_horario: l.comprovante_horario,
      jogos: jogosPorId.get(l.id) || [],
    }));
}
