import { describe, it, expect } from 'vitest';
import {
  serializeBolao, serializeParticipacao, serializeParticipacaoResumo,
  serializePendente, serializeUsuario, serializeExtrato, serializeSaque,
  serializeEstrategia, serializeJogo, serializeResultado, serializePublicoResumo,
  serializeConjunto, serializeConjuntoItem,
} from '../src/lib/serializers.js';

// Os serializers são a fronteira entre o banco (centavos, meias-cotas, JSON
// em texto) e a API (reais, cotas decimais, objetos). Erro aqui aparece
// direto na tela do cliente.

describe('serializeBolao', () => {
  const row = {
    id: 'b1', codigo: 'QN-70750001', nome: null, loteria: 'quina',
    tipo_sorteio: 'normal', concurso: 7075, data_sorteio: '2026-12-20',
    valor_cota_inteira_centavos: 2000, valor_cota_meia_centavos: 1200,
    quantidade_cotas: 10, cotas_disponiveis: null, custo_centavos: 15000,
    premio_concurso_centavos: null, premio_ganho_centavos: 0,
    divisao_lucro: null, observacao: null, premio_estimado: '12 milhões',
    premio_estimado_valor_centavos: 1200000000, jogos_descricao: null,
    status: 'ABERTO', criado_em: '2026-12-01T10:00:00.000Z',
    promocao_percentual: null, atualizado_em: null,
  };

  it('converte todos os campos de dinheiro para reais', () => {
    const out = serializeBolao(row);
    expect(out.valor_cota_inteira).toBe(20);
    expect(out.valor_cota_meia).toBe(12);
    expect(out.custo).toBe(150);
    expect(out.premio_ganho).toBe(0);
    expect(out.premio_estimado_valor).toBe(12000000);
  });

  it('distingue campo ausente (null) de zero', () => {
    const out = serializeBolao(row);
    expect(out.premio_concurso).toBeNull();
    expect(out.premio_ganho).toBe(0);
  });

  it('não inventa campos que não existem na linha', () => {
    const out = serializeBolao(row);
    expect(out.nome).toBeNull();
    expect(out.codigo).toBe('QN-70750001');
  });
});

describe('serializeParticipacao', () => {
  const row = {
    id: 'p1', bolao_id: 'b1', telefone: '5584900000001', cotas_meias: 3,
    valor_total_centavos: 3200, status_pagamento: 'pago', pago_em: '2026-12-02T10:00:00.000Z',
    criado_em: '2026-12-01T10:00:00.000Z', forma_pagamento: 'misto', posicao: 1,
    valor_saldo_usado_centavos: 800, comprovante_enviado_em: null,
  };

  it('converte meias-cotas em cotas decimais', () => {
    expect(serializeParticipacao(row).cotas).toBe(1.5);
  });

  it('converte valores em reais', () => {
    const out = serializeParticipacao(row);
    expect(out.valor_total).toBe(32);
    expect(out.valor_saldo_usado).toBe(8);
  });

  it('só inclui saldo quando a consulta trouxe esse campo', () => {
    expect(serializeParticipacao(row)).not.toHaveProperty('saldo');
    expect(serializeParticipacao({ ...row, saldo_centavos: 5000 }).saldo).toBe(50);
  });

  it('só inclui o bolão aninhado quando a consulta fez o join', () => {
    expect(serializeParticipacao(row)).not.toHaveProperty('boloes');
    const comJoin = serializeParticipacao({ ...row, bolao_nome: 'Quina', bolao_concurso: 7075 });
    expect(comJoin.boloes).toEqual({ nome: 'Quina', concurso: 7075 });
  });

  it('inclui o bolão aninhado mesmo quando o nome é nulo, se houve join', () => {
    // bolao_nome === null significa "join feito, bolão sem nome";
    // undefined significa "join não feito". A distinção é intencional.
    const out = serializeParticipacao({ ...row, bolao_nome: null, bolao_concurso: 7075 });
    expect(out.boloes).toEqual({ nome: null, concurso: 7075 });
  });
});

describe('serializeParticipacaoResumo', () => {
  it('devolve só os campos do resumo, sem dados de pagamento', () => {
    const out = serializeParticipacaoResumo({
      bolao_id: 'b1', telefone: '5584900000001', cotas_meias: 2,
      valor_total_centavos: 2000, status_pagamento: 'pago',
    });
    expect(out).toEqual({
      bolao_id: 'b1', telefone: '5584900000001', cotas: 1,
      valor_total: 20, status_pagamento: 'pago',
    });
  });
});

describe('serializePendente', () => {
  const row = {
    id: 'p1', bolao_id: 'b1', telefone: '5584900000001',
    apelido: 'Zé', nome_completo: 'José da Silva', bolao_nome: 'Quina',
    loteria: 'quina', concurso: 7075, cotas_meias: 2,
    valor_total_centavos: 2000, forma_pagamento: 'pix',
    criado_em: '2026-12-01T10:00:00.000Z',
  };

  it('prefere o apelido ao nome completo', () => {
    expect(serializePendente(row).nome).toBe('Zé');
  });

  it('cai no nome completo quando não há apelido', () => {
    expect(serializePendente({ ...row, apelido: null }).nome).toBe('José da Silva');
  });
});

describe('serializeUsuario, serializeExtrato e serializeSaque', () => {
  it('converte o saldo do usuário para reais', () => {
    const out = serializeUsuario({
      telefone: '5584900000001', nome_completo: 'José', apelido: null, email: null,
      data_nascimento: null, saldo_centavos: 12345, criado_em: '2026-12-01T10:00:00.000Z',
    });
    expect(out.saldo).toBe(123.45);
  });

  it('converte o valor do extrato para reais', () => {
    const out = serializeExtrato({
      id: 'e1', telefone: '5584900000001', tipo: 'premio', valor_centavos: 5000,
      descricao: 'Prêmio', bolao_id: 'b1', criado_em: '2026-12-01T10:00:00.000Z',
    });
    expect(out.valor).toBe(50);
    expect(out.tipo).toBe('premio');
  });

  it('converte o valor do saque para reais', () => {
    const out = serializeSaque({
      id: 's1', telefone: '5584900000001', valor_centavos: 7550, status: 'pendente',
      chave_pix: 'chave', observacao: null, criado_em: '2026-12-01T10:00:00.000Z',
      processado_em: null,
    });
    expect(out.valor).toBe(75.5);
  });
});

describe('serializeEstrategia', () => {
  it('devolve null quando não há estratégia', () => {
    expect(serializeEstrategia(null)).toBeNull();
    expect(serializeEstrategia(undefined)).toBeNull();
  });

  it('transforma as dezenas-base de texto JSON em array', () => {
    const out = serializeEstrategia({
      bolao_id: 'b1', tipo: 'fechamento', dezenas_base: '[1,2,3,4,5]',
      descricao: null, comprovante_numero: null, comprovante_horario: null,
      comprovante_data: null, criado_em: null, atualizado_em: null,
    });
    expect(out.dezenas_base).toEqual([1, 2, 3, 4, 5]);
  });

  it('aceita estratégia sem dezenas-base', () => {
    const out = serializeEstrategia({ bolao_id: 'b1', tipo: 'surpresinha', dezenas_base: null });
    expect(out.dezenas_base).toBeNull();
  });
});

describe('serializeJogo', () => {
  const row = { id: 'j1', bolao_id: 'b1', ordem: 1, dezenas: '[1,5,10,23,42]' };

  it('transforma as dezenas de texto JSON em array', () => {
    expect(serializeJogo(row).dezenas).toEqual([1, 5, 10, 23, 42]);
  });

  it('não calcula acertos quando o sorteio ainda não saiu', () => {
    expect(serializeJogo(row)).not.toHaveProperty('acertos');
    expect(serializeJogo(row, null)).not.toHaveProperty('acertos');
  });

  it('conta quantas dezenas do jogo saíram no sorteio', () => {
    expect(serializeJogo(row, [1, 10, 42, 50, 60]).acertos).toBe(3);
  });

  it('conta zero quando o jogo não acertou nada', () => {
    expect(serializeJogo(row, [2, 3, 4]).acertos).toBe(0);
  });

  it('conta todas quando o jogo acertou tudo', () => {
    expect(serializeJogo(row, [1, 5, 10, 23, 42]).acertos).toBe(5);
  });
});

describe('serializeResultado', () => {
  it('devolve null quando o resultado ainda não foi registrado', () => {
    expect(serializeResultado(null)).toBeNull();
  });

  it('transforma dezenas e premiações de texto JSON em estrutura', () => {
    const out = serializeResultado({
      bolao_id: 'b1', dezenas_sorteadas: '[7,13,21]',
      data_apuracao: '2026-12-20', premiacoes: '[{"faixa":"quina","ganhadores":0}]',
      fonte: 'caixa', criado_em: null, atualizado_em: null,
    });
    expect(out.dezenas_sorteadas).toEqual([7, 13, 21]);
    expect(out.premiacoes).toEqual([{ faixa: 'quina', ganhadores: 0 }]);
  });

  it('usa lista vazia quando não há premiações', () => {
    const out = serializeResultado({ bolao_id: 'b1', dezenas_sorteadas: '[7]', premiacoes: null });
    expect(out.premiacoes).toEqual([]);
  });
});

describe('serializePublicoResumo', () => {
  // Esta é a fronteira de privacidade: a página pública /c/ não pode expor
  // telefone, nome de participante nem valores de participação.
  const row = {
    codigo: 'QN-70750001', loteria: 'quina', tipo_sorteio: 'normal',
    nome: 'Apelido interno do bolão', concurso: 7075, data_sorteio: '2026-12-20',
    status: 'ABERTO', quantidade_cotas: 10, premio_estimado: '12 milhões',
    valor_cota_inteira_centavos: 2000, valor_cota_meia_centavos: 1200,
    // Campos que podem vir na linha por descuido de um SELECT *:
    telefone: '5584900000001', nome_completo: 'José da Silva',
    custo_centavos: 15000, premio_ganho_centavos: 500000,
  };

  it('não expõe dado pessoal nem financeiro interno', () => {
    const out = serializePublicoResumo(row);
    const chaves = Object.keys(out);
    expect(chaves).not.toContain('telefone');
    expect(chaves).not.toContain('nome_completo');
    expect(chaves).not.toContain('custo');
    expect(chaves).not.toContain('custo_centavos');
    expect(chaves).not.toContain('premio_ganho');
    // Nenhum campo em centavos deve vazar para o público.
    expect(chaves.filter((k) => k.endsWith('_centavos'))).toEqual([]);
  });

  it('omite o nome do bolão em sorteio normal', () => {
    expect(serializePublicoResumo(row).nome).toBeNull();
  });

  it('mostra o nome do bolão em sorteio especial', () => {
    const out = serializePublicoResumo({ ...row, tipo_sorteio: 'especial' });
    expect(out.nome).toBe('Apelido interno do bolão');
  });

  it('converte os valores de cota para reais', () => {
    const out = serializePublicoResumo(row);
    expect(out.valor_cota_inteira).toBe(20);
    expect(out.valor_cota_meia).toBe(12);
  });
});

describe('serializeConjunto', () => {
  const linha = {
    id: 'c1',
    nome: 'Fechamento 20 em 6',
    loteria: 'quina',
    estrategia_tipo: 'FECHAMENTO',
    estrategia_dezenas_base: JSON.stringify([1, 4, 7, 12]),
    estrategia_descricao: 'Fechamento 20 dezenas em 6',
    observacao: 'Montado com o grupo',
    arquivado_em: null,
    total_jogos: 3,
    criado_em: '2026-12-11T10:00:00.000Z',
    atualizado_em: null,
  };

  it('aninha a estratégia e desserializa as dezenas-base', () => {
    const out = serializeConjunto(linha);
    expect(out.estrategia).toEqual({
      tipo: 'FECHAMENTO',
      dezenas_base: [1, 4, 7, 12],
      descricao: 'Fechamento 20 dezenas em 6',
      // Campos do desdobramento (0015): vêm sempre, nulos nos outros tipos.
      universo: null,
      dezenas_por_jogo: null,
      jogos_totais: null,
      garante_acertos: null,
      acertos_necessarios: null,
    });
  });

  it('devolve dezenas-base nula quando a coluna está vazia', () => {
    const out = serializeConjunto({ ...linha, estrategia_dezenas_base: null });
    expect(out.estrategia.dezenas_base).toBeNull();
  });

  it('usa o total_jogos vindo da consulta', () => {
    expect(serializeConjunto(linha).total_jogos).toBe(3);
  });

  it('não inclui a lista de jogos quando os itens não são passados', () => {
    expect(serializeConjunto(linha).jogos).toBeUndefined();
  });

  it('inclui os jogos e conta a partir deles quando os itens são passados', () => {
    const itens = [
      { id: 'i1', conjunto_id: 'c1', ordem: 1, dezenas: JSON.stringify([3, 7, 15, 22, 41]) },
      { id: 'i2', conjunto_id: 'c1', ordem: 2, dezenas: JSON.stringify([1, 2, 3, 4, 5]) },
    ];
    const out = serializeConjunto({ ...linha, total_jogos: undefined }, itens);
    expect(out.jogos).toHaveLength(2);
    expect(out.jogos[0].dezenas).toEqual([3, 7, 15, 22, 41]);
    expect(out.total_jogos).toBe(2);
  });

  it('devolve null para linha inexistente', () => {
    expect(serializeConjunto(null)).toBeNull();
  });

  it('não expõe coluna crua de estratégia', () => {
    const chaves = Object.keys(serializeConjunto(linha));
    expect(chaves).not.toContain('estrategia_tipo');
    expect(chaves).not.toContain('estrategia_dezenas_base');
  });
});

describe('serializeConjuntoItem', () => {
  it('desserializa as dezenas', () => {
    const out = serializeConjuntoItem({
      id: 'i1', conjunto_id: 'c1', ordem: 1, dezenas: JSON.stringify([3, 7, 15]),
    });
    expect(out).toEqual({ id: 'i1', conjunto_id: 'c1', ordem: 1, dezenas: [3, 7, 15] });
  });
});
