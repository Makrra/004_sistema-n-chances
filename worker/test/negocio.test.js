import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import {
  nomeExibicaoBolao,
  gerarCodigoBolao,
  recomputeSaldoStmt,
  planReconciliacaoDebito,
  planDistribuicaoPremio,
  resolverSaldo,
} from '../src/lib/negocio.js';
import {
  criarUsuario, criarBolao, criarParticipacao, lancarExtrato,
  extratoDe, extratoDoBolao, saldoDe, newId, nowIso,
} from './fixtures.js';

// Estes testes rodam contra um D1 real (SQLite local), com as mesmas
// migrações de produção. As funções "plan*" não escrevem: devolvem
// statements para entrar num batch. Por isso cada teste monta o cenário,
// chama a função e roda o batch para então conferir o efeito no banco.

describe('nomeExibicaoBolao', () => {
  it('usa o nome customizado quando o bolão tem um', () => {
    expect(nomeExibicaoBolao({ nome: 'Bolão da firma', loteria: 'quina', concurso: 7075 }))
      .toBe('Bolão da firma');
  });

  it('cai no nome composto por loteria e concurso quando não há nome', () => {
    expect(nomeExibicaoBolao({ loteria: 'mega-sena', concurso: 2800 })).toBe('Mega-Sena #2800');
    expect(nomeExibicaoBolao({ loteria: 'lotofacil', concurso: 3300 })).toBe('Lotofácil #3300');
  });

  it('omite o concurso quando ele não existe', () => {
    expect(nomeExibicaoBolao({ loteria: 'quina' })).toBe('Quina');
  });

  it('não quebra com bolão nulo ou loteria desconhecida', () => {
    expect(nomeExibicaoBolao(null)).toBe('Bolão');
    expect(nomeExibicaoBolao({ loteria: 'raspadinha', concurso: 1 })).toBe('raspadinha #1');
  });
});

describe('gerarCodigoBolao', () => {
  it('numera a partir de 0001 quando é o primeiro do concurso', async () => {
    expect(await gerarCodigoBolao(env.DB, 'quina', 7075)).toBe('QN-70750001');
  });

  it('reinicia a sequência por combinação de loteria e concurso', async () => {
    await criarBolao({ loteria: 'quina', concurso: 7075 });
    expect(await gerarCodigoBolao(env.DB, 'quina', 7075)).toBe('QN-70750002');

    // Mesmo concurso, outra loteria: volta para 0001.
    expect(await gerarCodigoBolao(env.DB, 'mega-sena', 7075)).toBe('MS-70750001');
    // Mesma loteria, outro concurso: também volta para 0001.
    expect(await gerarCodigoBolao(env.DB, 'quina', 7076)).toBe('QN-70760001');
  });

  it('usa a sigla OT para loteria fora da lista', async () => {
    expect(await gerarCodigoBolao(env.DB, 'raspadinha', 42)).toBe('OT-420001');
  });
});

describe('recomputeSaldoStmt', () => {
  it('soma créditos e prêmios e subtrai débitos e saques', async () => {
    const telefone = await criarUsuario({ telefone: '5584900000001', saldoCentavos: 999 });
    await lancarExtrato({ telefone, tipo: 'credito', valorCentavos: 10000 });
    await lancarExtrato({ telefone, tipo: 'premio', valorCentavos: 2000 });
    await lancarExtrato({ telefone, tipo: 'debito', valorCentavos: 3000 });
    await lancarExtrato({ telefone, tipo: 'saque', valorCentavos: 1000 });

    await env.DB.batch([recomputeSaldoStmt(env.DB, telefone)]);

    // 10000 + 2000 - 3000 - 1000 = 8000, substituindo o valor anterior.
    expect(await saldoDe(telefone)).toBe(8000);
  });

  it('zera o saldo de quem não tem lançamento nenhum', async () => {
    const telefone = await criarUsuario({ telefone: '5584900000002', saldoCentavos: 5000 });
    await env.DB.batch([recomputeSaldoStmt(env.DB, telefone)]);
    expect(await saldoDe(telefone)).toBe(0);
  });
});

describe('planReconciliacaoDebito', () => {
  const base = async (overrides = {}) => {
    const telefone = await criarUsuario({ telefone: '5584900000010' });
    const bolaoId = await criarBolao();
    return {
      telefone, bolaoId,
      args: {
        telefone, bolaoId,
        statusPagamento: 'pago', formaPagamento: 'saldo',
        valorTotalCentavos: 2000, valorSaldoUsadoCentavos: 0,
        bolaoNome: 'Quina #7075', nowIso, newId,
        ...overrides,
      },
    };
  };

  it('cria o débito quando a participação foi paga com saldo', async () => {
    const { telefone, bolaoId, args } = await base();
    const stmts = await planReconciliacaoDebito(env.DB, args);
    await env.DB.batch(stmts);

    const lancamentos = await extratoDe(telefone);
    expect(lancamentos).toHaveLength(1);
    expect(lancamentos[0]).toMatchObject({
      tipo: 'debito', valor_centavos: 2000, bolao_id: bolaoId,
      descricao: 'Participação bolão Quina #7075',
    });
  });

  it('no pagamento misto debita apenas a parte vinda do saldo', async () => {
    const { telefone, args } = await base({
      formaPagamento: 'misto', valorTotalCentavos: 2000, valorSaldoUsadoCentavos: 800,
    });
    await env.DB.batch(await planReconciliacaoDebito(env.DB, args));

    const lancamentos = await extratoDe(telefone);
    expect(lancamentos).toHaveLength(1);
    expect(lancamentos[0].valor_centavos).toBe(800);
  });

  it('não debita nada quando o pagamento é em pix', async () => {
    const { telefone, args } = await base({ formaPagamento: 'pix' });
    const stmts = await planReconciliacaoDebito(env.DB, args);
    expect(stmts).toHaveLength(0);
    expect(await extratoDe(telefone)).toHaveLength(0);
  });

  it('não debita enquanto o pagamento está pendente', async () => {
    const { telefone, args } = await base({ statusPagamento: 'pendente' });
    const stmts = await planReconciliacaoDebito(env.DB, args);
    expect(stmts).toHaveLength(0);
    expect(await extratoDe(telefone)).toHaveLength(0);
  });

  it('atualiza o débito existente quando o valor muda', async () => {
    const { telefone, bolaoId, args } = await base();
    await env.DB.batch(await planReconciliacaoDebito(env.DB, args));

    await env.DB.batch(await planReconciliacaoDebito(env.DB, { ...args, valorTotalCentavos: 3500 }));

    const lancamentos = await extratoDe(telefone);
    // Continua sendo UM débito, agora com o valor novo — não duplica.
    expect(lancamentos).toHaveLength(1);
    expect(lancamentos[0].valor_centavos).toBe(3500);
    expect(lancamentos[0].bolao_id).toBe(bolaoId);
  });

  it('não gera statement quando nada mudou', async () => {
    const { args } = await base();
    await env.DB.batch(await planReconciliacaoDebito(env.DB, args));

    const stmts = await planReconciliacaoDebito(env.DB, args);
    expect(stmts).toHaveLength(0);
  });

  it('remove o débito quando a participação deixa de ser paga com saldo', async () => {
    const { telefone, args } = await base();
    await env.DB.batch(await planReconciliacaoDebito(env.DB, args));
    expect(await extratoDe(telefone)).toHaveLength(1);

    // Operador trocou a forma de pagamento para pix.
    await env.DB.batch(await planReconciliacaoDebito(env.DB, { ...args, formaPagamento: 'pix' }));
    expect(await extratoDe(telefone)).toHaveLength(0);
  });

  it('não cria débito de valor zero', async () => {
    const { telefone, args } = await base({ valorTotalCentavos: 0 });
    const stmts = await planReconciliacaoDebito(env.DB, args);
    expect(stmts).toHaveLength(0);
    expect(await extratoDe(telefone)).toHaveLength(0);
  });
});

describe('planDistribuicaoPremio', () => {
  // Cenário recorrente: bolão de 10 cotas (20 meias), prêmio de R$ 100,00.
  const cenario = async () => {
    const bolaoId = await criarBolao({ quantidadeCotas: 10, concurso: 7075 });
    const pagante1 = await criarUsuario({ telefone: '5584900000021' });
    const pagante2 = await criarUsuario({ telefone: '5584900000022' });
    const caloteiro = await criarUsuario({ telefone: '5584900000023' });

    await criarParticipacao({ bolaoId, telefone: pagante1, cotasMeias: 10, statusPagamento: 'pago' });
    await criarParticipacao({ bolaoId, telefone: pagante2, cotasMeias: 4, statusPagamento: 'pago' });
    await criarParticipacao({ bolaoId, telefone: caloteiro, cotasMeias: 6, statusPagamento: 'pendente' });

    return { bolaoId, pagante1, pagante2, caloteiro };
  };

  const args = (bolaoId, premioTotalCentavos) => ({
    bolaoId, premioTotalCentavos, bolaoNome: 'Quina #7075',
    bolaoConcurso: 7075, quantidadeCotas: 10, newId, nowIso,
  });

  it('rateia proporcionalmente entre quem pagou', async () => {
    const { bolaoId, pagante1, pagante2 } = await cenario();
    const { statements, telefonesAfetados } = await planDistribuicaoPremio(env.DB, args(bolaoId, 10000));
    await env.DB.batch(statements);

    // 10 meias de 20 = metade de R$ 100 = R$ 50,00
    expect(await extratoDe(pagante1)).toMatchObject([{ tipo: 'premio', valor_centavos: 5000 }]);
    // 4 meias de 20 = 20% = R$ 20,00
    expect(await extratoDe(pagante2)).toMatchObject([{ tipo: 'premio', valor_centavos: 2000 }]);
    expect(telefonesAfetados).toEqual(new Set([pagante1, pagante2]));
  });

  it('não distribui a parte de quem não pagou (parte fica sem dono)', async () => {
    const { bolaoId, caloteiro } = await cenario();
    const { statements } = await planDistribuicaoPremio(env.DB, args(bolaoId, 10000));
    await env.DB.batch(statements);

    expect(await extratoDe(caloteiro)).toHaveLength(0);

    // Decisão de negócio documentada: o divisor são TODAS as cotas do bolão,
    // não só as pagas. Logo o total distribuído é menor que o prêmio, e os
    // R$ 30,00 das 6 meias pendentes não inflam o valor de quem pagou.
    const premios = await extratoDoBolao(bolaoId, 'premio');
    const totalDistribuido = premios.reduce((s, p) => s + p.valor_centavos, 0);
    expect(totalDistribuido).toBe(7000);
  });

  it('escreve a descrição com nome e concurso do bolão', async () => {
    const { bolaoId } = await cenario();
    const { statements } = await planDistribuicaoPremio(env.DB, args(bolaoId, 10000));
    await env.DB.batch(statements);

    const premios = await extratoDoBolao(bolaoId, 'premio');
    expect(premios[0].descricao).toBe('Prêmio - Quina #7075 (Concurso #7075)');
  });

  it('substitui os prêmios anteriores em vez de somar a eles', async () => {
    const { bolaoId, pagante1 } = await cenario();
    await env.DB.batch((await planDistribuicaoPremio(env.DB, args(bolaoId, 10000))).statements);

    // Prêmio foi corrigido para R$ 200,00 e recalculado.
    await env.DB.batch((await planDistribuicaoPremio(env.DB, args(bolaoId, 20000))).statements);

    const lancamentos = await extratoDe(pagante1);
    expect(lancamentos).toHaveLength(1);
    expect(lancamentos[0].valor_centavos).toBe(10000);
  });

  it('apaga os prêmios existentes quando o prêmio passa a ser zero', async () => {
    const { bolaoId } = await cenario();
    await env.DB.batch((await planDistribuicaoPremio(env.DB, args(bolaoId, 10000))).statements);
    expect(await extratoDoBolao(bolaoId, 'premio')).toHaveLength(2);

    const { statements, telefonesAfetados } = await planDistribuicaoPremio(env.DB, args(bolaoId, 0));
    await env.DB.batch(statements);

    expect(await extratoDoBolao(bolaoId, 'premio')).toHaveLength(0);
    expect(telefonesAfetados.size).toBe(0);
  });

  it('não distribui nada quando o bolão não tem cotas', async () => {
    const { bolaoId } = await cenario();
    const { statements, telefonesAfetados } = await planDistribuicaoPremio(
      env.DB, { ...args(bolaoId, 10000), quantidadeCotas: 0 },
    );
    await env.DB.batch(statements);

    expect(await extratoDoBolao(bolaoId, 'premio')).toHaveLength(0);
    expect(telefonesAfetados.size).toBe(0);
  });

  it('arredonda a fração de centavo de cada cota', async () => {
    const { bolaoId, pagante1, pagante2 } = await cenario();
    // R$ 100,01 — 10/20 dá 5000,5 centavos e 4/20 dá 2000,2.
    await env.DB.batch((await planDistribuicaoPremio(env.DB, args(bolaoId, 10001))).statements);

    expect((await extratoDe(pagante1))[0].valor_centavos).toBe(5001); // 5000,5 arredonda para cima
    expect((await extratoDe(pagante2))[0].valor_centavos).toBe(2000); // 2000,2 arredonda para baixo
  });
});

describe('resolverSaldo', () => {
  it('recusa quem não tem saldo', async () => {
    const telefone = await criarUsuario({ telefone: '5584900000031', saldoCentavos: 0 });
    await expect(resolverSaldo(env.DB, telefone, 2000, 10))
      .rejects.toMatchObject({ status: 400, message: expect.stringContaining('Saldo insuficiente') });
  });

  it('exige que o operador informe quanto do saldo usar', async () => {
    const telefone = await criarUsuario({ telefone: '5584900000032', saldoCentavos: 5000 });
    await expect(resolverSaldo(env.DB, telefone, 2000, null))
      .rejects.toMatchObject({ status: 400, message: expect.stringContaining('Informe quanto do saldo') });
  });

  it('recusa valor acima do saldo disponível', async () => {
    const telefone = await criarUsuario({ telefone: '5584900000033', saldoCentavos: 5000 });
    await expect(resolverSaldo(env.DB, telefone, 10000, 60))
      .rejects.toMatchObject({ status: 400, message: expect.stringContaining('acima do saldo') });
  });

  it('recusa valor acima do total da cota', async () => {
    const telefone = await criarUsuario({ telefone: '5584900000034', saldoCentavos: 50000 });
    await expect(resolverSaldo(env.DB, telefone, 2000, 30))
      .rejects.toMatchObject({ status: 400, message: expect.stringContaining('acima do total da cota') });
  });

  it('paga tudo com saldo quando o valor cobre a cota inteira', async () => {
    const telefone = await criarUsuario({ telefone: '5584900000035', saldoCentavos: 5000 });
    await expect(resolverSaldo(env.DB, telefone, 2000, 20))
      .resolves.toEqual({ formaPagamento: 'saldo', valorSaldoUsadoCentavos: 2000 });
  });

  it('vira pagamento misto quando o saldo cobre só parte', async () => {
    const telefone = await criarUsuario({ telefone: '5584900000036', saldoCentavos: 5000 });
    await expect(resolverSaldo(env.DB, telefone, 2000, 8))
      .resolves.toEqual({ formaPagamento: 'misto', valorSaldoUsadoCentavos: 800 });
  });

  it('vira pix quando o operador escolhe não usar saldo nenhum', async () => {
    const telefone = await criarUsuario({ telefone: '5584900000037', saldoCentavos: 5000 });
    await expect(resolverSaldo(env.DB, telefone, 2000, 0))
      .resolves.toEqual({ formaPagamento: 'pix', valorSaldoUsadoCentavos: 0 });
  });

  it('não confia no saldo informado pelo cliente, e sim no do banco', async () => {
    const telefone = await criarUsuario({ telefone: '5584900000038', saldoCentavos: 500 });
    // O front poderia mandar qualquer coisa; o limite é o saldo real (R$ 5,00).
    await expect(resolverSaldo(env.DB, telefone, 2000, 6)).rejects.toMatchObject({ status: 400 });
    await expect(resolverSaldo(env.DB, telefone, 2000, 5))
      .resolves.toEqual({ formaPagamento: 'misto', valorSaldoUsadoCentavos: 500 });
  });
});
