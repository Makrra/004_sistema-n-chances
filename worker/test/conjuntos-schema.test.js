import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { newId, nowIso } from './fixtures.js';

// O schema de teste é o mesmo de staging/produção (as migrações são
// aplicadas no beforeEach de apply-migrations.js), então estes testes
// valem como verificação da própria migração 0010.
describe('migração 0010 — conjuntos de jogos', () => {
  async function criarConjunto({ nome = 'Fechamento 20 em 6', loteria = 'quina', tipo = 'FECHAMENTO' } = {}) {
    const id = newId();
    await env.DB.prepare(`
      INSERT INTO conjuntos_jogos (id, nome, loteria, estrategia_tipo, criado_em)
      VALUES (?,?,?,?,?)
    `).bind(id, nome, loteria, tipo, nowIso()).run();
    return id;
  }

  it('aceita um conjunto com os campos mínimos', async () => {
    const id = await criarConjunto();
    const row = await env.DB.prepare(`SELECT * FROM conjuntos_jogos WHERE id=?`).bind(id).first();
    expect(row.nome).toBe('Fechamento 20 em 6');
    expect(row.estrategia_tipo).toBe('FECHAMENTO');
    expect(row.arquivado_em).toBeNull();
  });

  it('recusa tipo de estratégia fora dos quatro válidos', async () => {
    await expect(criarConjunto({ tipo: 'INVENTADO' })).rejects.toThrow();
  });

  it('recusa nome repetido na mesma loteria', async () => {
    await criarConjunto({ nome: 'Dezenas da sorte', loteria: 'quina' });
    await expect(criarConjunto({ nome: 'Dezenas da sorte', loteria: 'quina' })).rejects.toThrow();
  });

  it('aceita o mesmo nome em loterias diferentes', async () => {
    await criarConjunto({ nome: 'Dezenas da sorte', loteria: 'quina' });
    const id = await criarConjunto({ nome: 'Dezenas da sorte', loteria: 'mega-sena' });
    expect(id).toBeTruthy();
  });

  it('apaga os itens junto com o conjunto (ON DELETE CASCADE)', async () => {
    const conjuntoId = await criarConjunto();
    await env.DB.prepare(`
      INSERT INTO conjunto_jogos_itens (id, conjunto_id, ordem, dezenas, criado_em)
      VALUES (?,?,?,?,?)
    `).bind(newId(), conjuntoId, 1, JSON.stringify([3, 7, 15, 22, 41]), nowIso()).run();

    await env.DB.prepare(`DELETE FROM conjuntos_jogos WHERE id=?`).bind(conjuntoId).run();

    const { results } = await env.DB.prepare(
      `SELECT id FROM conjunto_jogos_itens WHERE conjunto_id=?`
    ).bind(conjuntoId).all();
    expect(results).toHaveLength(0);
  });

  it('recusa duas vezes a mesma ordem no mesmo conjunto', async () => {
    const conjuntoId = await criarConjunto();
    const inserir = (ordem) => env.DB.prepare(`
      INSERT INTO conjunto_jogos_itens (id, conjunto_id, ordem, dezenas, criado_em)
      VALUES (?,?,?,?,?)
    `).bind(newId(), conjuntoId, ordem, JSON.stringify([1, 2, 3, 4, 5]), nowIso()).run();

    await inserir(1);
    await expect(inserir(1)).rejects.toThrow();
  });
});
