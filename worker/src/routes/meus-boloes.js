// Link pessoal "Meus bolões" (docs/superpowers/specs/
// 2026-12-29-link-pessoal-meus-boloes-design.md).
//
// EXCEÇÃO CONSCIENTE à regra de ouro de public.js ("nunca devolver dados de
// participação"): esta rota é pública (sem Cloudflare Access), mas quem a chama
// apresenta o token secreto de UM usuário e recebe os dados DELE — saldo,
// últimas movimentações e os bolões em que participa. Por isso:
//  - o token é uma credencial (192 bits) e qualquer falha de casamento dá a
//    MESMA resposta 404, sem distinguir "nunca existiu" de "foi trocado";
//  - nada que identifique a pessoa sai daqui: nem telefone, e-mail, nome
//    completo, chave Pix, o próprio token ou ids internos;
//  - a resposta nunca vai para cache nem para buscador.
import { FORMATO_TOKEN } from '../lib/token.js';
import { LOTERIAS } from '../lib/loterias.js';

const CABECALHOS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};

const FUSO = 'America/Sao_Paulo';
const MOVIMENTACOES_MAX = 5;

// Quanto tempo depois do sorteio o bolão continua na lista (mesma janela da
// home pública, que usa date(data_sorteio, '+3 days')).
const DIAS_APOS_SORTEIO = 3;

// Tipos do extrato que tiram dinheiro do saldo; os demais (credito, premio)
// somam. O banco guarda sempre valor positivo.
const TIPOS_QUE_DEBITAM = new Set(['debito', 'saque']);

const naoEncontrado = () =>
  Response.json({ error: 'Link inválido.' }, { status: 404, headers: CABECALHOS });

// Data de calendário em Brasília, no formato AAAA-MM-DD. NÃO usar date('now')
// do SQLite: é UTC e, à noite no Brasil, já é "amanhã" (mesmo erro de fuso
// registrado em docs/fix-data-sorteio-fuso.md).
function dataEmBrasilia(instante) {
  return instante.toLocaleDateString('en-CA', { timeZone: FUSO });
}

function primeiroNome(usuario) {
  const base = (usuario.apelido || usuario.nome_completo || '').trim();
  return base.split(/\s+/)[0] || '';
}

// `agora` é parâmetro só para o teste fixar "hoje"; em produção é o relógio.
export async function meusBoloes(env, token, agora = new Date()) {
  if (typeof token !== 'string' || !FORMATO_TOKEN.test(token)) return naoEncontrado();

  const usuario = await env.DB.prepare(
    `SELECT telefone, nome_completo, apelido, saldo_centavos FROM usuarios WHERE token_acesso=?`
  ).bind(token).first();
  if (!usuario) return naoEncontrado();

  const hoje = dataEmBrasilia(agora);

  const [boloesRes, extratoRes, saqueRow] = await Promise.all([
    env.DB.prepare(`
      SELECT b.codigo, b.loteria, b.tipo_sorteio, b.nome, b.concurso, b.data_sorteio,
             b.status, p.cotas_meias, p.status_pagamento
      FROM participacoes p
      JOIN boloes b ON b.id = p.bolao_id
      WHERE p.telefone = ?
        AND p.status_pagamento != 'cancelado'
        AND b.status IN ('ABERTO','FECHADO','SORTEADO')
        AND date(b.data_sorteio, '+${DIAS_APOS_SORTEIO} days') >= ?
      ORDER BY b.data_sorteio ASC, b.concurso ASC
    `).bind(usuario.telefone, hoje).all(),
    env.DB.prepare(`
      SELECT tipo, descricao, valor_centavos, criado_em
      FROM extrato WHERE telefone = ?
      ORDER BY criado_em DESC LIMIT ${MOVIMENTACOES_MAX}
    `).bind(usuario.telefone).all(),
    env.DB.prepare(`
      SELECT 1 AS existe FROM saques
      WHERE telefone = ? AND status IN ('pendente','aprovado') LIMIT 1
    `).bind(usuario.telefone).first(),
  ]);

  const boloes = boloesRes.results.map(b => ({
    codigo: b.codigo,
    loteria: b.loteria,
    // Só o sorteio "especial" tem nome próprio; os demais usam o da loteria.
    titulo: b.tipo_sorteio === 'especial' && b.nome
      ? b.nome
      : (LOTERIAS[b.loteria] || LOTERIAS.outro).nome,
    concurso: b.concurso,
    data_sorteio: b.data_sorteio,
    sorteado: b.status === 'SORTEADO' || b.data_sorteio < hoje,
    cotas_meias: b.cotas_meias,
    status_pagamento: b.status_pagamento,
  }));

  const movimentacoes = extratoRes.results.map(m => ({
    data: dataEmBrasilia(new Date(m.criado_em)),
    tipo: m.tipo,
    descricao: m.descricao,
    valor_centavos: TIPOS_QUE_DEBITAM.has(m.tipo) ? -m.valor_centavos : m.valor_centavos,
  }));

  return Response.json({
    usuario: { primeiro_nome: primeiroNome(usuario) },
    saldo_centavos: usuario.saldo_centavos,
    movimentacoes,
    saque_pendente: !!saqueRow,
    boloes,
  }, { headers: CABECALHOS });
}
