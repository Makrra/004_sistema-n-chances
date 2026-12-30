import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import * as usuarios from '../src/routes/usuarios.js';
import { meusBoloes } from '../src/routes/meus-boloes.js';
import { TEMPLATES_PADRAO, CHAVES_TEMPLATE } from '../src/lib/templates.js';
import { getTemplate } from '../src/routes/ofertas.js';
import { criarBolao, criarParticipacao, criarUsuario, lancarExtrato } from './fixtures.js';

function req(body, { method = 'POST', url = 'http://t/' } = {}) {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const TEL = '5511999990001';
const OUTRO = '5511999990002';

// "Hoje" fixo, em Brasília: 2027-01-01 12:00 (UTC-3 = 15:00Z).
const HOJE = new Date('2027-01-01T15:00:00Z');

async function tokenDe(telefone) {
  return (await env.DB.prepare(`SELECT token_acesso FROM usuarios WHERE telefone=?`)
    .bind(telefone).first()).token_acesso;
}

// As fixtures inserem usuários sem token (o INSERT delas não conhece a coluna).
async function usuarioComToken(telefone, { nome = 'Maria Souza' } = {}) {
  await criarUsuario({ telefone, nome });
  const token = 'a'.repeat(47) + String(telefone).slice(-1);
  await env.DB.prepare(`UPDATE usuarios SET token_acesso=? WHERE telefone=?`).bind(token, telefone).run();
  return token;
}

async function bolaoCom(telefone, { dataSorteio, status = 'ABERTO', statusPagamento = 'pago', concurso = 7075, codigo = null, cotasMeias = 2 }) {
  const id = await criarBolao({ loteria: 'quina', concurso, status });
  await env.DB.prepare(`UPDATE boloes SET data_sorteio=?, codigo=? WHERE id=?`).bind(dataSorteio, codigo, id).run();
  await criarParticipacao({ bolaoId: id, telefone, cotasMeias, statusPagamento });
  return id;
}

async function consultar(token, agora = HOJE) {
  const res = await meusBoloes(env, token, agora);
  const texto = await res.text();
  return { res, texto, corpo: JSON.parse(texto) };
}

describe('token de acesso no usuário', () => {
  it('o cadastro grava um token de 48 caracteres hexadecimais', async () => {
    await usuarios.create(env, req({ nome_completo: 'Ana', telefone: TEL }));
    expect(await tokenDe(TEL)).toMatch(/^[0-9a-f]{48}$/);
  });

  it('dois cadastros nunca compartilham o mesmo token', async () => {
    await usuarios.create(env, req({ nome_completo: 'Ana', telefone: TEL }));
    await usuarios.create(env, req({ nome_completo: 'Bia', telefone: OUTRO }));
    expect(await tokenDe(TEL)).not.toBe(await tokenDe(OUTRO));
  });

  it('trocar o telefone não troca o token', async () => {
    await usuarios.create(env, req({ nome_completo: 'Ana', telefone: TEL }));
    const antes = await tokenDe(TEL);
    await usuarios.update(env, req({ nome_completo: 'Ana', telefone: OUTRO }, { method: 'PUT' }), TEL);
    expect(await tokenDe(OUTRO)).toBe(antes);
  });

  it('a migração preenche o token de quem já existia e o índice é único', async () => {
    await criarUsuario({ telefone: TEL });
    await criarUsuario({ telefone: OUTRO });
    // Reexecuta o preenchimento da migração sobre usuários sem token.
    await env.DB.prepare(`UPDATE usuarios SET token_acesso = lower(hex(randomblob(24))) WHERE token_acesso IS NULL`).run();
    const { results } = await env.DB.prepare(`SELECT token_acesso FROM usuarios`).all();
    expect(results.every(r => /^[0-9a-f]{48}$/.test(r.token_acesso))).toBe(true);

    // Copiar o token de um usuário para o outro tem de ser recusado pelo índice.
    const tokenDoPrimeiro = await tokenDe(TEL);
    await expect(env.DB.prepare(`UPDATE usuarios SET token_acesso=? WHERE telefone=?`)
      .bind(tokenDoPrimeiro, OUTRO).run()).rejects.toThrow();
  });

  it('a listagem do organizador inclui o token', async () => {
    await usuarios.create(env, req({ nome_completo: 'Ana', telefone: TEL }));
    const { usuarios: lista } = await (await usuarios.list(env)).json();
    expect(lista[0].token_acesso).toBe(await tokenDe(TEL));
  });
});

describe('renovar o link pessoal', () => {
  it('troca o token e o antigo passa a dar 404', async () => {
    await usuarios.create(env, req({ nome_completo: 'Ana', telefone: TEL }));
    const antigo = await tokenDe(TEL);

    const res = await usuarios.renovarToken(env, TEL);
    const { token_acesso: novo } = await res.json();

    expect(novo).toMatch(/^[0-9a-f]{48}$/);
    expect(novo).not.toBe(antigo);
    expect((await consultar(antigo)).res.status).toBe(404);
    expect((await consultar(novo)).res.status).toBe(200);
  });

  it('telefone inexistente dá 404', async () => {
    await expect(usuarios.renovarToken(env, '000')).rejects.toMatchObject({ status: 404 });
  });
});

describe('GET /api/public/meus-boloes/:token', () => {
  it.each([
    ['inexistente', 'f'.repeat(48)],
    ['curto demais', 'abc'],
    ['vazio', ''],
    ['com caracteres inválidos', 'z'.repeat(48)],
  ])('token %s dá 404 com a mesma mensagem', async (_, token) => {
    await usuarioComToken(TEL);
    const { res, corpo } = await consultar(token);
    expect(res.status).toBe(404);
    expect(corpo.error).toBe('Link inválido.');
  });

  it('usuário sem token no banco nunca casa com token vazio ou nulo', async () => {
    await criarUsuario({ telefone: TEL });
    expect((await consultar('')).res.status).toBe(404);
  });

  it('responde com no-store e noindex', async () => {
    const token = await usuarioComToken(TEL);
    const { res } = await consultar(token);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
  });

  it('o 404 também vem sem cache', async () => {
    const { res } = await consultar('f'.repeat(48));
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('devolve só o primeiro nome', async () => {
    const token = await usuarioComToken(TEL, { nome: 'Maria da Silva Souza' });
    const { corpo } = await consultar(token);
    expect(corpo.usuario.primeiro_nome).toBe('Maria');
  });

  it('prefere o apelido ao nome completo', async () => {
    const token = await usuarioComToken(TEL, { nome: 'Maria da Silva Souza' });
    await env.DB.prepare(`UPDATE usuarios SET apelido='Mari' WHERE telefone=?`).bind(TEL).run();
    const { corpo } = await consultar(token);
    expect(corpo.usuario.primeiro_nome).toBe('Mari');
  });

  describe('saldo e movimentações', () => {
    it('devolve o saldo em centavos', async () => {
      const token = await usuarioComToken(TEL);
      await env.DB.prepare(`UPDATE usuarios SET saldo_centavos=5800 WHERE telefone=?`).bind(TEL).run();
      const { corpo } = await consultar(token);
      expect(corpo.saldo_centavos).toBe(5800);
    });

    it('devolve no máximo 5 movimentações, as mais recentes primeiro, com sinal', async () => {
      const token = await usuarioComToken(TEL);
      const tipos = ['credito', 'debito', 'premio', 'saque', 'credito', 'premio', 'debito'];
      for (let i = 0; i < tipos.length; i++) {
        await env.DB.prepare(`
          INSERT INTO extrato (id, telefone, tipo, valor_centavos, descricao, criado_em)
          VALUES (?,?,?,?,?,?)
        `).bind(`e${i}`, TEL, tipos[i], 1000 + i, `mov ${i}`, `2026-12-0${i + 1}T12:00:00.000Z`).run();
      }
      const { corpo } = await consultar(token);
      expect(corpo.movimentacoes).toHaveLength(5);
      expect(corpo.movimentacoes.map(m => m.descricao)).toEqual(['mov 6', 'mov 5', 'mov 4', 'mov 3', 'mov 2']);
      expect(corpo.movimentacoes[0]).toMatchObject({ tipo: 'debito', valor_centavos: -1006 });
      expect(corpo.movimentacoes[1]).toMatchObject({ tipo: 'premio', valor_centavos: 1005 });
      expect(corpo.movimentacoes[3]).toMatchObject({ tipo: 'saque', valor_centavos: -1003 });
    });

    it('a data da movimentação é a de Brasília, não a de UTC', async () => {
      const token = await usuarioComToken(TEL);
      await lancarExtrato({ telefone: TEL, tipo: 'credito', valorCentavos: 100 });
      await env.DB.prepare(`UPDATE extrato SET criado_em='2026-12-29T01:30:00.000Z' WHERE telefone=?`).bind(TEL).run();
      const { corpo } = await consultar(token);
      expect(corpo.movimentacoes[0].data).toBe('2026-12-28');
    });

    it('não mistura movimentações de outro usuário', async () => {
      const token = await usuarioComToken(TEL);
      await criarUsuario({ telefone: OUTRO });
      await lancarExtrato({ telefone: OUTRO, tipo: 'credito', valorCentavos: 9999 });
      const { corpo } = await consultar(token);
      expect(corpo.movimentacoes).toEqual([]);
    });

    it.each([['pendente', true], ['aprovado', true], ['pago', false], ['rejeitado', false]])(
      'saque %s => saque_pendente %s', async (status, esperado) => {
        const token = await usuarioComToken(TEL);
        await env.DB.prepare(`
          INSERT INTO saques (id, telefone, valor_centavos, status, criado_em) VALUES ('s1',?,1000,?,?)
        `).bind(TEL, status, '2026-12-28T12:00:00.000Z').run();
        const { corpo } = await consultar(token);
        expect(corpo.saque_pendente).toBe(esperado);
      });
  });

  describe('quais bolões aparecem', () => {
    it('mostra o bolão futuro, sem etiqueta de sorteado', async () => {
      const token = await usuarioComToken(TEL);
      await bolaoCom(TEL, { dataSorteio: '2027-01-03', codigo: 'abc123' });
      const { corpo } = await consultar(token);
      expect(corpo.boloes).toHaveLength(1);
      expect(corpo.boloes[0]).toMatchObject({
        codigo: 'abc123', loteria: 'quina', concurso: 7075,
        data_sorteio: '2027-01-03', sorteado: false, cotas_meias: 2, status_pagamento: 'pago',
      });
    });

    it('mostra o sorteio de hoje como não sorteado', async () => {
      const token = await usuarioComToken(TEL);
      await bolaoCom(TEL, { dataSorteio: '2027-01-01' });
      expect((await consultar(token)).corpo.boloes[0].sorteado).toBe(false);
    });

    it('mantém o sorteado há 3 dias, com a etiqueta de sorteado', async () => {
      const token = await usuarioComToken(TEL);
      await bolaoCom(TEL, { dataSorteio: '2026-12-29', status: 'SORTEADO' });
      const { corpo } = await consultar(token);
      expect(corpo.boloes).toHaveLength(1);
      expect(corpo.boloes[0].sorteado).toBe(true);
    });

    it('esconde o sorteado há 4 dias', async () => {
      const token = await usuarioComToken(TEL);
      await bolaoCom(TEL, { dataSorteio: '2026-12-28', status: 'SORTEADO' });
      expect((await consultar(token)).corpo.boloes).toEqual([]);
    });

    it('trata como sorteado o bolão cuja data passou mesmo sem o status ter sido atualizado', async () => {
      const token = await usuarioComToken(TEL);
      await bolaoCom(TEL, { dataSorteio: '2026-12-31', status: 'FECHADO' });
      expect((await consultar(token)).corpo.boloes[0].sorteado).toBe(true);
    });

    it('não mostra participação cancelada', async () => {
      const token = await usuarioComToken(TEL);
      await bolaoCom(TEL, { dataSorteio: '2027-01-03', statusPagamento: 'cancelado' });
      expect((await consultar(token)).corpo.boloes).toEqual([]);
    });

    it('mostra a participação com pagamento pendente, sinalizada', async () => {
      const token = await usuarioComToken(TEL);
      await bolaoCom(TEL, { dataSorteio: '2027-01-03', statusPagamento: 'pendente' });
      expect((await consultar(token)).corpo.boloes[0].status_pagamento).toBe('pendente');
    });

    it('não mostra bolão de outro usuário', async () => {
      const token = await usuarioComToken(TEL);
      await criarUsuario({ telefone: OUTRO });
      await bolaoCom(OUTRO, { dataSorteio: '2027-01-03' });
      expect((await consultar(token)).corpo.boloes).toEqual([]);
    });

    it('ordena pelo sorteio mais próximo primeiro', async () => {
      const token = await usuarioComToken(TEL);
      await bolaoCom(TEL, { dataSorteio: '2027-01-09', concurso: 3 });
      await bolaoCom(TEL, { dataSorteio: '2027-01-03', concurso: 1 });
      await bolaoCom(TEL, { dataSorteio: '2027-01-05', concurso: 2 });
      const { corpo } = await consultar(token);
      expect(corpo.boloes.map(b => b.concurso)).toEqual([1, 2, 3]);
    });

    it('bolão sem código aparece, com codigo nulo', async () => {
      const token = await usuarioComToken(TEL);
      await bolaoCom(TEL, { dataSorteio: '2027-01-03', codigo: null });
      expect((await consultar(token)).corpo.boloes[0].codigo).toBeNull();
    });

    it('às 22h de Brasília (já amanhã em UTC) o sorteio do dia ainda é de hoje', async () => {
      const token = await usuarioComToken(TEL);
      await bolaoCom(TEL, { dataSorteio: '2027-01-01' });
      const noite = new Date('2027-01-02T01:00:00Z'); // 22h de 01/01 em Brasília
      const { corpo } = await consultar(token, noite);
      expect(corpo.boloes[0].sorteado).toBe(false);
    });

    it('às 22h de Brasília a janela de 3 dias ainda conta a partir do dia local', async () => {
      const token = await usuarioComToken(TEL);
      await bolaoCom(TEL, { dataSorteio: '2026-12-29', status: 'SORTEADO' });
      const noite = new Date('2027-01-02T01:00:00Z'); // 01/01 em Brasília, 02/01 em UTC
      expect((await consultar(token, noite)).corpo.boloes).toHaveLength(1);
    });
  });

  describe('o que nunca sai (sentinela)', () => {
    it('a resposta não contém telefone, e-mail, nome completo, chave pix nem token', async () => {
      const token = await usuarioComToken(TEL, { nome: 'Maria da Silva Souza' });
      await env.DB.prepare(`UPDATE usuarios SET email='maria@exemplo.com', saldo_centavos=100 WHERE telefone=?`).bind(TEL).run();
      await env.DB.prepare(`
        INSERT INTO saques (id, telefone, valor_centavos, status, chave_pix, criado_em)
        VALUES ('s1',?,100,'pendente','chave-pix-secreta','2026-12-28T12:00:00.000Z')
      `).bind(TEL).run();
      await lancarExtrato({ telefone: TEL, tipo: 'credito', valorCentavos: 100, descricao: 'ok' });
      const id = await bolaoCom(TEL, { dataSorteio: '2027-01-03', codigo: 'abc123' });

      const { texto } = await consultar(token);

      for (const proibido of [TEL, 'maria@exemplo.com', 'Maria da Silva Souza', 'chave-pix-secreta', token, id]) {
        expect(texto).not.toContain(proibido);
      }
    });

    it('os bolões não trazem o id interno nem outros participantes', async () => {
      const token = await usuarioComToken(TEL);
      await criarUsuario({ telefone: OUTRO, nome: 'Outro Participante' });
      const id = await bolaoCom(TEL, { dataSorteio: '2027-01-03', codigo: 'abc123' });
      await criarParticipacao({ bolaoId: id, telefone: OUTRO });
      const { corpo } = await consultar(token);
      expect(Object.keys(corpo.boloes[0])).not.toContain('id');
      expect(JSON.stringify(corpo)).not.toContain('Outro Participante');
      expect(JSON.stringify(corpo)).not.toContain(OUTRO);
    });
  });
});

describe('template link_pessoal', () => {
  it('é uma chave válida, com {{nome}} e {{link}} no padrão', () => {
    expect(CHAVES_TEMPLATE).toContain('link_pessoal');
    expect(TEMPLATES_PADRAO.link_pessoal).toContain('{{nome}}');
    expect(TEMPLATES_PADRAO.link_pessoal).toContain('{{link}}');
  });

  it('o organizador consegue ler o padrão', async () => {
    const { corpo, personalizado } = await (await getTemplate(env, 'link_pessoal')).json();
    expect(corpo).toBe(TEMPLATES_PADRAO.link_pessoal);
    expect(personalizado).toBe(false);
  });
});
