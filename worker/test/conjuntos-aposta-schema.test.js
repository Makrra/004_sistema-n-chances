import { applyD1Migrations, env, reset } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { criarBolao, newId, nowIso } from './fixtures.js';

describe('migrações 0011-0013 — conjunto como aposta', () => {
  it('guarda o comprovante no conjunto', async () => {
    const id = newId();
    await env.DB.prepare(`
      INSERT INTO conjuntos_jogos (id, nome, loteria, estrategia_tipo, criado_em,
                                   comprovante_numero, comprovante_data, comprovante_horario)
      VALUES (?,?,?,?,?,?,?,?)
    `).bind(id, 'Com comprovante', 'quina', 'SIMPLES', nowIso(),
      '1234567890', '2026-12-14', '19:32').run();

    const row = await env.DB.prepare(`SELECT * FROM conjuntos_jogos WHERE id=?`).bind(id).first();
    expect(row.comprovante_numero).toBe('1234567890');
    expect(row.comprovante_data).toBe('2026-12-14');
    expect(row.comprovante_horario).toBe('19:32');
  });

  it('aceita TERCEIROS nas duas tabelas', async () => {
    const id = newId();
    await env.DB.prepare(`
      INSERT INTO conjuntos_jogos (id, nome, loteria, estrategia_tipo, criado_em)
      VALUES (?,?,?,?,?)
    `).bind(id, 'De terceiros', 'quina', 'TERCEIROS', nowIso()).run();
    const row = await env.DB.prepare(`SELECT estrategia_tipo FROM conjuntos_jogos WHERE id=?`).bind(id).first();
    expect(row.estrategia_tipo).toBe('TERCEIROS');

    // bolao_estrategias exige um bolão: criarBolao (de fixtures.js) já grava um.
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await env.DB.prepare(`
      INSERT INTO bolao_estrategias (bolao_id, tipo, criado_em) VALUES (?,?,?)
    `).bind(bolaoId, 'TERCEIROS', nowIso()).run();
    const est = await env.DB.prepare(`SELECT tipo FROM bolao_estrategias WHERE bolao_id=?`).bind(bolaoId).first();
    expect(est.tipo).toBe('TERCEIROS');
  });

  it('bolao_apostas aceita várias linhas por bolão e recusa ordem repetida', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const inserir = (ordem, numero) => env.DB.prepare(`
      INSERT INTO bolao_apostas (id, bolao_id, ordem, comprovante_numero, criado_em)
      VALUES (?,?,?,?,?)
    `).bind(newId(), bolaoId, ordem, numero, nowIso()).run();

    await inserir(1, '111');
    await inserir(2, '222');
    const { results } = await env.DB.prepare(
      `SELECT comprovante_numero FROM bolao_apostas WHERE bolao_id=? ORDER BY ordem`
    ).bind(bolaoId).all();
    expect(results.map(r => r.comprovante_numero)).toEqual(['111', '222']);

    await expect(inserir(2, '333')).rejects.toThrow();
  });

  // ESTE É O TESTE DO RISCO ALTO DA ENTREGA. A 0012 recria conjuntos_jogos, e
  // conjunto_jogos_itens referencia essa tabela com ON DELETE CASCADE: se o
  // DROP TABLE rodar com as foreign keys ligadas, os itens de TODOS os
  // conjuntos somem. Como o beforeEach já aplicou tudo, aqui o banco é
  // resetado e as migrações são reaplicadas em duas etapas, com um conjunto
  // gravado no meio.
  it('a recriação das tabelas não perde conjuntos nem seus jogos', async () => {
    const todas = env.TEST_MIGRATIONS;
    const corte = todas.findIndex(m => m.name.startsWith('0012'));
    expect(corte).toBeGreaterThan(0); // o nome mudou? conserte o corte, não o teste

    await reset();
    await applyD1Migrations(env.DB, todas.slice(0, corte));

    const id = newId();
    const agora = nowIso();
    await env.DB.prepare(`
      INSERT INTO conjuntos_jogos (id, nome, loteria, estrategia_tipo, estrategia_descricao,
                                   criado_em, comprovante_numero)
      VALUES (?,?,?,?,?,?,?)
    `).bind(id, 'Antes da migração', 'quina', 'FECHAMENTO', 'Fechamento 20 em 6', agora, '999').run();
    await env.DB.prepare(`
      INSERT INTO conjunto_jogos_itens (id, conjunto_id, ordem, dezenas, criado_em)
      VALUES (?,?,?,?,?)
    `).bind(newId(), id, 1, JSON.stringify([1, 2, 3, 4, 5]), agora).run();

    await applyD1Migrations(env.DB, todas.slice(corte));

    const row = await env.DB.prepare(`SELECT * FROM conjuntos_jogos WHERE id=?`).bind(id).first();
    expect(row).toBeTruthy();
    expect(row.nome).toBe('Antes da migração');
    expect(row.estrategia_tipo).toBe('FECHAMENTO');
    expect(row.estrategia_descricao).toBe('Fechamento 20 em 6');
    expect(row.comprovante_numero).toBe('999');

    const itens = await env.DB.prepare(
      `SELECT * FROM conjunto_jogos_itens WHERE conjunto_id=?`
    ).bind(id).all();
    expect(itens.results).toHaveLength(1);
    expect(JSON.parse(itens.results[0].dezenas)).toEqual([1, 2, 3, 4, 5]);
  });
});
