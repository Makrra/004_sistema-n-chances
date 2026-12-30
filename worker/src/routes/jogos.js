// Estratégia, jogos e resultado do sorteio de um bolão — organizador
// (autenticado via Cloudflare Access). Ver
// docs/funcionalidade-jogos-resultado-sorteio.md, seções 5-8.
import { json, readJson } from '../lib/http.js';
import { ApiError, classifyD1Error } from '../lib/errors.js';
import { newId, nowIso } from '../lib/ids.js';
import { toCentavos } from '../lib/money.js';
import { validarJogo } from '../lib/loterias.js';
import { serializeEstrategia, serializeJogo, serializeResultado } from '../lib/serializers.js';
import { TIPOS_ESTRATEGIA, TIPO_SEM_DEZENAS_BASE } from '../lib/estrategias.js';
import { planAplicarConjuntos, planJogosRepetidos, lerDuplicados } from '../lib/conjuntos.js';
import { lerComprovante, lerConjuntos } from './conjuntos.js';

async function getBolaoOrThrow(env, bolaoId) {
  const bolao = await env.DB.prepare(`SELECT * FROM boloes WHERE id=?`).bind(bolaoId).first();
  if (!bolao) throw new ApiError(404, 'Bolão não encontrado.');
  return bolao;
}

// ============================================================
// ESTRATÉGIA
// ============================================================
export async function getEstrategia(env, bolaoId) {
  const row = await env.DB.prepare(`SELECT * FROM bolao_estrategias WHERE bolao_id=?`).bind(bolaoId).first();
  return json({ estrategia: serializeEstrategia(row) });
}

export async function putEstrategia(env, request, bolaoId) {
  await getBolaoOrThrow(env, bolaoId);
  const body = await readJson(request);
  const tipo = body.tipo || 'SIMPLES';
  if (!TIPOS_ESTRATEGIA.includes(tipo)) {
    throw new ApiError(400, 'Tipo de estratégia inválido.');
  }
  const dezenasBase = tipo !== TIPO_SEM_DEZENAS_BASE
    && Array.isArray(body.dezenas_base) && body.dezenas_base.length
    ? JSON.stringify(body.dezenas_base.map(Number))
    : null;
  const descricao = body.descricao || null;
  const { comprovanteNumero, comprovanteData, comprovanteHorario } = lerComprovante(body);
  const agora = nowIso();

  const existente = await env.DB.prepare(`SELECT bolao_id FROM bolao_estrategias WHERE bolao_id=?`).bind(bolaoId).first();
  try {
    if (existente) {
      await env.DB.prepare(`
        UPDATE bolao_estrategias
        SET tipo=?, dezenas_base=?, descricao=?, comprovante_numero=?, comprovante_horario=?, comprovante_data=?, atualizado_em=?
        WHERE bolao_id=?
      `).bind(tipo, dezenasBase, descricao, comprovanteNumero, comprovanteHorario, comprovanteData, agora, bolaoId).run();
    } else {
      await env.DB.prepare(`
        INSERT INTO bolao_estrategias (bolao_id, tipo, dezenas_base, descricao, comprovante_numero, comprovante_horario, comprovante_data, criado_em)
        VALUES (?,?,?,?,?,?,?,?)
      `).bind(bolaoId, tipo, dezenasBase, descricao, comprovanteNumero, comprovanteHorario, comprovanteData, agora).run();
    }
  } catch (err) { throw classifyD1Error(err); }

  return json({ ok: true });
}

// ============================================================
// JOGOS
// ============================================================
export async function getJogos(env, bolaoId) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM jogos WHERE bolao_id=? ORDER BY ordem`
  ).bind(bolaoId).all();
  return json({ jogos: results.map(r => serializeJogo(r)) });
}

// Substitui a lista inteira de jogos de um bolão (fluxo "colar e salvar" do
// UC02). Body: { jogos: [[1,2,3,4,5,6], [7,8,9,10,11,12], ...] } — cada item
// já é um array de dezenas (o parse de texto colado acontece no client, mas
// o servidor sempre revalida contra as regras da loteria: não confia no
// client, mesmo padrão de resolverSaldo em negocio.js).
export async function putJogos(env, request, bolaoId) {
  const bolao = await getBolaoOrThrow(env, bolaoId);
  const body = await readJson(request);
  const jogosInput = body.jogos;
  if (!Array.isArray(jogosInput) || jogosInput.length === 0) {
    throw new ApiError(400, 'Informe ao menos um jogo.');
  }

  const erros = [];
  jogosInput.forEach((dezenas, i) => {
    const { valido, erro } = validarJogo(bolao.loteria, dezenas);
    if (!valido) erros.push(`Linha ${i + 1}: ${erro}`);
  });
  if (erros.length) throw new ApiError(400, erros.join(' | '));

  const duplicados = lerDuplicados(body.duplicados);
  // `linhas` do relatório é a posição em jogosInput: não filtrar antes daqui.
  const plano = planJogosRepetidos(jogosInput.map(d => d.map(Number)), duplicados);
  if (!plano.ok) return json({ ok: false, duplicados: plano.repetidos }, 409);

  const agora = nowIso();
  const statements = [
    env.DB.prepare(`DELETE FROM jogos WHERE bolao_id=?`).bind(bolaoId),
    // O comprovante só vale como prova enquanto atesta aqueles jogos: jogos
    // digitados à mão não têm comprovante, então as apostas registradas e o
    // comprovante legado de bolao_estrategias saem no mesmo batch em que os
    // jogos são substituídos.
    env.DB.prepare(`DELETE FROM bolao_apostas WHERE bolao_id=?`).bind(bolaoId),
    env.DB.prepare(`
      UPDATE bolao_estrategias
      SET comprovante_numero=NULL, comprovante_data=NULL, comprovante_horario=NULL, atualizado_em=?
      WHERE bolao_id=?
    `).bind(agora, bolaoId),
    ...plano.jogos.map((dezenas, i) => env.DB.prepare(`
      INSERT INTO jogos (id, bolao_id, ordem, dezenas, criado_em) VALUES (?,?,?,?,?)
    `).bind(newId(), bolaoId, i + 1, JSON.stringify(dezenas), agora)),
  ];

  try {
    await env.DB.batch(statements);
  } catch (err) { throw classifyD1Error(err); }

  return json({ ok: true, total: plano.jogos.length });
}

// ============================================================
// RESULTADO DO SORTEIO
// ============================================================
export async function getResultado(env, bolaoId) {
  const row = await env.DB.prepare(`SELECT * FROM resultados_sorteio WHERE bolao_id=?`).bind(bolaoId).first();
  return json({ resultado: serializeResultado(row) });
}

export async function putResultado(env, request, bolaoId) {
  await getBolaoOrThrow(env, bolaoId);
  const body = await readJson(request);
  const dezenasSorteadas = body.dezenas_sorteadas;
  if (!Array.isArray(dezenasSorteadas) || dezenasSorteadas.length === 0) {
    throw new ApiError(400, 'Informe as dezenas sorteadas.');
  }
  const premiacoes = Array.isArray(body.premiacoes) ? body.premiacoes.map(p => ({
    faixa: p.faixa || null,
    acertos_necessarios: p.acertos_necessarios != null ? Number(p.acertos_necessarios) : null,
    ganhadores: p.ganhadores != null ? Number(p.ganhadores) : null,
    valor_rateio_centavos: p.valor_rateio != null ? toCentavos(p.valor_rateio) : null,
  })) : [];
  const dataApuracao = body.data_apuracao || null;
  const fonte = body.fonte === 'api_caixa' ? 'api_caixa' : 'manual';
  const agora = nowIso();

  const existente = await env.DB.prepare(`SELECT bolao_id FROM resultados_sorteio WHERE bolao_id=?`).bind(bolaoId).first();
  try {
    if (existente) {
      await env.DB.prepare(`
        UPDATE resultados_sorteio
        SET dezenas_sorteadas=?, data_apuracao=?, premiacoes=?, fonte=?, atualizado_em=?
        WHERE bolao_id=?
      `).bind(
        JSON.stringify(dezenasSorteadas.map(Number)), dataApuracao,
        JSON.stringify(premiacoes), fonte, agora, bolaoId,
      ).run();
    } else {
      await env.DB.prepare(`
        INSERT INTO resultados_sorteio (bolao_id, dezenas_sorteadas, data_apuracao, premiacoes, fonte, criado_em)
        VALUES (?,?,?,?,?,?)
      `).bind(
        bolaoId, JSON.stringify(dezenasSorteadas.map(Number)), dataApuracao,
        JSON.stringify(premiacoes), fonte, agora,
      ).run();

      // Conjunto de terceiros é volátil: o organizador não tem domínio sobre
      // ele e, passado o sorteio, quase nunca o usa de novo. Então, na PRIMEIRA
      // vez que o resultado é salvo, os conjuntos TERCEIROS aplicados a este
      // bolão são arquivados — saem das listas e do seletor, sem perder nada
      // (dá para ver em `incluir_arquivados` e desarquivar). Só na primeira
      // vez, de propósito: se o organizador desarquivar e depois corrigir o
      // resultado, o conjunto não é arquivado por cima da decisão dele.
      await env.DB.prepare(`
        UPDATE conjuntos_jogos SET arquivado_em=?, atualizado_em=?
        WHERE estrategia_tipo='TERCEIROS' AND arquivado_em IS NULL
          AND id IN (SELECT conjunto_id FROM bolao_apostas
                     WHERE bolao_id=? AND conjunto_id IS NOT NULL)
      `).bind(agora, agora, bolaoId).run();
    }
  } catch (err) { throw classifyD1Error(err); }

  return json({ ok: true });
}

// ============================================================
// APLICAR CONJUNTOS DE JOGOS AO BOLÃO
// ============================================================
// Substitui a lista de jogos do bolão pelos jogos dos conjuntos escolhidos,
// na ordem da escolha, e grava a estratégia resolvida. Ver
// docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md, seções 4 e 5.
//
// Com jogos repetidos entre os conjuntos e `duplicados: 'avisar'` (o
// padrão), devolve 409 com o relatório e NÃO grava nada — quem decide é o
// organizador, que reenvia com 'manter' ou 'remover'.
//
// Body: { conjuntos: [{ id, comprovante_numero?, comprovante_data?,
// comprovante_horario? }], duplicados? }. O comprovante é digitado aqui, a
// cada aplicação: o conjunto é reaproveitado em vários concursos.
const MAX_CONJUNTOS_POR_APLICACAO = 20;

export async function aplicarConjuntos(env, request, bolaoId) {
  const bolao = await getBolaoOrThrow(env, bolaoId);
  const body = await readJson(request);
  const lista = body.conjuntos;
  if (!Array.isArray(lista) || lista.length === 0) {
    throw new ApiError(400, 'Escolha ao menos um conjunto de jogos.');
  }
  if (!lista.every(c => c && typeof c.id === 'string' && c.id)) {
    throw new ApiError(400, 'Identificador de conjunto inválido.');
  }
  // Limite técnico, não regra de produto: lerConjuntos monta um IN (...) com um
  // parâmetro por id, e o D1 aceita só cerca de 100 parâmetros por consulta.
  if (lista.length > MAX_CONJUNTOS_POR_APLICACAO) {
    throw new ApiError(400, `Escolha no máximo ${MAX_CONJUNTOS_POR_APLICACAO} conjuntos por vez.`);
  }

  // Validado aqui, e não só na função pura: planAplicarConjuntos trata
  // qualquer valor que não seja 'remover' como "mantém tudo", então um erro de
  // digitação como 'remove' gravaria os repetidos em silêncio.
  const duplicados = lerDuplicados(body.duplicados);

  // Mesma leitura do comprovante legado: apara, trata só espaços como ausência
  // e recusa data ou horário fora do formato, antes de qualquer gravação.
  const comprovantes = lista.map(c => lerComprovante(c));
  const ids = lista.map(c => c.id);

  const escolhidos = await lerConjuntos(env, ids);
  if (escolhidos.length !== ids.length) {
    throw new ApiError(400, 'Algum conjunto escolhido não existe mais.');
  }

  const plano = planAplicarConjuntos({
    loteriaBolao: bolao.loteria,
    conjuntos: escolhidos,
    duplicados,
  });

  if (!plano.ok) {
    if (plano.motivo === 'duplicados') {
      return json({ ok: false, duplicados: plano.duplicados }, 409);
    }
    throw new ApiError(400, plano.erro);
  }

  const agora = nowIso();
  const statements = [
    env.DB.prepare(`DELETE FROM jogos WHERE bolao_id=?`).bind(bolaoId),
    ...plano.jogos.map((dezenas, i) => env.DB.prepare(`
      INSERT INTO jogos (id, bolao_id, ordem, dezenas, criado_em) VALUES (?,?,?,?,?)
    `).bind(newId(), bolaoId, i + 1, JSON.stringify(dezenas), agora)),
  ];

  // As apostas registradas do bolão: UMA POR CONJUNTO APLICADO, mesmo sem
  // nenhum dos três campos de comprovante. Entram no MESMO batch dos jogos — a
  // consistência entre "estes jogos" e "estes comprovantes" é o que dá sentido
  // à prova pública.
  //
  // A aposta sem comprovante é gravada de propósito: a tela do admin restaura a
  // lista de conjuntos aplicados a partir destas linhas (pelo `conjunto_id`).
  // Quando o conjunto sem comprovante não virava aposta, ele sumia da lista e
  // os jogos dele eram apagados em silêncio na aplicação seguinte — por
  // exemplo ao corrigir só o comprovante de outro conjunto.
  //
  // O preço: existem apostas sem nada a exibir. Quem filtra é a página pública
  // (ver `detailPublico`), que mostra comprovante e não aposta.
  //
  // `ordem` é a posição do conjunto na lista escolhida — toda aplicação vira
  // aposta, então a numeração não tem mais como ficar com buraco.
  const apostas = comprovantes
    .map((comprovante, i) => ({ conjuntoId: ids[i], ...comprovante }));
  statements.push(env.DB.prepare(`DELETE FROM bolao_apostas WHERE bolao_id=?`).bind(bolaoId));
  apostas.forEach((a, i) => {
    statements.push(env.DB.prepare(`
      INSERT INTO bolao_apostas (id, bolao_id, ordem, conjunto_id, comprovante_numero,
                                 comprovante_data, comprovante_horario, criado_em)
      VALUES (?,?,?,?,?,?,?,?)
    `).bind(newId(), bolaoId, i + 1, a.conjuntoId, a.comprovanteNumero,
      a.comprovanteData, a.comprovanteHorario, agora));
  });

  // Os campos comprovante_* de bolao_estrategias são o legado de um comprovante
  // único por bolão. Ele atestava os jogos antigos, então é zerado junto com a
  // troca deles; os comprovantes digitados na aplicação vão só para bolao_apostas.
  const existente = await env.DB.prepare(`SELECT bolao_id FROM bolao_estrategias WHERE bolao_id=?`)
    .bind(bolaoId).first();
  const dezenasBase = plano.estrategia.dezenas_base ? JSON.stringify(plano.estrategia.dezenas_base) : null;
  statements.push(existente
    ? env.DB.prepare(`
        UPDATE bolao_estrategias SET tipo=?, dezenas_base=?, descricao=?, atualizado_em=?,
            comprovante_numero=NULL, comprovante_data=NULL, comprovante_horario=NULL
        WHERE bolao_id=?
      `).bind(plano.estrategia.tipo, dezenasBase, plano.estrategia.descricao, agora, bolaoId)
    : env.DB.prepare(`
        INSERT INTO bolao_estrategias (bolao_id, tipo, dezenas_base, descricao, criado_em)
        VALUES (?,?,?,?,?)
      `).bind(bolaoId, plano.estrategia.tipo, dezenasBase, plano.estrategia.descricao, agora));

  try {
    await env.DB.batch(statements);
  } catch (err) { throw classifyD1Error(err); }

  return json({ ok: true, total: plano.jogos.length });
}

// ============================================================
// COMPROVANTE DE UMA APOSTA JÁ GRAVADA
// ============================================================
// PATCH /api/boloes/:id/apostas/:ordem/comprovante — corrige SÓ os três campos
// de comprovante de uma aposta registrada. Não toca nos jogos, nas apostas
// vizinhas, na estratégia nem no `conjunto_id`.
//
// Existe porque, sem ela, corrigir um número digitado errado só era possível
// reaplicando os conjuntos — e se o conjunto tivesse sido editado em 🎲
// Conjuntos depois de aplicado, a correção trocava junto os jogos de um bolão
// que pode já ter participantes.
//
// A aposta é identificada pela `ordem` dentro do bolão, não por id: é a chave
// que o UNIQUE (bolao_id, ordem) já garante, é o que a tela do admin tem em mãos
// (ela reconstrói a lista a partir de `GET /boloes/:id`), e o escopo pelo bolão
// fica estrutural — não há como passar o id de um bolão e a aposta de outro,
// porque o WHERE casa os dois. Id de aposta exigiria expor mais um identificador
// e um check de posse escrito à mão, que dá para esquecer.
//
// Sem `atualizado_em`: a tabela não tem a coluna (0013), e um UPDATE de três
// campos não justifica migração.
export async function editarComprovanteAposta(env, request, bolaoId, ordem) {
  await getBolaoOrThrow(env, bolaoId);

  const posicao = Number(ordem);
  if (!Number.isInteger(posicao) || posicao < 1) {
    throw new ApiError(400, 'Ordem da aposta inválida.');
  }

  const aposta = await env.DB.prepare(
    `SELECT id FROM bolao_apostas WHERE bolao_id=? AND ordem=?`
  ).bind(bolaoId, posicao).first();
  if (!aposta) throw new ApiError(404, 'Aposta não encontrada neste bolão.');

  // A MESMA leitura de aplicarConjuntos e putEstrategia: apara, trata só
  // espaços como ausência e recusa formato errado ANTES de qualquer gravação.
  // Reusar é o que garante `null` em vez de '' — a consulta pública filtra por
  // `IS NOT NULL`, então uma string vazia gravada aqui criaria aposta que entra
  // no JSON público sem nada a exibir. Comprovante segue OPCIONAL: limpar os
  // três campos é uma edição legítima.
  const { comprovanteNumero, comprovanteData, comprovanteHorario } = lerComprovante(await readJson(request));

  try {
    await env.DB.prepare(`
      UPDATE bolao_apostas
      SET comprovante_numero=?, comprovante_data=?, comprovante_horario=?
      WHERE id=?
    `).bind(comprovanteNumero, comprovanteData, comprovanteHorario, aposta.id).run();
  } catch (err) { throw classifyD1Error(err); }

  return json({
    ok: true,
    aposta: {
      ordem: posicao,
      comprovante_numero: comprovanteNumero,
      comprovante_data: comprovanteData,
      comprovante_horario: comprovanteHorario,
    },
  });
}
