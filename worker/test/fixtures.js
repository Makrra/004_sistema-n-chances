import { env } from 'cloudflare:test';

// Helpers para montar cenários no D1 de teste. Cada teste roda com
// armazenamento isolado, então não é preciso limpar entre um e outro.

export const nowIso = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();

export async function criarUsuario({ telefone, nome = 'Fulano', saldoCentavos = 0 }) {
  await env.DB.prepare(
    `INSERT INTO usuarios (telefone, nome_completo, saldo_centavos, criado_em) VALUES (?,?,?,?)`
  ).bind(telefone, nome, saldoCentavos, nowIso()).run();
  return telefone;
}

export async function criarBolao({
  id = newId(), nome = null, loteria = 'quina', concurso = 7075,
  quantidadeCotas = 10, valorInteiraCentavos = 2000, valorMeiaCentavos = 1200,
  status = 'ABERTO',
} = {}) {
  await env.DB.prepare(`
    INSERT INTO boloes (id, nome, loteria, concurso, data_sorteio, quantidade_cotas,
                        valor_cota_inteira_centavos, valor_cota_meia_centavos, status, criado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `).bind(id, nome, loteria, concurso, '2026-12-20', quantidadeCotas,
    valorInteiraCentavos, valorMeiaCentavos, status, nowIso()).run();
  return id;
}

export async function criarParticipacao({
  bolaoId, telefone, cotasMeias = 2, valorTotalCentavos = 2000,
  statusPagamento = 'pendente', formaPagamento = 'pix', valorSaldoUsadoCentavos = 0,
}) {
  const id = newId();
  await env.DB.prepare(`
    INSERT INTO participacoes (id, bolao_id, telefone, cotas_meias, valor_total_centavos,
                               status_pagamento, forma_pagamento, valor_saldo_usado_centavos, criado_em)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).bind(id, bolaoId, telefone, cotasMeias, valorTotalCentavos,
    statusPagamento, formaPagamento, valorSaldoUsadoCentavos, nowIso()).run();
  return id;
}

export async function lancarExtrato({ telefone, tipo, valorCentavos, bolaoId = null, descricao = null }) {
  const id = newId();
  await env.DB.prepare(`
    INSERT INTO extrato (id, telefone, tipo, valor_centavos, descricao, bolao_id, criado_em)
    VALUES (?,?,?,?,?,?,?)
  `).bind(id, telefone, tipo, valorCentavos, descricao, bolaoId, nowIso()).run();
  return id;
}

export async function extratoDe(telefone) {
  const { results } = await env.DB.prepare(
    `SELECT tipo, valor_centavos, descricao, bolao_id FROM extrato WHERE telefone=? ORDER BY tipo, valor_centavos`
  ).bind(telefone).all();
  return results;
}

export async function extratoDoBolao(bolaoId, tipo) {
  const { results } = await env.DB.prepare(
    `SELECT telefone, valor_centavos, descricao FROM extrato WHERE bolao_id=? AND tipo=? ORDER BY valor_centavos DESC`
  ).bind(bolaoId, tipo).all();
  return results;
}

export async function saldoDe(telefone) {
  const row = await env.DB.prepare(`SELECT saldo_centavos FROM usuarios WHERE telefone=?`)
    .bind(telefone).first();
  return row?.saldo_centavos ?? null;
}
