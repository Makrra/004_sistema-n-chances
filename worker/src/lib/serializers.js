import { fromCentavos } from './money.js';
import { fromCotasMeias } from './cotas.js';

export function serializeBolao(row) {
  return {
    id: row.id,
    codigo: row.codigo,
    nome: row.nome,
    loteria: row.loteria,
    tipo_sorteio: row.tipo_sorteio,
    concurso: row.concurso,
    data_sorteio: row.data_sorteio,
    valor_cota_inteira: fromCentavos(row.valor_cota_inteira_centavos),
    valor_cota_meia: fromCentavos(row.valor_cota_meia_centavos),
    quantidade_cotas: row.quantidade_cotas,
    cotas_disponiveis: row.cotas_disponiveis,
    custo: fromCentavos(row.custo_centavos),
    premio_concurso: row.premio_concurso_centavos != null ? fromCentavos(row.premio_concurso_centavos) : null,
    premio_ganho: fromCentavos(row.premio_ganho_centavos),
    divisao_lucro: row.divisao_lucro,
    observacao: row.observacao,
    premio_estimado: row.premio_estimado,
    premio_estimado_valor: row.premio_estimado_valor_centavos != null ? fromCentavos(row.premio_estimado_valor_centavos) : null,
    jogos_descricao: row.jogos_descricao,
    status: row.status,
    criado_em: row.criado_em,
    promocao_percentual: row.promocao_percentual,
    atualizado_em: row.atualizado_em,
  };
}

// Espelha o select resumido usado por loadDashboard/loadBoloes.
export function serializeParticipacaoResumo(row) {
  return {
    bolao_id: row.bolao_id,
    telefone: row.telefone,
    cotas: fromCotasMeias(row.cotas_meias),
    valor_total: fromCentavos(row.valor_total_centavos),
    status_pagamento: row.status_pagamento,
  };
}

export function serializeParticipacao(row) {
  const out = {
    id: row.id,
    bolao_id: row.bolao_id,
    telefone: row.telefone,
    cotas: fromCotasMeias(row.cotas_meias),
    valor_total: fromCentavos(row.valor_total_centavos),
    status_pagamento: row.status_pagamento,
    pago_em: row.pago_em,
    criado_em: row.criado_em,
    forma_pagamento: row.forma_pagamento,
    posicao: row.posicao,
    valor_saldo_usado: fromCentavos(row.valor_saldo_usado_centavos),
    comprovante_enviado_em: row.comprovante_enviado_em,
  };
  if (row.saldo_centavos != null) out.saldo = fromCentavos(row.saldo_centavos);
  if (row.bolao_nome !== undefined) out.boloes = { nome: row.bolao_nome, concurso: row.bolao_concurso };
  return out;
}

// Usado por GET /api/participacoes/pendentes — participação + dados do
// cliente e do bolão já resolvidos (evita round-trip extra no client).
export function serializePendente(row) {
  return {
    id: row.id,
    bolao_id: row.bolao_id,
    telefone: row.telefone,
    nome: row.apelido || row.nome_completo,
    bolao_nome: row.bolao_nome,
    loteria: row.loteria,
    concurso: row.concurso,
    cotas: fromCotasMeias(row.cotas_meias),
    valor_total: fromCentavos(row.valor_total_centavos),
    forma_pagamento: row.forma_pagamento,
    criado_em: row.criado_em,
  };
}

export function serializeUsuario(row) {
  return {
    telefone: row.telefone,
    nome_completo: row.nome_completo,
    apelido: row.apelido,
    email: row.email,
    data_nascimento: row.data_nascimento,
    saldo: fromCentavos(row.saldo_centavos),
    criado_em: row.criado_em,
    // Credencial do link pessoal: só o painel do organizador (atrás do Access)
    // usa este serializador. NUNCA copiar este campo para um serializador público.
    token_acesso: row.token_acesso ?? null,
  };
}

export function serializeExtrato(row) {
  return {
    id: row.id,
    telefone: row.telefone,
    tipo: row.tipo,
    valor: fromCentavos(row.valor_centavos),
    descricao: row.descricao,
    bolao_id: row.bolao_id,
    criado_em: row.criado_em,
  };
}

export function serializeSaque(row) {
  return {
    id: row.id,
    telefone: row.telefone,
    valor: fromCentavos(row.valor_centavos),
    status: row.status,
    chave_pix: row.chave_pix,
    observacao: row.observacao,
    criado_em: row.criado_em,
    processado_em: row.processado_em,
  };
}

// ============================================================
// Jogos / Estratégia / Resultado do sorteio
// (ver docs/funcionalidade-jogos-resultado-sorteio.md)
// ============================================================

export function serializeEstrategia(row) {
  if (!row) return null;
  return {
    bolao_id: row.bolao_id,
    tipo: row.tipo,
    dezenas_base: row.dezenas_base ? JSON.parse(row.dezenas_base) : null,
    descricao: row.descricao,
    comprovante_numero: row.comprovante_numero,
    comprovante_horario: row.comprovante_horario,
    comprovante_data: row.comprovante_data,
    criado_em: row.criado_em,
    atualizado_em: row.atualizado_em,
  };
}

// Uma aposta registrada do bolão, para a página pública. Devolve SÓ os três
// campos de comprovante: a tabela guarda o conjunto de origem, mas nome e id de
// conjunto nunca chegam ao público. Há teste-sentinela sobre isto.
export function serializeAposta(row) {
  return {
    comprovante_numero: row.comprovante_numero,
    comprovante_data: row.comprovante_data,
    comprovante_horario: row.comprovante_horario,
  };
}

// A mesma aposta para o admin (atrás do Cloudflare Access), com o conjunto de
// origem e a `ordem` — a chave pela qual a tela corrige o comprovante
// (PATCH /boloes/:id/apostas/:ordem/comprovante). NUNCA usar em rota pública.
export function serializeApostaAdmin(row) {
  return { ...serializeAposta(row), ordem: row.ordem, conjunto_id: row.conjunto_id ?? null };
}

export function serializeJogo(row, dezenasSorteadas = null) {
  const dezenas = JSON.parse(row.dezenas);
  const out = { id: row.id, bolao_id: row.bolao_id, ordem: row.ordem, dezenas };
  if (dezenasSorteadas) {
    const sorteadasSet = new Set(dezenasSorteadas);
    out.acertos = dezenas.filter(d => sorteadasSet.has(d)).length;
  }
  return out;
}

export function serializeResultado(row) {
  if (!row) return null;
  return {
    bolao_id: row.bolao_id,
    dezenas_sorteadas: JSON.parse(row.dezenas_sorteadas),
    data_apuracao: row.data_apuracao,
    premiacoes: row.premiacoes ? JSON.parse(row.premiacoes) : [],
    fonte: row.fonte,
    criado_em: row.criado_em,
    atualizado_em: row.atualizado_em,
  };
}

// Serializer público do bolão: só os campos que a página pública (/c/) pode
// mostrar — nunca telefone, nome de participante ou valores de participação
// (ver seção 9.2/10 do documento). Usado tanto na home pública (lista) quanto
// no detalhe. `nome` aqui é o nome do BOLÃO (só existe pra sorteios
// especiais, ex. "Lotofácil da Independência") — não tem relação com dado
// pessoal de cliente.
export function serializePublicoResumo(row) {
  return {
    codigo: row.codigo,
    loteria: row.loteria,
    tipo_sorteio: row.tipo_sorteio,
    nome: row.tipo_sorteio === 'especial' ? row.nome : null,
    concurso: row.concurso,
    data_sorteio: row.data_sorteio,
    status: row.status,
    quantidade_cotas: row.quantidade_cotas,
    premio_estimado: row.premio_estimado,
    valor_cota_inteira: fromCentavos(row.valor_cota_inteira_centavos),
    valor_cota_meia: fromCentavos(row.valor_cota_meia_centavos),
  };
}

// Conjuntos de jogos reutilizáveis (ver
// docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md).
// A estratégia vem aninhada, não espalhada em colunas estrategia_*: o
// consumidor é o admin, e lá ela é um bloco só de formulário.
export function serializeConjuntoItem(row) {
  return {
    id: row.id,
    conjunto_id: row.conjunto_id,
    ordem: row.ordem,
    dezenas: JSON.parse(row.dezenas),
  };
}

export function serializeConjunto(row, itens = null) {
  if (!row) return null;
  const out = {
    id: row.id,
    nome: row.nome,
    loteria: row.loteria,
    estrategia: {
      tipo: row.estrategia_tipo,
      dezenas_base: row.estrategia_dezenas_base ? JSON.parse(row.estrategia_dezenas_base) : null,
      descricao: row.estrategia_descricao,
      // Campos do desdobramento (migração 0015). Vêm sempre, nulos nos outros
      // tipos, para a tela não precisar de dois formatos de resposta.
      // PRIVACIDADE: serializeConjunto só é usado pelas rotas /api/conjuntos
      // (admin, atrás do Cloudflare Access). A página pública serializa
      // apostas por outro caminho e não pode ganhar nada daqui — ver os
      // testes-sentinela em test/publico-apostas.test.js.
      universo: row.estrategia_universo ?? null,
      dezenas_por_jogo: row.estrategia_dezenas_por_jogo ?? null,
      jogos_totais: row.estrategia_jogos_totais ?? null,
      garante_acertos: row.estrategia_garante_acertos ?? null,
      acertos_necessarios: row.estrategia_acertos_necessarios ?? null,
    },
    observacao: row.observacao,
    arquivado_em: row.arquivado_em,
    criado_em: row.criado_em,
    atualizado_em: row.atualizado_em,
  };
  if (itens) {
    out.jogos = itens.map(i => serializeConjuntoItem(i));
    out.total_jogos = out.jogos.length;
  } else {
    out.total_jogos = row.total_jogos != null ? Number(row.total_jogos) : null;
  }
  return out;
}
