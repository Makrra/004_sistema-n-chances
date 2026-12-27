import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

describe('migração 0014 — comprovante na aplicação', () => {
  it('0014 remove o comprovante do conjunto e liga a aposta ao conjunto', async () => {
    const cols = await env.DB.prepare(`SELECT name FROM pragma_table_info('conjuntos_jogos')`).all();
    const nomes = cols.results.map(r => r.name);
    expect(nomes).toContain('nome');               // ancora: a consulta olha a tabela certa
    expect(nomes).not.toContain('comprovante_numero');
    expect(nomes).not.toContain('comprovante_data');
    expect(nomes).not.toContain('comprovante_horario');

    const apostaCols = await env.DB.prepare(`SELECT name FROM pragma_table_info('bolao_apostas')`).all();
    const nomesAposta = apostaCols.results.map(r => r.name);
    expect(nomesAposta).toContain('bolao_id');     // ancora: a consulta olha a tabela certa
    expect(nomesAposta).toContain('conjunto_id');
  });

  it('0014 preserva a aposta quando o conjunto e apagado', async () => {
    const agora = '2026-12-24T12:00:00.000Z';
    await env.DB.prepare(`INSERT INTO boloes (id, nome, loteria, data_sorteio, status, criado_em) VALUES ('b1','B','quina','2026-12-30','ABERTO',?)`).bind(agora).run();
    await env.DB.prepare(`INSERT INTO conjuntos_jogos (id, nome, loteria, estrategia_tipo, criado_em) VALUES ('c1','C','quina','SIMPLES',?)`).bind(agora).run();
    await env.DB.prepare(`
      INSERT INTO bolao_apostas (id, bolao_id, ordem, conjunto_id, comprovante_numero, criado_em)
      VALUES ('a1','b1',1,'c1','123',?)
    `).bind(agora).run();

    await env.DB.prepare(`DELETE FROM conjuntos_jogos WHERE id='c1'`).run();

    const sobrou = await env.DB.prepare(`SELECT conjunto_id, comprovante_numero FROM bolao_apostas WHERE id='a1'`).first();
    expect(sobrou).toBeTruthy();                      // a prova da aposta nao some
    expect(sobrou.conjunto_id).toBeNull();            // so o vinculo some
    expect(sobrou.comprovante_numero).toBe('123');
  });
});
