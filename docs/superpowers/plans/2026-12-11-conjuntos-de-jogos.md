# Conjuntos de jogos — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar uma biblioteca de conjuntos de jogos nomeados, por loteria, que o organizador monta uma vez e escolhe na criação de um bolão.

**Architecture:** Duas tabelas novas no D1 (`conjuntos_jogos` e `conjunto_jogos_itens`), espelhando a forma de `jogos` para reaproveitar `validarJogo`. A regra de concatenação, detecção de jogos repetidos e resolução da estratégia fica numa função pura (`lib/conjuntos.js`), testável sem banco, no mesmo estilo dos `plan*` de `negocio.js`. As rotas ficam atrás do Cloudflare Access, como as demais `/api`. Aplicar um conjunto **copia** as dezenas para `jogos` do bolão — o bolão é registro histórico.

**Tech Stack:** Cloudflare Workers (JavaScript, ES modules), D1 (SQLite), migrações versionadas via `wrangler d1 migrations`, Vitest 4 + `@cloudflare/vitest-plugin` com D1 real do Miniflare, admin em HTML/JS puro (`worker/public/index.html`, sem build).

**Spec:** `docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md`

## Global Constraints

- **Pré-requisito:** o branch `002_implementacoes/rede-de-seguranca` (pull request #1) precisa estar na `main`, e este branch atualizado a partir dela. Sem isso não existe `worker/test/`, e todo teste deste plano falha por falta de harness.
- Todos os comandos de terminal são prefixados com `rtk` (regra do `CLAUDE.md` do usuário), inclusive em cadeias com `&&`.
- Todos os comandos `npm` rodam de dentro de `worker/`.
- IDs: `TEXT` gerado com `newId()` (`crypto.randomUUID()`) de `src/lib/ids.js`. Nunca autoincremento.
- Timestamps: `TEXT` ISO 8601 escrito pelo Worker via `nowIso()`. Nunca `CURRENT_TIMESTAMP` do SQLite.
- Arrays de dezenas: coluna `TEXT` contendo JSON (`JSON.stringify` / `JSON.parse`). O D1/SQLite não tem tipo JSON nativo.
- Dinheiro em centavos (`INTEGER`) e cotas em meias-cotas (`INTEGER`). Nada neste plano mexe com dinheiro, mas a regra vale se algo for acrescentado.
- Erros de API: lançar `ApiError(status, mensagem)` de `src/lib/errors.js`; erros do D1 passam por `classifyD1Error(err)`. O roteador em `src/index.js` já converte `ApiError` em resposta JSON.
- Mensagens de erro em português, voltadas ao organizador.
- O servidor sempre revalida as dezenas com `validarJogo(loteria, dezenas)`, mesmo que o navegador já tenha validado.
- O comprovante da aposta (`comprovante_numero`, `comprovante_data`, `comprovante_horario`) **nunca** entra nem sai de um conjunto.
- Nada de conjuntos chega à página pública `/jogos_e_resultado/`.
- O repositório é público: nenhum telefone, valor ou dado real em teste, fixture ou documentação. Telefones de teste seguem o padrão já usado, `5584900000001` e vizinhos.
- Tipos de estratégia válidos, exatamente estes quatro: `SIMPLES`, `DESDOBRAMENTO`, `FECHAMENTO`, `SURPRESINHA`.

---

### Task 1: Migração das tabelas de conjuntos

**Files:**
- Create: `worker/migrations/0010_conjuntos_jogos.sql`
- Test: `worker/test/conjuntos-schema.test.js`

**Interfaces:**
- Consumes: nada.
- Produces: as tabelas `conjuntos_jogos` e `conjunto_jogos_itens`, com as colunas exatas usadas por todas as tasks seguintes.

- [ ] **Step 1: Escrever o teste que falha**

Criar `worker/test/conjuntos-schema.test.js`:

```js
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
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Rodar: `rtk npx vitest run test/conjuntos-schema.test.js`
Esperado: FALHA em todos os casos, com erro do SQLite do tipo `no such table: conjuntos_jogos`.

- [ ] **Step 3: Escrever a migração**

Criar `worker/migrations/0010_conjuntos_jogos.sql`:

```sql
-- Biblioteca de conjuntos de jogos reutilizáveis (ver
-- docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md).
--
-- Migração puramente aditiva: só CREATE TABLE/INDEX, nenhuma tabela
-- existente é tocada. Por isso um `wrangler rollback` do Worker é seguro —
-- as tabelas novas ficam ociosas até o Worker voltar.
--
-- Convenções seguidas (mesmas de 0001_init.sql e 0004): IDs TEXT via
-- crypto.randomUUID() gerado no Worker; timestamps TEXT ISO 8601 escritos
-- explicitamente pelo Worker; sem tipo JSON nativo no D1/SQLite — arrays de
-- dezenas guardados como TEXT contendo JSON.
--
-- conjunto_jogos_itens é cópia deliberada da forma de `jogos`
-- (id, ordem, dezenas, criado_em): deixa a validação reaproveitar
-- validarJogo(loteria, dezenas) sem adaptação e torna a aplicação ao bolão
-- um mapeamento linha a linha.

CREATE TABLE conjuntos_jogos (
  id            TEXT PRIMARY KEY,
  nome          TEXT NOT NULL,
  loteria       TEXT NOT NULL,
  estrategia_tipo         TEXT NOT NULL DEFAULT 'SIMPLES'
                            CHECK (estrategia_tipo IN ('SIMPLES','DESDOBRAMENTO','FECHAMENTO','SURPRESINHA')),
  estrategia_dezenas_base TEXT,            -- JSON: ex. "[1,4,7,12]"
  estrategia_descricao    TEXT,
  observacao    TEXT,
  arquivado_em  TEXT,                      -- preenchido = fora do seletor, nada apagado
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT
);
CREATE UNIQUE INDEX idx_conjuntos_nome ON conjuntos_jogos(loteria, nome);

CREATE TABLE conjunto_jogos_itens (
  id          TEXT PRIMARY KEY,
  conjunto_id TEXT NOT NULL REFERENCES conjuntos_jogos(id) ON DELETE CASCADE,
  ordem       INTEGER NOT NULL,
  dezenas     TEXT NOT NULL,               -- JSON: ex. "[3,7,15,22,41]"
  criado_em   TEXT NOT NULL
);
CREATE INDEX idx_conjunto_itens_conjunto ON conjunto_jogos_itens(conjunto_id);
CREATE UNIQUE INDEX idx_conjunto_itens_ordem ON conjunto_jogos_itens(conjunto_id, ordem);
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Rodar: `rtk npx vitest run test/conjuntos-schema.test.js`
Esperado: PASSA, 6 testes.

Se o caso de `ON DELETE CASCADE` falhar, a causa é a checagem de chave estrangeira estar desligada na conexão de teste, não a migração. Confirmar com
`rtk npx wrangler d1 execute n-chances-db --local --command "PRAGMA foreign_keys"`
e, se vier `0`, trocar o teste de cascade por uma remoção explícita dos itens antes do conjunto, registrando o motivo num comentário no teste.

- [ ] **Step 5: Rodar a suíte inteira**

Rodar: `rtk npm test`
Esperado: os 82 testes que já existiam continuam passando, mais os 6 novos.

- [ ] **Step 6: Commit**

```bash
rtk git add worker/migrations/0010_conjuntos_jogos.sql worker/test/conjuntos-schema.test.js
rtk git commit -m "feat: migracao das tabelas de conjuntos de jogos"
```

---

### Task 2: Regra de aplicação dos conjuntos (função pura)

**Files:**
- Create: `worker/src/lib/conjuntos.js`
- Create: `worker/test/conjuntos.test.js`

**Interfaces:**
- Consumes: `validarJogo(loteria, dezenas)` de `src/lib/loterias.js`.
- Produces:
  - `normalizarDezenas(dezenas) → number[]` — cópia ordenada crescente.
  - `chaveJogo(dezenas) → string` — `"1-3-7"`, identidade do jogo independente da ordem digitada.
  - `planAplicarConjuntos({ loteriaBolao, conjuntos, duplicados }) → resultado`, onde:
    - `conjuntos` é um array, **na ordem escolhida pelo organizador**, de
      `{ id, nome, loteria, estrategia_tipo, estrategia_dezenas_base, estrategia_descricao, jogos }`;
      `estrategia_dezenas_base` é `number[] | null` (já desserializado) e
      `jogos` é `number[][]`.
    - `duplicados` é `'avisar'` (padrão), `'manter'` ou `'remover'`.
    - resultado de sucesso:
      `{ ok: true, motivo: null, erro: null, jogos: number[][], estrategia: { tipo, dezenas_base, descricao }, duplicados: [] }`
    - resultado de recusa:
      `{ ok: false, motivo: 'vazio' | 'loteria' | 'jogo_invalido' | 'duplicados', erro: string | null, jogos: null, estrategia: null, duplicados: Array<{ dezenas, vezes, conjuntos }> }`

- [ ] **Step 1: Escrever o teste que falha**

Criar `worker/test/conjuntos.test.js`:

```js
import { describe, expect, it } from 'vitest';
import { chaveJogo, normalizarDezenas, planAplicarConjuntos } from '../src/lib/conjuntos.js';

// Conjuntos de quina (5 a 15 dezenas, faixa 1-80) para não brigar com a
// validação por loteria nos casos que não são sobre isso.
function conjunto({
  nome, jogos, tipo = 'SIMPLES', dezenasBase = null, descricao = null, loteria = 'quina',
}) {
  return {
    id: `id-${nome}`,
    nome,
    loteria,
    estrategia_tipo: tipo,
    estrategia_dezenas_base: dezenasBase,
    estrategia_descricao: descricao,
    jogos,
  };
}

const A = [1, 2, 3, 4, 5];
const B = [10, 20, 30, 40, 50];
const C = [11, 22, 33, 44, 55];

describe('normalizarDezenas e chaveJogo', () => {
  it('ordena sem alterar o array original', () => {
    const original = [7, 3, 1];
    expect(normalizarDezenas(original)).toEqual([1, 3, 7]);
    expect(original).toEqual([7, 3, 1]);
  });

  it('dá a mesma chave para o mesmo jogo digitado em ordens diferentes', () => {
    expect(chaveJogo([7, 3, 1])).toBe(chaveJogo([1, 3, 7]));
  });

  it('dá chaves diferentes para jogos diferentes', () => {
    expect(chaveJogo([1, 2, 3, 4, 5])).not.toBe(chaveJogo([1, 2, 3, 4, 6]));
  });
});

describe('planAplicarConjuntos — ordem e concatenação', () => {
  it('concatena na ordem dos conjuntos e na ordem dos jogos dentro deles', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [A, B] }), conjunto({ nome: 'Segundo', jogos: [C] })],
    });
    expect(r.ok).toBe(true);
    expect(r.jogos).toEqual([A, B, C]);
  });

  it('recusa lista de conjuntos vazia', () => {
    const r = planAplicarConjuntos({ loteriaBolao: 'quina', conjuntos: [] });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe('vazio');
  });

  it('recusa conjunto sem nenhum jogo', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Vazio', jogos: [] })],
    });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe('vazio');
  });
});

describe('planAplicarConjuntos — loteria', () => {
  it('recusa conjunto de loteria diferente da do bolão', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'De outra', jogos: [A], loteria: 'mega-sena' })],
    });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe('loteria');
    expect(r.erro).toContain('De outra');
  });

  it('recusa jogo que não vale para a loteria do bolão', () => {
    // 5 dezenas servem na quina, mas a mega-sena exige no mínimo 6.
    const r = planAplicarConjuntos({
      loteriaBolao: 'mega-sena',
      conjuntos: [conjunto({ nome: 'Curto', jogos: [A], loteria: 'mega-sena' })],
    });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe('jogo_invalido');
    expect(r.erro).toContain('Curto');
  });
});

describe('planAplicarConjuntos — jogos repetidos', () => {
  it('avisa sem gravar quando o mesmo jogo está em dois conjuntos', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [A, B] }), conjunto({ nome: 'Segundo', jogos: [A, C] })],
    });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe('duplicados');
    expect(r.jogos).toBeNull();
    expect(r.duplicados).toHaveLength(1);
    expect(r.duplicados[0]).toMatchObject({ dezenas: A, vezes: 2 });
    expect(r.duplicados[0].conjuntos).toEqual(['Primeiro', 'Segundo']);
  });

  it('detecta repetição dentro do mesmo conjunto', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Só ele', jogos: [A, A] })],
    });
    expect(r.ok).toBe(false);
    expect(r.duplicados[0]).toMatchObject({ vezes: 2, conjuntos: ['Só ele'] });
  });

  it('conta como repetido o mesmo jogo em ordem diferente', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [[5, 4, 3, 2, 1]] }), conjunto({ nome: 'Segundo', jogos: [A] })],
    });
    expect(r.ok).toBe(false);
    expect(r.duplicados[0].vezes).toBe(2);
  });

  it("'remover' mantém a primeira ocorrência e descarta as demais", () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      duplicados: 'remover',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [A, B] }), conjunto({ nome: 'Segundo', jogos: [A, C] })],
    });
    expect(r.ok).toBe(true);
    expect(r.jogos).toEqual([A, B, C]);
  });

  it("'manter' preserva as repetições", () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      duplicados: 'manter',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [A] }), conjunto({ nome: 'Segundo', jogos: [A] })],
    });
    expect(r.ok).toBe(true);
    expect(r.jogos).toEqual([A, A]);
  });

  it("'avisar' sem repetição alguma grava normalmente", () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'Primeiro', jogos: [A] }), conjunto({ nome: 'Segundo', jogos: [B] })],
    });
    expect(r.ok).toBe(true);
    expect(r.duplicados).toEqual([]);
  });
});

describe('planAplicarConjuntos — estratégia', () => {
  it('preserva tipo, dezenas-base e descrição quando há um único conjunto', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({
        nome: 'Fechamento 20 em 6', jogos: [A], tipo: 'FECHAMENTO',
        dezenasBase: [1, 4, 7, 12], descricao: 'Fechamento 20 dezenas em 6',
      })],
    });
    expect(r.estrategia).toEqual({
      tipo: 'FECHAMENTO',
      dezenas_base: [1, 4, 7, 12],
      descricao: 'Fechamento 20 dezenas em 6',
    });
  });

  it('mantém o tipo e junta as descrições quando todos os conjuntos têm o mesmo tipo', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [
        conjunto({ nome: 'F1', jogos: [A], tipo: 'FECHAMENTO', descricao: 'Fechamento A' }),
        conjunto({ nome: 'F2', jogos: [B], tipo: 'FECHAMENTO', descricao: 'Fechamento B' }),
      ],
    });
    expect(r.estrategia.tipo).toBe('FECHAMENTO');
    expect(r.estrategia.descricao).toBe('Fechamento A + Fechamento B');
  });

  it('descarta as dezenas-base quando há mais de um conjunto', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [
        conjunto({ nome: 'F1', jogos: [A], tipo: 'FECHAMENTO', dezenasBase: [1, 4, 7] }),
        conjunto({ nome: 'F2', jogos: [B], tipo: 'FECHAMENTO', dezenasBase: [9, 11] }),
      ],
    });
    expect(r.estrategia.dezenas_base).toBeNull();
  });

  it('cai em SIMPLES sem nomear os conjuntos quando os tipos divergem', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [
        conjunto({ nome: 'Fechamento 20 em 6', jogos: [A], tipo: 'FECHAMENTO' }),
        conjunto({ nome: 'Surpresinhas de outubro', jogos: [B], tipo: 'SURPRESINHA' }),
      ],
    });
    expect(r.estrategia.tipo).toBe('SIMPLES');
    // A descrição não pode nomear os conjuntos: ela é gravada em
    // bolao_estrategias.descricao e a página pública do bolão a exibe (spec,
    // seção 6 — nenhum nome nem id de conjunto chega ao público).
    expect(r.estrategia.descricao).toBe('Jogos de mais de um tipo de estratégia.');
    expect(r.estrategia.descricao).not.toContain('Fechamento 20 em 6');
    expect(r.estrategia.descricao).not.toContain('Surpresinhas de outubro');
    expect(r.estrategia.dezenas_base).toBeNull();
  });

  it('deixa a descrição nula quando nenhum conjunto tem descrição e o tipo é único', () => {
    const r = planAplicarConjuntos({
      loteriaBolao: 'quina',
      conjuntos: [conjunto({ nome: 'A', jogos: [A] }), conjunto({ nome: 'B', jogos: [B] })],
    });
    expect(r.estrategia.descricao).toBeNull();
  });
});
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Rodar: `rtk npx vitest run test/conjuntos.test.js`
Esperado: FALHA ao resolver o import — `Cannot find module '../src/lib/conjuntos.js'`.

- [ ] **Step 3: Escrever a implementação**

Criar `worker/src/lib/conjuntos.js`:

```js
// Regra de aplicação de conjuntos de jogos a um bolão (ver
// docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md, seção 4).
//
// Função pura, sem acesso ao banco: as rotas leem os conjuntos do D1 e
// entregam prontos. Mesmo padrão de nome dos plan* de negocio.js.
import { validarJogo } from './loterias.js';

// Cópia ordenada — a ordem digitada não importa para a identidade do jogo.
export function normalizarDezenas(dezenas) {
  return [...dezenas].sort((a, b) => a - b);
}

export function chaveJogo(dezenas) {
  return normalizarDezenas(dezenas).join('-');
}

function recusa(motivo, erro, duplicados = []) {
  return { ok: false, motivo, erro, jogos: null, estrategia: null, duplicados };
}

// Decide a estratégia do bolão a partir dos conjuntos escolhidos. Com tipo
// único, o tipo é mantido e as descrições são juntadas. Com tipos
// divergentes não há tipo honesto a declarar: SIMPLES, e a descrição apenas
// registra o que aconteceu, SEM nomear os conjuntos — ela é gravada em
// bolao_estrategias.descricao e sai na página pública do bolão, e o nome do
// conjunto é texto livre digitado atrás do Access (ver a seção 6 da spec,
// "Página pública"). As dezenas-base só sobrevivem quando há um único
// conjunto — somar bases de fechamentos diferentes não significa nada.
function resolverEstrategia(conjuntos) {
  const tipos = [...new Set(conjuntos.map(c => c.estrategia_tipo))];
  const dezenasBase = conjuntos.length === 1 ? (conjuntos[0].estrategia_dezenas_base ?? null) : null;

  if (tipos.length === 1) {
    const descricoes = conjuntos.map(c => c.estrategia_descricao).filter(Boolean);
    return {
      tipo: tipos[0],
      dezenas_base: dezenasBase,
      descricao: descricoes.length ? descricoes.join(' + ') : null,
    };
  }

  return {
    tipo: 'SIMPLES',
    dezenas_base: null,
    descricao: 'Jogos de mais de um tipo de estratégia.',
  };
}

export function planAplicarConjuntos({ loteriaBolao, conjuntos, duplicados = 'avisar' }) {
  if (!Array.isArray(conjuntos) || conjuntos.length === 0) {
    return recusa('vazio', 'Escolha ao menos um conjunto de jogos.');
  }

  const semJogos = conjuntos.find(c => !Array.isArray(c.jogos) || c.jogos.length === 0);
  if (semJogos) {
    return recusa('vazio', `O conjunto "${semJogos.nome}" não tem nenhum jogo.`);
  }

  const deOutraLoteria = conjuntos.find(c => c.loteria !== loteriaBolao);
  if (deOutraLoteria) {
    return recusa('loteria', `O conjunto "${deOutraLoteria.nome}" é de outra loteria.`);
  }

  // Revalida contra as regras da loteria do bolão, mesmo que o conjunto
  // tenha sido validado quando foi criado: a regra pode ter mudado desde
  // então, e o servidor nunca confia no que já está gravado.
  for (const c of conjuntos) {
    for (let i = 0; i < c.jogos.length; i++) {
      const { valido, erro } = validarJogo(loteriaBolao, c.jogos[i]);
      if (!valido) {
        return recusa('jogo_invalido', `Conjunto "${c.nome}", jogo ${i + 1}: ${erro}`);
      }
    }
  }

  // Jogos em sequência, com o nome do conjunto de origem ao lado, para o
  // relatório de repetidos poder dizer de onde cada um veio.
  const sequencia = conjuntos.flatMap(c => c.jogos.map(dezenas => ({ dezenas, origem: c.nome })));

  const porChave = new Map();
  for (const item of sequencia) {
    const chave = chaveJogo(item.dezenas);
    const registro = porChave.get(chave);
    if (registro) {
      registro.vezes += 1;
      if (!registro.conjuntos.includes(item.origem)) registro.conjuntos.push(item.origem);
    } else {
      porChave.set(chave, { dezenas: normalizarDezenas(item.dezenas), vezes: 1, conjuntos: [item.origem] });
    }
  }
  const repetidos = [...porChave.values()].filter(r => r.vezes > 1);

  if (duplicados === 'avisar' && repetidos.length) {
    return recusa('duplicados', null, repetidos);
  }

  let jogos;
  if (duplicados === 'remover') {
    const vistos = new Set();
    jogos = [];
    for (const item of sequencia) {
      const chave = chaveJogo(item.dezenas);
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      jogos.push(item.dezenas);
    }
  } else {
    jogos = sequencia.map(item => item.dezenas);
  }

  return {
    ok: true,
    motivo: null,
    erro: null,
    jogos,
    estrategia: resolverEstrategia(conjuntos),
    duplicados: repetidos,
  };
}
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Rodar: `rtk npx vitest run test/conjuntos.test.js`
Esperado: PASSA, 17 testes.

- [ ] **Step 5: Commit**

```bash
rtk git add worker/src/lib/conjuntos.js worker/test/conjuntos.test.js
rtk git commit -m "feat: regra de aplicacao de conjuntos de jogos ao bolao"
```

---

### Task 3: Serialização dos conjuntos

**Files:**
- Modify: `worker/src/lib/serializers.js` (acrescentar ao final, depois de `serializeResultado`)
- Modify: `worker/test/serializers.test.js` (acrescentar um `describe` ao final)

**Interfaces:**
- Consumes: nada das tasks anteriores.
- Produces:
  - `serializeConjuntoItem(row) → { id, conjunto_id, ordem, dezenas }` com `dezenas` já desserializado.
  - `serializeConjunto(row, itens = null) → objeto` com `estrategia` aninhada (`{ tipo, dezenas_base, descricao }`), `total_jogos` e, quando `itens` é passado, a lista `jogos`.

- [ ] **Step 1: Escrever o teste que falha**

Acrescentar ao final de `worker/test/serializers.test.js` (e incluir `serializeConjunto, serializeConjuntoItem` no import que já existe no topo do arquivo, vindo de `../src/lib/serializers.js`):

```js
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
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Rodar: `rtk npx vitest run test/serializers.test.js`
Esperado: FALHA — `serializeConjunto is not a function` (o import não resolve o nome).

- [ ] **Step 3: Escrever a implementação**

Acrescentar ao final de `worker/src/lib/serializers.js`:

```js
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
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Rodar: `rtk npx vitest run test/serializers.test.js`
Esperado: PASSA, os 29 testes que já existiam mais os 8 novos.

- [ ] **Step 5: Commit**

```bash
rtk git add worker/src/lib/serializers.js worker/test/serializers.test.js
rtk git commit -m "feat: serializacao dos conjuntos de jogos"
```

---

### Task 4: CRUD dos conjuntos (rotas)

**Files:**
- Create: `worker/src/routes/conjuntos.js`
- Modify: `worker/src/index.js` (acrescentar import e um bloco de rotas antes do bloco de rotas públicas)
- Create: `worker/test/conjuntos-rotas.test.js`

**Interfaces:**
- Consumes: `serializeConjunto` / `serializeConjuntoItem` da Task 3; as tabelas da Task 1.
- Produces, de `src/routes/conjuntos.js`:
  - `listar(env, request) → Response` — `GET /api/conjuntos?loteria=&incluir_arquivados=1`
  - `criar(env, request) → Response` — `POST /api/conjuntos`
  - `detalhe(env, id) → Response` — `GET /api/conjuntos/:id`
  - `atualizar(env, request, id) → Response` — `PUT /api/conjuntos/:id`
  - `arquivar(env, id) → Response` — `DELETE /api/conjuntos/:id`
  - `setArquivamento(env, request, id) → Response` — `PUT /api/conjuntos/:id/arquivamento`
  - helper interno exportado para reuso na Task 5: `lerConjuntos(env, ids) → Promise<Array<{ id, nome, loteria, estrategia_tipo, estrategia_dezenas_base, estrategia_descricao, jogos }>>`, devolvendo **na ordem dos `ids` pedidos** e omitindo os que não existem.

- [ ] **Step 1: Escrever o teste que falha**

Criar `worker/test/conjuntos-rotas.test.js`:

```js
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import * as conjuntos from '../src/routes/conjuntos.js';
import { ApiError } from '../src/lib/errors.js';

// As rotas recebem (env, request, params) e devolvem Response — os testes
// chamam os handlers direto, sem passar pelo roteador, porque em produção o
// Cloudflare Access fica na frente e não há o que simular aqui.
function req(body, { method = 'POST', url = 'http://t/api/conjuntos' } = {}) {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const CORPO_VALIDO = {
  nome: 'Fechamento 20 em 6',
  loteria: 'quina',
  estrategia: { tipo: 'FECHAMENTO', dezenas_base: [1, 4, 7, 12], descricao: 'Fechamento 20 dezenas em 6' },
  observacao: 'Montado com o grupo',
  jogos: [[3, 7, 15, 22, 41], [1, 2, 3, 4, 5]],
};

async function criarValido(extra = {}) {
  const res = await conjuntos.criar(env, req({ ...CORPO_VALIDO, ...extra }));
  expect(res.status).toBe(200);
  const { conjunto } = await res.json();
  return conjunto;
}

describe('POST /api/conjuntos', () => {
  it('cria o conjunto com os jogos na ordem enviada', async () => {
    const criado = await criarValido();
    expect(criado.nome).toBe('Fechamento 20 em 6');
    expect(criado.total_jogos).toBe(2);
    expect(criado.jogos.map(j => j.ordem)).toEqual([1, 2]);
    expect(criado.jogos[0].dezenas).toEqual([3, 7, 15, 22, 41]);
    expect(criado.estrategia.tipo).toBe('FECHAMENTO');
  });

  it('recusa nome vazio', async () => {
    await expect(conjuntos.criar(env, req({ ...CORPO_VALIDO, nome: '  ' }))).rejects.toThrow(ApiError);
  });

  it('recusa loteria desconhecida', async () => {
    await expect(conjuntos.criar(env, req({ ...CORPO_VALIDO, loteria: 'raspadinha' }))).rejects.toThrow(ApiError);
  });

  it('recusa tipo de estratégia inválido', async () => {
    const corpo = { ...CORPO_VALIDO, estrategia: { tipo: 'INVENTADO' } };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
  });

  it('recusa jogo que não vale para a loteria do conjunto', async () => {
    // 3 dezenas não servem na quina (mínimo 5).
    const corpo = { ...CORPO_VALIDO, jogos: [[1, 2, 3]] };
    await expect(conjuntos.criar(env, req(corpo))).rejects.toThrow(ApiError);
  });

  it('recusa lista de jogos vazia', async () => {
    await expect(conjuntos.criar(env, req({ ...CORPO_VALIDO, jogos: [] }))).rejects.toThrow(ApiError);
  });

  it('recusa nome repetido na mesma loteria com 409', async () => {
    await criarValido();
    try {
      await conjuntos.criar(env, req(CORPO_VALIDO));
      throw new Error('deveria ter recusado');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(409);
    }
  });

  it('aceita o mesmo nome em outra loteria', async () => {
    await criarValido();
    const outro = await criarValido({ loteria: 'mega-sena', jogos: [[1, 2, 3, 4, 5, 6]] });
    expect(outro.loteria).toBe('mega-sena');
  });
});

describe('GET /api/conjuntos', () => {
  it('lista com a contagem de jogos, sem a lista de jogos', async () => {
    await criarValido();
    const res = await conjuntos.listar(env, req(undefined, { method: 'GET' }));
    const { conjuntos: lista } = await res.json();
    expect(lista).toHaveLength(1);
    expect(lista[0].total_jogos).toBe(2);
    expect(lista[0].jogos).toBeUndefined();
  });

  it('filtra por loteria', async () => {
    await criarValido();
    await criarValido({ loteria: 'mega-sena', jogos: [[1, 2, 3, 4, 5, 6]] });
    const res = await conjuntos.listar(env, req(undefined, { method: 'GET', url: 'http://t/api/conjuntos?loteria=mega-sena' }));
    const { conjuntos: lista } = await res.json();
    expect(lista).toHaveLength(1);
    expect(lista[0].loteria).toBe('mega-sena');
  });
});

describe('PUT /api/conjuntos/:id', () => {
  it('substitui a lista de jogos inteira', async () => {
    const criado = await criarValido();
    const res = await conjuntos.atualizar(env, req({
      ...CORPO_VALIDO, jogos: [[9, 18, 27, 36, 45]],
    }, { method: 'PUT' }), criado.id);
    expect(res.status).toBe(200);

    const detalhe = await (await conjuntos.detalhe(env, criado.id)).json();
    expect(detalhe.conjunto.jogos).toHaveLength(1);
    expect(detalhe.conjunto.jogos[0].dezenas).toEqual([9, 18, 27, 36, 45]);
    expect(detalhe.conjunto.jogos[0].ordem).toBe(1);
  });

  it('grava atualizado_em', async () => {
    const criado = await criarValido();
    await conjuntos.atualizar(env, req({ ...CORPO_VALIDO, observacao: 'outra' }, { method: 'PUT' }), criado.id);
    const detalhe = await (await conjuntos.detalhe(env, criado.id)).json();
    expect(detalhe.conjunto.atualizado_em).toBeTruthy();
    expect(detalhe.conjunto.observacao).toBe('outra');
  });

  it('recusa conjunto inexistente com 404', async () => {
    try {
      await conjuntos.atualizar(env, req(CORPO_VALIDO, { method: 'PUT' }), 'nao-existe');
      throw new Error('deveria ter recusado');
    } catch (err) {
      expect(err.status).toBe(404);
    }
  });
});

describe('arquivamento', () => {
  it('DELETE arquiva e tira da listagem padrão', async () => {
    const criado = await criarValido();
    await conjuntos.arquivar(env, criado.id);

    const padrao = await (await conjuntos.listar(env, req(undefined, { method: 'GET' }))).json();
    expect(padrao.conjuntos).toHaveLength(0);

    const comArquivados = await (await conjuntos.listar(env, req(undefined, {
      method: 'GET', url: 'http://t/api/conjuntos?incluir_arquivados=1',
    }))).json();
    expect(comArquivados.conjuntos).toHaveLength(1);
    expect(comArquivados.conjuntos[0].arquivado_em).toBeTruthy();
  });

  it('desarquivar devolve o conjunto à listagem padrão', async () => {
    const criado = await criarValido();
    await conjuntos.arquivar(env, criado.id);
    await conjuntos.setArquivamento(env, req({ arquivado: false }, { method: 'PUT' }), criado.id);

    const padrao = await (await conjuntos.listar(env, req(undefined, { method: 'GET' }))).json();
    expect(padrao.conjuntos).toHaveLength(1);
    expect(padrao.conjuntos[0].arquivado_em).toBeNull();
  });

  it('arquivar apaga os itens? não — os jogos continuam lá', async () => {
    const criado = await criarValido();
    await conjuntos.arquivar(env, criado.id);
    const detalhe = await (await conjuntos.detalhe(env, criado.id)).json();
    expect(detalhe.conjunto.jogos).toHaveLength(2);
  });
});

describe('lerConjuntos', () => {
  it('devolve na ordem pedida, com os jogos desserializados', async () => {
    const a = await criarValido({ nome: 'A' });
    const b = await criarValido({ nome: 'B', jogos: [[9, 18, 27, 36, 45]] });

    const lidos = await conjuntos.lerConjuntos(env, [b.id, a.id]);
    expect(lidos.map(c => c.nome)).toEqual(['B', 'A']);
    expect(lidos[0].jogos).toEqual([[9, 18, 27, 36, 45]]);
    expect(lidos[1].estrategia_dezenas_base).toEqual([1, 4, 7, 12]);
  });

  it('omite id inexistente em vez de estourar', async () => {
    const a = await criarValido();
    const lidos = await conjuntos.lerConjuntos(env, ['nao-existe', a.id]);
    expect(lidos).toHaveLength(1);
    expect(lidos[0].id).toBe(a.id);
  });
});
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Rodar: `rtk npx vitest run test/conjuntos-rotas.test.js`
Esperado: FALHA ao resolver o import — `Cannot find module '../src/routes/conjuntos.js'`.

- [ ] **Step 3: Escrever a implementação**

Criar `worker/src/routes/conjuntos.js`:

```js
// Biblioteca de conjuntos de jogos reutilizáveis — organizador (autenticado
// via Cloudflare Access). Ver
// docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md.
import { json, readJson, requireString } from '../lib/http.js';
import { ApiError, classifyD1Error } from '../lib/errors.js';
import { newId, nowIso } from '../lib/ids.js';
import { LOTERIAS, validarJogo } from '../lib/loterias.js';
import { serializeConjunto } from '../lib/serializers.js';

const TIPOS_ESTRATEGIA = ['SIMPLES', 'DESDOBRAMENTO', 'FECHAMENTO', 'SURPRESINHA'];

// Valida e normaliza o corpo de criação/atualização. Lança ApiError na
// primeira coisa errada — o organizador corrige uma por vez, e é o que o
// admin já espera das outras telas.
function lerCorpo(body) {
  const nome = requireString(body, 'nome');
  const loteria = requireString(body, 'loteria');
  if (!LOTERIAS[loteria]) throw new ApiError(400, `Loteria desconhecida: ${loteria}`);

  const estrategia = body.estrategia || {};
  const tipo = estrategia.tipo || 'SIMPLES';
  if (!TIPOS_ESTRATEGIA.includes(tipo)) throw new ApiError(400, 'Tipo de estratégia inválido.');

  const dezenasBase = Array.isArray(estrategia.dezenas_base) && estrategia.dezenas_base.length
    ? JSON.stringify(estrategia.dezenas_base.map(Number))
    : null;

  const jogosInput = body.jogos;
  if (!Array.isArray(jogosInput) || jogosInput.length === 0) {
    throw new ApiError(400, 'Informe ao menos um jogo.');
  }
  const erros = [];
  jogosInput.forEach((dezenas, i) => {
    const { valido, erro } = validarJogo(loteria, dezenas);
    if (!valido) erros.push(`Jogo ${i + 1}: ${erro}`);
  });
  if (erros.length) throw new ApiError(400, erros.join(' | '));

  return {
    nome,
    loteria,
    tipo,
    dezenasBase,
    descricao: estrategia.descricao || null,
    observacao: body.observacao || null,
    jogos: jogosInput.map(dezenas => dezenas.map(Number)),
  };
}

function statementsItens(conjuntoId, jogos, agora) {
  return jogos.map((dezenas, i) => env => env.DB.prepare(`
    INSERT INTO conjunto_jogos_itens (id, conjunto_id, ordem, dezenas, criado_em) VALUES (?,?,?,?,?)
  `).bind(newId(), conjuntoId, i + 1, JSON.stringify(dezenas), agora));
}

async function itensDe(env, conjuntoId) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM conjunto_jogos_itens WHERE conjunto_id=? ORDER BY ordem`
  ).bind(conjuntoId).all();
  return results;
}

async function getConjuntoOrThrow(env, id) {
  const row = await env.DB.prepare(`SELECT * FROM conjuntos_jogos WHERE id=?`).bind(id).first();
  if (!row) throw new ApiError(404, 'Conjunto não encontrado.');
  return row;
}

export async function listar(env, request) {
  const url = new URL(request.url);
  const loteria = url.searchParams.get('loteria');
  const incluirArquivados = url.searchParams.get('incluir_arquivados') === '1';

  const where = [];
  const binds = [];
  if (!incluirArquivados) where.push('c.arquivado_em IS NULL');
  if (loteria) { where.push('c.loteria = ?'); binds.push(loteria); }

  const { results } = await env.DB.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM conjunto_jogos_itens i WHERE i.conjunto_id = c.id) AS total_jogos
    FROM conjuntos_jogos c
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY c.loteria, c.nome
  `).bind(...binds).all();

  return json({ conjuntos: results.map(r => serializeConjunto(r)) });
}

export async function detalhe(env, id) {
  const row = await getConjuntoOrThrow(env, id);
  return json({ conjunto: serializeConjunto(row, await itensDe(env, id)) });
}

export async function criar(env, request) {
  const dados = lerCorpo(await readJson(request));
  const id = newId();
  const agora = nowIso();

  try {
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO conjuntos_jogos (id, nome, loteria, estrategia_tipo, estrategia_dezenas_base,
                                     estrategia_descricao, observacao, criado_em)
        VALUES (?,?,?,?,?,?,?,?)
      `).bind(id, dados.nome, dados.loteria, dados.tipo, dados.dezenasBase,
        dados.descricao, dados.observacao, agora),
      ...statementsItens(id, dados.jogos, agora).map(fn => fn(env)),
    ]);
  } catch (err) {
    const classificado = classifyD1Error(err);
    if (classificado.status === 409) {
      throw new ApiError(409, `Já existe um conjunto chamado "${dados.nome}" nessa loteria.`);
    }
    throw classificado;
  }

  const row = await getConjuntoOrThrow(env, id);
  return json({ conjunto: serializeConjunto(row, await itensDe(env, id)) });
}

// Substitui a lista de jogos inteira, mesma semântica de putJogos: o
// organizador cola o conjunto novo e salva, não edita jogo por jogo.
export async function atualizar(env, request, id) {
  await getConjuntoOrThrow(env, id);
  const dados = lerCorpo(await readJson(request));
  const agora = nowIso();

  try {
    await env.DB.batch([
      env.DB.prepare(`
        UPDATE conjuntos_jogos
        SET nome=?, loteria=?, estrategia_tipo=?, estrategia_dezenas_base=?,
            estrategia_descricao=?, observacao=?, atualizado_em=?
        WHERE id=?
      `).bind(dados.nome, dados.loteria, dados.tipo, dados.dezenasBase,
        dados.descricao, dados.observacao, agora, id),
      env.DB.prepare(`DELETE FROM conjunto_jogos_itens WHERE conjunto_id=?`).bind(id),
      ...statementsItens(id, dados.jogos, agora).map(fn => fn(env)),
    ]);
  } catch (err) {
    const classificado = classifyD1Error(err);
    if (classificado.status === 409) {
      throw new ApiError(409, `Já existe um conjunto chamado "${dados.nome}" nessa loteria.`);
    }
    throw classificado;
  }

  return json({ ok: true, total: dados.jogos.length });
}

// Arquivar, não apagar: o conjunto sai do seletor e das listas, e nada é
// perdido. Exclusão definitiva fica fora de escopo de propósito.
export async function arquivar(env, id) {
  await getConjuntoOrThrow(env, id);
  await env.DB.prepare(`UPDATE conjuntos_jogos SET arquivado_em=?, atualizado_em=? WHERE id=?`)
    .bind(nowIso(), nowIso(), id).run();
  return json({ ok: true });
}

export async function setArquivamento(env, request, id) {
  await getConjuntoOrThrow(env, id);
  const body = await readJson(request);
  const arquivado = body.arquivado === true;
  const agora = nowIso();
  await env.DB.prepare(`UPDATE conjuntos_jogos SET arquivado_em=?, atualizado_em=? WHERE id=?`)
    .bind(arquivado ? agora : null, agora, id).run();
  return json({ ok: true, arquivado });
}

// Lê conjuntos com os jogos já desserializados, na ordem dos ids pedidos
// (a ordem da escolha do organizador é o que define a ordem dos jogos no
// bolão). Ids inexistentes são omitidos; quem chama decide o que fazer com
// a diferença de tamanho.
export async function lerConjuntos(env, ids) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const marcadores = ids.map(() => '?').join(',');

  const { results: linhas } = await env.DB.prepare(
    `SELECT * FROM conjuntos_jogos WHERE id IN (${marcadores})`
  ).bind(...ids).all();
  const { results: itens } = await env.DB.prepare(
    `SELECT * FROM conjunto_jogos_itens WHERE conjunto_id IN (${marcadores}) ORDER BY conjunto_id, ordem`
  ).bind(...ids).all();

  const porId = new Map(linhas.map(l => [l.id, l]));
  const jogosPorId = new Map();
  for (const item of itens) {
    if (!jogosPorId.has(item.conjunto_id)) jogosPorId.set(item.conjunto_id, []);
    jogosPorId.get(item.conjunto_id).push(JSON.parse(item.dezenas));
  }

  return ids
    .map(id => porId.get(id))
    .filter(Boolean)
    .map(l => ({
      id: l.id,
      nome: l.nome,
      loteria: l.loteria,
      estrategia_tipo: l.estrategia_tipo,
      estrategia_dezenas_base: l.estrategia_dezenas_base ? JSON.parse(l.estrategia_dezenas_base) : null,
      estrategia_descricao: l.estrategia_descricao,
      jogos: jogosPorId.get(l.id) || [],
    }));
}
```

Observação sobre `statementsItens`: ele devolve funções que recebem `env` só para manter a assinatura uniforme entre `criar` e `atualizar`. Se o implementador preferir, pode simplificar para receber `env` como primeiro parâmetro — o importante é que os `INSERT` dos itens entrem no mesmo `env.DB.batch()` do `INSERT`/`UPDATE` do conjunto, para que um erro no meio não deixe conjunto sem jogos.

- [ ] **Step 4: Registrar as rotas**

Em `worker/src/index.js`, acrescentar o import junto dos outros, depois de `import * as ofertas from './routes/ofertas.js';`:

```js
import * as conjuntos from './routes/conjuntos.js';
```

E, no array `routes`, logo antes do comentário `// Rotas públicas (sem Cloudflare Access ...)`:

```js
  // Biblioteca de conjuntos de jogos reutilizáveis (organizador — atrás do
  // Cloudflare Access, igual às rotas acima). Ver
  // docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md.
  { method: 'GET',    pattern: new URLPattern({ pathname: '/api/conjuntos' }),                      handler: (env, req) => conjuntos.listar(env, req) },
  { method: 'POST',   pattern: new URLPattern({ pathname: '/api/conjuntos' }),                      handler: (env, req) => conjuntos.criar(env, req) },
  { method: 'GET',    pattern: new URLPattern({ pathname: '/api/conjuntos/:id' }),                  handler: (env, req, p) => conjuntos.detalhe(env, p.id) },
  { method: 'PUT',    pattern: new URLPattern({ pathname: '/api/conjuntos/:id' }),                  handler: (env, req, p) => conjuntos.atualizar(env, req, p.id) },
  { method: 'DELETE', pattern: new URLPattern({ pathname: '/api/conjuntos/:id' }),                  handler: (env, req, p) => conjuntos.arquivar(env, p.id) },
  { method: 'PUT',    pattern: new URLPattern({ pathname: '/api/conjuntos/:id/arquivamento' }),     handler: (env, req, p) => conjuntos.setArquivamento(env, req, p.id) },
```

Atenção à ordem: `/api/conjuntos/:id/arquivamento` precisa vir **depois** de `/api/conjuntos/:id` na lista, mas os dois são `PUT` com padrões diferentes, então `URLPattern` distingue sem ambiguidade. O roteador percorre o array e pega o primeiro que casa; `/api/conjuntos/:id` não casa com dois segmentos extras.

- [ ] **Step 5: Rodar o teste e confirmar que passa**

Rodar: `rtk npx vitest run test/conjuntos-rotas.test.js`
Esperado: PASSA, 18 testes.

- [ ] **Step 6: Rodar a suíte inteira**

Rodar: `rtk npm test`
Esperado: tudo passando.

- [ ] **Step 7: Commit**

```bash
rtk git add worker/src/routes/conjuntos.js worker/src/index.js worker/test/conjuntos-rotas.test.js
rtk git commit -m "feat: rotas de CRUD dos conjuntos de jogos"
```

---

### Task 5: Aplicar conjuntos a um bolão (endpoint)

**Files:**
- Modify: `worker/src/routes/jogos.js` (acrescentar ao final)
- Modify: `worker/src/index.js` (uma rota no bloco de jogos)
- Create: `worker/test/conjuntos-aplicar.test.js`

**Interfaces:**
- Consumes: `planAplicarConjuntos` da Task 2; `lerConjuntos` da Task 4; `criarBolao` de `test/fixtures.js`.
- Produces: `aplicarConjuntos(env, request, bolaoId) → Response` em `src/routes/jogos.js`.
  - Corpo: `{ conjunto_ids: string[], duplicados?: 'avisar' | 'manter' | 'remover' }`
  - `200 { ok: true, total: n }`
  - `409 { ok: false, duplicados: [{ dezenas, vezes, conjuntos }] }` — nada gravado
  - `400` via `ApiError` para loteria divergente, jogo inválido, lista vazia, id inexistente

- [ ] **Step 1: Escrever o teste que falha**

Criar `worker/test/conjuntos-aplicar.test.js`:

```js
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { aplicarConjuntos, getEstrategia, getJogos, putEstrategia } from '../src/routes/jogos.js';
import * as conjuntos from '../src/routes/conjuntos.js';
import { criarBolao } from './fixtures.js';
import { ApiError } from '../src/lib/errors.js';
import { serializePublicoResumo } from '../src/lib/serializers.js';

function req(body, { method = 'POST', url = 'http://t/' } = {}) {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function criarConjunto({ nome, jogos, loteria = 'quina', tipo = 'SIMPLES', descricao = null }) {
  const res = await conjuntos.criar(env, req({
    nome, loteria, jogos, estrategia: { tipo, descricao },
  }, { url: 'http://t/api/conjuntos' }));
  const { conjunto } = await res.json();
  return conjunto.id;
}

const A = [1, 2, 3, 4, 5];
const B = [10, 20, 30, 40, 50];
const C = [11, 22, 33, 44, 55];

async function jogosDoBolao(bolaoId) {
  const { jogos } = await (await getJogos(env, bolaoId)).json();
  return jogos.map(j => j.dezenas);
}

describe('POST /api/boloes/:id/jogos/conjuntos', () => {
  it('grava os jogos dos conjuntos na ordem escolhida', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const primeiro = await criarConjunto({ nome: 'Primeiro', jogos: [A, B] });
    const segundo = await criarConjunto({ nome: 'Segundo', jogos: [C] });

    const res = await aplicarConjuntos(env, req({ conjunto_ids: [segundo, primeiro] }), bolaoId);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 3 });
    expect(await jogosDoBolao(bolaoId)).toEqual([C, A, B]);
  });

  it('grava a estratégia resolvida a partir dos conjuntos', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const id = await criarConjunto({
      nome: 'Fechamento', jogos: [A], tipo: 'FECHAMENTO', descricao: 'Fechamento 20 em 6',
    });

    await aplicarConjuntos(env, req({ conjunto_ids: [id] }), bolaoId);

    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.tipo).toBe('FECHAMENTO');
    expect(estrategia.descricao).toBe('Fechamento 20 em 6');
  });

  it('preserva o comprovante que já estava no bolão', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await putEstrategia(env, req({
      tipo: 'SIMPLES', comprovante_numero: '1234567890',
      comprovante_data: '2026-12-18', comprovante_horario: '19:30',
    }, { method: 'PUT' }), bolaoId);

    const id = await criarConjunto({ nome: 'Qualquer', jogos: [A] });
    await aplicarConjuntos(env, req({ conjunto_ids: [id] }), bolaoId);

    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.comprovante_numero).toBe('1234567890');
    expect(estrategia.comprovante_data).toBe('2026-12-18');
    expect(estrategia.comprovante_horario).toBe('19:30');
  });

  it('substitui os jogos que o bolão já tinha', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const primeiro = await criarConjunto({ nome: 'Primeiro', jogos: [A] });
    const segundo = await criarConjunto({ nome: 'Segundo', jogos: [B, C] });

    await aplicarConjuntos(env, req({ conjunto_ids: [primeiro] }), bolaoId);
    await aplicarConjuntos(env, req({ conjunto_ids: [segundo] }), bolaoId);

    expect(await jogosDoBolao(bolaoId)).toEqual([B, C]);
  });

  it('devolve 409 com o relatório de repetidos e não grava nada', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const primeiro = await criarConjunto({ nome: 'Primeiro', jogos: [A, B] });
    const segundo = await criarConjunto({ nome: 'Segundo', jogos: [A, C] });

    const res = await aplicarConjuntos(env, req({ conjunto_ids: [primeiro, segundo] }), bolaoId);
    expect(res.status).toBe(409);
    const corpo = await res.json();
    expect(corpo.ok).toBe(false);
    expect(corpo.duplicados).toHaveLength(1);
    expect(corpo.duplicados[0].conjuntos).toEqual(['Primeiro', 'Segundo']);
    expect(await jogosDoBolao(bolaoId)).toEqual([]);
  });

  it("grava sem os repetidos quando mandam 'remover'", async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const primeiro = await criarConjunto({ nome: 'Primeiro', jogos: [A, B] });
    const segundo = await criarConjunto({ nome: 'Segundo', jogos: [A, C] });

    const res = await aplicarConjuntos(env, req({
      conjunto_ids: [primeiro, segundo], duplicados: 'remover',
    }), bolaoId);
    expect(res.status).toBe(200);
    expect(await jogosDoBolao(bolaoId)).toEqual([A, B, C]);
  });

  it("grava com os repetidos quando mandam 'manter'", async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const primeiro = await criarConjunto({ nome: 'Primeiro', jogos: [A] });
    const segundo = await criarConjunto({ nome: 'Segundo', jogos: [A] });

    await aplicarConjuntos(env, req({
      conjunto_ids: [primeiro, segundo], duplicados: 'manter',
    }), bolaoId);
    expect(await jogosDoBolao(bolaoId)).toEqual([A, A]);
  });

  it('recusa conjunto de outra loteria', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const id = await criarConjunto({
      nome: 'Da mega', jogos: [[1, 2, 3, 4, 5, 6]], loteria: 'mega-sena',
    });
    await expect(aplicarConjuntos(env, req({ conjunto_ids: [id] }), bolaoId)).rejects.toThrow(ApiError);
  });

  it('recusa lista de conjuntos vazia', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await expect(aplicarConjuntos(env, req({ conjunto_ids: [] }), bolaoId)).rejects.toThrow(ApiError);
  });

  it('recusa id de conjunto inexistente', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    try {
      await aplicarConjuntos(env, req({ conjunto_ids: ['nao-existe'] }), bolaoId);
      throw new Error('deveria ter recusado');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
    }
  });

  it('recusa bolão inexistente com 404', async () => {
    const id = await criarConjunto({ nome: 'Qualquer', jogos: [A] });
    try {
      await aplicarConjuntos(env, req({ conjunto_ids: [id] }), 'nao-existe');
      throw new Error('deveria ter recusado');
    } catch (err) {
      expect(err.status).toBe(404);
    }
  });
});

// Fronteira de privacidade: a biblioteca de conjuntos é do organizador.
// Depois de aplicar um conjunto, a página pública do bolão mostra os jogos
// (que são cópia) e nada mais — nem o nome do conjunto, nem o id dele.
describe('aplicar conjuntos não vaza nada para a página pública', () => {
  it('não expõe nome nem id de conjunto na serialização pública', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const id = await criarConjunto({
      nome: 'Nome secreto do conjunto', jogos: [A], tipo: 'FECHAMENTO',
    });
    await aplicarConjuntos(env, req({ conjunto_ids: [id] }), bolaoId);

    const bolao = await env.DB.prepare(`SELECT * FROM boloes WHERE id=?`).bind(bolaoId).first();
    const publico = JSON.stringify(serializePublicoResumo(bolao));
    expect(publico).not.toContain('Nome secreto do conjunto');
    expect(publico).not.toContain(id);
    expect(publico).not.toContain('conjunto');
  });
});
```

O nome exato do serializador público precisa ser conferido em
`worker/src/lib/serializers.js` — `test/serializers.test.js` já importa o que
serve à listagem pública (`serializePublicoResumo` na suíte atual). Usar o
mesmo nome, e o mesmo import, que o teste de serializers já usa; se houver
também um serializador de detalhe público, repetir a asserção para ele.

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Rodar: `rtk npx vitest run test/conjuntos-aplicar.test.js`
Esperado: FALHA — `aplicarConjuntos is not a function`.

- [ ] **Step 3: Escrever a implementação**

Acrescentar ao final de `worker/src/routes/jogos.js`, e acrescentar estes imports no topo do arquivo:

```js
import { planAplicarConjuntos } from '../lib/conjuntos.js';
import { lerConjuntos } from './conjuntos.js';
```

```js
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
export async function aplicarConjuntos(env, request, bolaoId) {
  const bolao = await getBolaoOrThrow(env, bolaoId);
  const body = await readJson(request);
  const ids = body.conjunto_ids;
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new ApiError(400, 'Escolha ao menos um conjunto de jogos.');
  }

  const escolhidos = await lerConjuntos(env, ids);
  if (escolhidos.length !== ids.length) {
    throw new ApiError(400, 'Algum conjunto escolhido não existe mais.');
  }

  const plano = planAplicarConjuntos({
    loteriaBolao: bolao.loteria,
    conjuntos: escolhidos,
    duplicados: body.duplicados || 'avisar',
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

  // O comprovante é da aposta registrada na lotérica, não do conjunto:
  // atualiza só os campos de estratégia e preserva o que já estava lá.
  const existente = await env.DB.prepare(`SELECT bolao_id FROM bolao_estrategias WHERE bolao_id=?`)
    .bind(bolaoId).first();
  const dezenasBase = plano.estrategia.dezenas_base ? JSON.stringify(plano.estrategia.dezenas_base) : null;
  statements.push(existente
    ? env.DB.prepare(`
        UPDATE bolao_estrategias SET tipo=?, dezenas_base=?, descricao=?, atualizado_em=?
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
```

- [ ] **Step 4: Registrar a rota**

Em `worker/src/index.js`, no bloco de jogos, logo depois da linha de `PUT /api/boloes/:id/jogos`:

```js
  { method: 'POST',   pattern: new URLPattern({ pathname: '/api/boloes/:id/jogos/conjuntos' }),     handler: (env, req, p) => jogos.aplicarConjuntos(env, req, p.id) },
```

- [ ] **Step 5: Rodar o teste e confirmar que passa**

Rodar: `rtk npx vitest run test/conjuntos-aplicar.test.js`
Esperado: PASSA, 13 testes.

- [ ] **Step 6: Rodar a suíte inteira**

Rodar: `rtk npm test`
Esperado: tudo passando. O back-end está completo neste ponto.

- [ ] **Step 7: Commit**

```bash
rtk git add worker/src/routes/jogos.js worker/src/index.js worker/test/conjuntos-aplicar.test.js
rtk git commit -m "feat: endpoint para aplicar conjuntos de jogos a um bolao"
```

---

### Task 6: Tela de conjuntos no admin

**Files:**
- Modify: `worker/public/index.html` (bloco novo de HTML e de JS; botão no cabeçalho da tela de Bolões)

**Interfaces:**
- Consumes: as rotas da Task 4.
- Produces, no escopo global do admin:
  - `goPage('conjuntos')` passa a funcionar como página.
  - `carregarConjuntos()` — busca e redesenha a lista.
  - `abrirFormConjunto(id = null)` — abre o modal de criar/editar.
  - `salvarConjunto()`, `arquivarConjunto(id)`, `duplicarConjunto(id)`.
  - `conjuntosCache` — array de conjuntos como vieram de `GET /api/conjuntos`, usado também pela Task 7.

O admin é um bundle estático sem build e sem testes automatizados; a verificação é manual, descrita no Step 5. Para não espalhar código novo pelo arquivo (já com 2.964 linhas), **todo o JS desta funcionalidade entra num bloco único**, delimitado assim:

```js
// ============================================================
// CONJUNTOS DE JOGOS  (início)
// Bloco autocontido — ver
// docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md, seção 6.
// Mantido junto de propósito: index.html está grande e a separação futura
// deve ser um recorte, não uma arqueologia.
// ============================================================

// ... todo o código das Tasks 6, 7 e 8 ...

// ============================================================
// CONJUNTOS DE JOGOS  (fim)
// ============================================================
```

- [ ] **Step 1: Acrescentar a página e o modal no HTML**

Depois do bloco da página de Saques e antes de `<nav class="nav">`, acrescentar:

```html
<!-- Página: Conjuntos de jogos (alcançada pelo botão no cabeçalho de Bolões;
     sem botão próprio na nav, que já tem quatro itens e é para celular) -->
<div class="page" id="page-conjuntos">
  <div class="page-head">
    <h2>Conjuntos de jogos</h2>
    <button class="btn btn-sm btn-primary" onclick="abrirFormConjunto()">+ Novo conjunto</button>
  </div>
  <div id="conjuntos-lista"></div>
</div>
```

E, junto dos outros modais:

```html
<!-- Modal: criar/editar conjunto de jogos -->
<div class="modal-overlay" id="modal-conjunto">
  <div class="modal" id="modal-conjunto-content">
    <!-- preenchido dinamicamente por abrirFormConjunto() -->
  </div>
</div>
```

Seguir as classes que o arquivo já usa (`page`, `btn`, `btn-sm`, `btn-primary`, `modal-overlay`, `modal`, `form-group`, `form-label`, `form-control`). Se `page-head` não existir no CSS do arquivo, usar a mesma estrutura de cabeçalho que a página de Bolões já usa — conferir antes de inventar classe nova.

- [ ] **Step 2: Acrescentar o botão de acesso na tela de Bolões**

No cabeçalho da página de Bolões, ao lado dos filtros (`<div class="tabs" id="boloes-tabs">`), acrescentar:

```html
<button class="btn btn-sm" style="background:var(--border);color:var(--text)" onclick="goPage('conjuntos')">🎲 Conjuntos</button>
```

- [ ] **Step 3: Escrever o JS do CRUD**

Dentro do bloco delimitado, acrescentar:

```js
let conjuntosCache = [];

async function carregarConjuntos() {
  const res = await api.get('/conjuntos');
  if (res.error) { toast('Erro ao carregar conjuntos: ' + res.error.message, true); return; }
  conjuntosCache = res.data?.conjuntos || [];
  desenharConjuntos();
}

function desenharConjuntos() {
  const alvo = document.getElementById('conjuntos-lista');
  if (!conjuntosCache.length) {
    alvo.innerHTML = `<div class="empty">Nenhum conjunto salvo ainda. Crie um ou use "Salvar como conjunto" nos jogos de um bolão.</div>`;
    return;
  }
  const porLoteria = {};
  conjuntosCache.forEach(c => { (porLoteria[c.loteria] ||= []).push(c); });

  alvo.innerHTML = Object.entries(porLoteria).map(([loteria, lista]) => {
    const cor = LOTERIAS_CORES[loteria] || LOTERIAS_CORES['outro'];
    return `
      <div class="grupo">
        <div class="grupo-titulo" style="background:${cor.cor};color:${cor.corTexto}">
          ${escapeHtmlAdmin(LOTERIA_LABEL[loteria] || loteria)}
        </div>
        ${lista.map(c => `
          <div class="card">
            <div><strong>${escapeHtmlAdmin(c.nome)}</strong></div>
            <div class="muted">${c.total_jogos} jogo(s) · ${ESTRATEGIA_LABEL[c.estrategia.tipo] || c.estrategia.tipo}</div>
            ${c.estrategia.descricao ? `<div class="muted">${escapeHtmlAdmin(c.estrategia.descricao)}</div>` : ''}
            <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">
              <button class="btn btn-sm" onclick="abrirFormConjunto('${c.id}')">✏️ Editar</button>
              <button class="btn btn-sm" onclick="duplicarConjunto('${c.id}')">📋 Duplicar</button>
              <button class="btn btn-sm" onclick="arquivarConjunto('${c.id}')">🗑️ Arquivar</button>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }).join('');
}

// Rótulos dos tipos de estratégia — os mesmos textos do <select> do modal
// 🎱 Jogos, para o organizador ler a mesma coisa nos dois lugares.
const ESTRATEGIA_LABEL = {
  SIMPLES: 'Jogos avulsos (sem técnica)',
  SURPRESINHA: 'Surpresinha',
  DESDOBRAMENTO: 'Desdobramento',
  FECHAMENTO: 'Fechamento',
};

async function abrirFormConjunto(id = null) {
  let conjunto = null;
  if (id) {
    const res = await api.get(`/conjuntos/${id}`);
    if (res.error) { toast('Erro ao carregar conjunto: ' + res.error.message, true); return; }
    conjunto = res.data.conjunto;
  }
  const jogosTexto = (conjunto?.jogos || []).map(j => j.dezenas.join(' ')).join('\n');

  document.getElementById('modal-conjunto-content').innerHTML = `
    <div class="modal-title">${conjunto ? 'Editar conjunto' : 'Novo conjunto'}</div>
    <input type="hidden" id="cj-id" value="${conjunto?.id || ''}">
    <div class="form-group">
      <label class="form-label">Nome</label>
      <input class="form-control" id="cj-nome" placeholder="Ex: Fechamento 20 em 6" value="${conjunto ? escapeHtmlAdmin(conjunto.nome) : ''}">
    </div>
    <div class="form-group">
      <label class="form-label">Loteria</label>
      <select class="form-control" id="cj-loteria" onchange="revalidarJogosConjunto()">
        ${Object.keys(LOTERIA_LABEL).map(k => `
          <option value="${k}" ${conjunto?.loteria === k ? 'selected' : ''}>${LOTERIA_LABEL[k]}</option>
        `).join('')}
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Estratégia</label>
      <select class="form-control" id="cj-estrategia-tipo">
        ${Object.entries(ESTRATEGIA_LABEL).map(([k, label]) => `
          <option value="${k}" ${(conjunto?.estrategia.tipo || 'SIMPLES') === k ? 'selected' : ''}>${label}</option>
        `).join('')}
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Dezenas-base (opcional)</label>
      <input class="form-control" id="cj-dezenas-base" placeholder="Ex: 1 4 7 12 15 20" value="${(conjunto?.estrategia.dezenas_base || []).join(' ')}">
    </div>
    <div class="form-group">
      <label class="form-label">Descrição da estratégia (opcional)</label>
      <input class="form-control" id="cj-estrategia-desc" placeholder="Ex: Fechamento 20 dezenas em 6" value="${conjunto?.estrategia.descricao ? escapeHtmlAdmin(conjunto.estrategia.descricao) : ''}">
    </div>
    <div class="form-group">
      <label class="form-label">Observação (opcional)</label>
      <input class="form-control" id="cj-observacao" value="${conjunto?.observacao ? escapeHtmlAdmin(conjunto.observacao) : ''}">
    </div>
    <div class="form-group">
      <label class="form-label">Jogos — um por linha</label>
      <textarea class="form-control" id="cj-jogos" rows="10" oninput="revalidarJogosConjunto()"
        placeholder="03 07 15 22 41&#10;01 02 03 04 05">${escapeHtmlAdmin(jogosTexto)}</textarea>
      <div class="muted" id="cj-jogos-status"></div>
    </div>
    <button class="btn btn-primary btn-block" onclick="salvarConjunto()">Salvar conjunto</button>
    <div style="height:10px"></div>
    <button class="btn btn-block" style="background:var(--border);color:var(--muted)" onclick="closeModal('modal-conjunto')">Cancelar</button>
  `;
  openModal('modal-conjunto');
  revalidarJogosConjunto();
}

// Parseia o textarea e valida contra a loteria escolhida, usando a mesma
// regra do servidor (LOTERIAS_CORES não serve aqui: precisa das regras de
// dezenas, espelhadas de worker/src/lib/loterias.js em LOTERIAS_REGRAS).
function lerJogosConjunto() {
  const texto = document.getElementById('cj-jogos').value;
  const loteria = document.getElementById('cj-loteria').value;
  const linhas = texto.split('\n');
  const jogos = [];
  const erros = [];
  linhas.forEach((linha, i) => {
    const limpa = linha.trim();
    if (!limpa) return;
    const dezenas = limpa.split(/[\s,;]+/).filter(Boolean).map(p => parseInt(p, 10));
    const erro = erroJogoAdmin(loteria, dezenas);
    if (erro) erros.push(`Linha ${i + 1}: ${erro}`);
    else jogos.push(dezenas);
  });
  return { jogos, erros };
}

function revalidarJogosConjunto() {
  const { jogos, erros } = lerJogosConjunto();
  const status = document.getElementById('cj-jogos-status');
  if (!status) return;
  status.innerHTML = erros.length
    ? `<span style="color:var(--red)">${escapeHtmlAdmin(erros.join(' | '))}</span>`
    : `${jogos.length} jogo(s) válido(s).`;
}

async function salvarConjunto() {
  const id = document.getElementById('cj-id').value;
  const { jogos, erros } = lerJogosConjunto();
  if (erros.length) { toast('Corrija os jogos antes de salvar.', true); return; }
  if (!jogos.length) { toast('Informe ao menos um jogo.', true); return; }

  const dezenasBase = document.getElementById('cj-dezenas-base').value
    .split(/[\s,;]+/).filter(Boolean).map(p => parseInt(p, 10)).filter(n => !Number.isNaN(n));

  const corpo = {
    nome: document.getElementById('cj-nome').value.trim(),
    loteria: document.getElementById('cj-loteria').value,
    estrategia: {
      tipo: document.getElementById('cj-estrategia-tipo').value,
      dezenas_base: dezenasBase.length ? dezenasBase : null,
      descricao: document.getElementById('cj-estrategia-desc').value.trim() || null,
    },
    observacao: document.getElementById('cj-observacao').value.trim() || null,
    jogos,
  };

  const res = id ? await api.put(`/conjuntos/${id}`, corpo) : await api.post('/conjuntos', corpo);
  if (res.error) { toast('Erro ao salvar: ' + res.error.message, true); return; }
  closeModal('modal-conjunto');
  toast(id ? 'Conjunto atualizado.' : 'Conjunto criado.');
  await carregarConjuntos();
}

async function duplicarConjunto(id) {
  const res = await api.get(`/conjuntos/${id}`);
  if (res.error) { toast('Erro ao carregar conjunto: ' + res.error.message, true); return; }
  const c = res.data.conjunto;
  const novo = await api.post('/conjuntos', {
    nome: `${c.nome} (cópia)`,
    loteria: c.loteria,
    estrategia: c.estrategia,
    observacao: c.observacao,
    jogos: c.jogos.map(j => j.dezenas),
  });
  if (novo.error) { toast('Erro ao duplicar: ' + novo.error.message, true); return; }
  toast('Conjunto duplicado.');
  await carregarConjuntos();
}

async function arquivarConjunto(id) {
  const c = conjuntosCache.find(x => x.id === id);
  if (!confirm(`Arquivar "${c?.nome || 'este conjunto'}"? Ele sai das listas e do seletor, mas não é apagado.`)) return;
  const res = await api.delete(`/conjuntos/${id}`);
  if (res.error) { toast('Erro ao arquivar: ' + res.error.message, true); return; }
  toast('Conjunto arquivado.');
  await carregarConjuntos();
}
```

Antes de escrever, conferir no arquivo os nomes reais de: `api.get/post/put/delete` (e se `api.delete` existe — se não existir, acrescentar seguindo o padrão dos outros), `toast`, `openModal`, `closeModal`, `escapeHtmlAdmin`, `LOTERIA_LABEL`, `LOTERIAS_CORES` e as classes `empty`, `card`, `grupo`, `grupo-titulo`. Usar os nomes que existem; não criar sinônimos.

- [ ] **Step 4: Acrescentar `LOTERIAS_REGRAS` e `erroJogoAdmin`**

O admin hoje só tem as cores espelhadas (`LOTERIAS_CORES`). A validação por dezenas precisa das regras. Acrescentar ao bloco, com o aviso de espelhamento que o arquivo já usa para as cores:

```js
// Espelho de worker/src/lib/loterias.js — regras de dezenas. Mesma
// duplicação pequena e intencional de LOTERIAS_CORES: este HTML é bundle
// estático sem import compartilhado com o Worker. Qualquer mudança lá
// precisa ser replicada aqui. O servidor revalida de todo jeito; isto é só
// para o organizador ver o erro antes de salvar.
const LOTERIAS_REGRAS = {
  'mega-sena': { dezenasMin: 6, dezenasMax: 15, faixaMin: 1, faixaMax: 60 },
  'lotofacil': { dezenasMin: 15, dezenasMax: 20, faixaMin: 1, faixaMax: 25 },
  'quina': { dezenasMin: 5, dezenasMax: 15, faixaMin: 1, faixaMax: 80 },
  'lotomania': { dezenasMin: 50, dezenasMax: 50, faixaMin: 0, faixaMax: 99 },
  'dupla-sena': { dezenasMin: 6, dezenasMax: 15, faixaMin: 1, faixaMax: 50 },
  'timemania': { dezenasMin: 10, dezenasMax: 10, faixaMin: 1, faixaMax: 80 },
  'outro': { dezenasMin: null, dezenasMax: null, faixaMin: null, faixaMax: null },
};

function erroJogoAdmin(loteria, dezenas) {
  if (!dezenas.length) return 'Jogo vazio.';
  if (dezenas.some(d => !Number.isInteger(d))) return 'Dezena inválida (use só números inteiros).';
  if (new Set(dezenas).size !== dezenas.length) return 'Dezena repetida no mesmo jogo.';
  const r = LOTERIAS_REGRAS[loteria] || LOTERIAS_REGRAS['outro'];
  if (r.dezenasMin != null && dezenas.length < r.dezenasMin) return `Mínimo de ${r.dezenasMin} dezenas.`;
  if (r.dezenasMax != null && dezenas.length > r.dezenasMax) return `Máximo de ${r.dezenasMax} dezenas.`;
  if (r.faixaMin != null) {
    const fora = dezenas.find(d => d < r.faixaMin || d > r.faixaMax);
    if (fora != null) return `Dezena ${fora} fora da faixa (${r.faixaMin}–${r.faixaMax}).`;
  }
  return null;
}
```

Acrescentar também, em `worker/src/lib/loterias.js`, uma linha no comentário do topo citando `LOTERIAS_REGRAS` em `public/index.html` junto da menção que já existe a `LOTERIAS_CORES`, para que quem mexer nas regras saiba dos dois espelhos.

- [ ] **Step 5: Carregar a lista ao abrir a página**

Em `goPage(name)`, onde as outras páginas disparam seu carregamento, acrescentar o caso de `conjuntos` chamando `carregarConjuntos()`. Seguir exatamente o padrão das páginas vizinhas (se elas usam um `switch`, acrescentar um `case`; se usam um mapa, acrescentar a chave).

- [ ] **Step 6: Verificar à mão**

Rodar: `rtk npm run dev`

Na tela aberta por `wrangler dev`:

1. Bolões → 🎲 Conjuntos → a página abre vazia, com a mensagem de lista vazia.
2. + Novo conjunto → nome `Teste quina`, loteria Quina, colar duas linhas (`03 07 15 22 41` e `01 02 03 04 05`) → o status mostra "2 jogo(s) válido(s)" → Salvar → o conjunto aparece na lista com "2 jogo(s)".
3. Abrir o formulário de novo conjunto, colar `1 2 3` com Quina escolhida → o status mostra o erro de mínimo de 5 dezenas e Salvar recusa.
4. Trocar a loteria para Mega-Sena com `03 07 15 22 41` colado → o status passa a apontar o erro de mínimo de 6 dezenas.
5. Criar `Teste quina` de novo → aparece o toast com a mensagem de nome já existente.
6. Editar o conjunto, trocar os jogos por uma linha só, salvar, reabrir → só a linha nova está lá.
7. 📋 Duplicar → surge `Teste quina (cópia)`.
8. 🗑️ Arquivar → confirmação aparece, o conjunto sai da lista.

- [ ] **Step 7: Commit**

```bash
rtk git add worker/public/index.html worker/src/lib/loterias.js
rtk git commit -m "feat: tela de conjuntos de jogos no admin"
```

---

### Task 7: Seletor de conjuntos na criação do bolão

**Files:**
- Modify: `worker/public/index.html` (campo no modal de novo bolão; funções no bloco de conjuntos; `criarBolao()`)

**Interfaces:**
- Consumes: `conjuntosCache` e `carregarConjuntos()` da Task 6; o endpoint da Task 5.
- Produces:
  - `atualizarSeletorConjuntos(prefixo)` — redesenha as opções conforme a loteria escolhida.
  - `conjuntosEscolhidos(prefixo) → string[]` — ids marcados, na ordem de marcação.
  - `aplicarConjuntosAoBolao(bolaoId, ids) → Promise<boolean>` — chama o endpoint, trata o 409 perguntando ao organizador, devolve se gravou.

- [ ] **Step 1: Acrescentar o campo no modal de novo bolão**

Em `worker/public/index.html`, logo depois do `form-group` de "Jogos do Bolão" (`nb-jogos-descricao`):

```html
<div class="form-group">
  <label class="form-label">Conjuntos de jogos (opcional — marque um ou mais)</label>
  <div id="nb-conjuntos"></div>
</div>
```

- [ ] **Step 2: Desenhar o seletor e ler a escolha**

No bloco de conjuntos:

```js
// A ordem de marcação é a ordem em que os jogos entram no bolão, então é
// guardada à parte: a ordem do DOM não diz em que sequência o organizador
// marcou as caixas.
const ordemConjuntosMarcados = { nb: [] };

function atualizarSeletorConjuntos(prefixo = 'nb') {
  const alvo = document.getElementById(`${prefixo}-conjuntos`);
  if (!alvo) return;
  const loteria = document.getElementById(`${prefixo}-loteria`).value;
  ordemConjuntosMarcados[prefixo] = [];

  const disponiveis = conjuntosCache.filter(c => c.loteria === loteria && !c.arquivado_em);
  if (!disponiveis.length) {
    alvo.innerHTML = `<div class="muted">Nenhum conjunto salvo para essa loteria.</div>`;
    return;
  }
  alvo.innerHTML = disponiveis.map(c => `
    <label style="display:flex;gap:8px;align-items:center;padding:4px 0">
      <input type="checkbox" value="${c.id}" data-prefixo="${prefixo}" onchange="marcarConjunto(this)">
      <span>${escapeHtmlAdmin(c.nome)} — ${c.total_jogos} jogo(s)</span>
    </label>
  `).join('');
}

function marcarConjunto(input) {
  const prefixo = input.dataset.prefixo;
  const lista = ordemConjuntosMarcados[prefixo] ||= [];
  const i = lista.indexOf(input.value);
  if (input.checked && i === -1) lista.push(input.value);
  if (!input.checked && i !== -1) lista.splice(i, 1);
}

function conjuntosEscolhidos(prefixo = 'nb') {
  return [...(ordemConjuntosMarcados[prefixo] || [])];
}
```

Ligar `atualizarSeletorConjuntos('nb')` ao `onchange` do `<select id="nb-loteria">`, junto da chamada de `toggleNomeEspecial('nb')` que já está lá, e também ao abrir o modal de novo bolão (no mesmo lugar que hoje zera `replicarOrigemId`), depois de garantir que `conjuntosCache` está carregado:

```js
async function prepararSeletorConjuntos(prefixo = 'nb') {
  if (!conjuntosCache.length) await carregarConjuntos();
  atualizarSeletorConjuntos(prefixo);
}
```

- [ ] **Step 3: Aplicar os conjuntos ao criar o bolão**

No bloco de conjuntos:

```js
// Chama o endpoint e, no 409, pergunta o que fazer com os jogos repetidos.
// O bolão já existe quando isto roda, então nenhuma resposta do organizador
// desfaz trabalho: ele decide e a gravação acontece em seguida.
async function aplicarConjuntosAoBolao(bolaoId, ids) {
  if (!ids.length) return true;

  let res = await api.post(`/boloes/${bolaoId}/jogos/conjuntos`, { conjunto_ids: ids });
  if (res.status === 409 && res.data?.duplicados) {
    const lista = res.data.duplicados
      .map(d => `• ${d.dezenas.join(' ')} (${d.vezes}×, em ${d.conjuntos.join(' e ')})`)
      .join('\n');
    const remover = confirm(
      `${res.data.duplicados.length} jogo(s) repetido(s) entre os conjuntos:\n\n${lista}\n\n` +
      `OK remove os repetidos. Cancelar mantém todos como estão.`
    );
    res = await api.post(`/boloes/${bolaoId}/jogos/conjuntos`, {
      conjunto_ids: ids, duplicados: remover ? 'remover' : 'manter',
    });
  }
  if (res.error) { toast('Erro ao aplicar os conjuntos: ' + res.error.message, true); return false; }
  toast(`${res.data.total} jogo(s) gravado(s) no bolão.`);
  return true;
}
```

Conferir como o helper `api` expõe o status da resposta. Se ele não devolve `status`, ajustar a condição para o que ele devolve em erro (por exemplo `res.error?.status === 409` ou o corpo em `res.error.data`) — **não** mudar o helper para isto. Se nenhuma das duas informações chegar, a alternativa é o endpoint devolver `200` com `{ ok: false, duplicados }`; nesse caso ajustar também o teste da Task 5 e o comentário da rota, para servidor e cliente contarem a mesma história.

- [ ] **Step 4: Chamar na criação do bolão**

Em `criarBolao()`, logo depois da linha que trata `replicarOrigemId`:

```js
  const idsConjuntos = conjuntosEscolhidos('nb');
  if (idsConjuntos.length) await aplicarConjuntosAoBolao(novoBolao.id, idsConjuntos);
```

E, na limpeza do formulário (a linha que zera os campos `nb-*`), acrescentar o reset da escolha:

```js
  ordemConjuntosMarcados.nb = [];
  atualizarSeletorConjuntos('nb');
```

**Atenção ao fluxo Replicar:** `replicarBolao()` já aciona `copiarJogosEstrategia()`, que grava os jogos do bolão de origem. Se o organizador replicar e também marcar conjuntos, o endpoint de conjuntos roda depois e substitui tudo. Isso é coerente com "aplicar substitui a lista inteira", mas é surpresa. Em `replicarBolao()`, depois de `openModal('modal-novo-bolao')`, acrescentar `prepararSeletorConjuntos('nb')` e trocar o `toast` existente por:

```js
  toast('Dados carregados — ajuste o que precisar. Se marcar um conjunto, ele substitui os jogos replicados.');
```

- [ ] **Step 5: Verificar à mão**

Rodar: `rtk npm run dev`

1. Criar dois conjuntos de Quina: `Conjunto A` com `03 07 15 22 41`, `Conjunto B` com `03 07 15 22 41` e `01 02 03 04 05` (o primeiro jogo repetido de propósito).
2. Novo bolão, loteria Quina → os dois conjuntos aparecem com a contagem.
3. Trocar a loteria para Mega-Sena → a lista passa a mostrar a mensagem de nenhum conjunto, e nada fica marcado.
4. Voltar para Quina, marcar B e depois A, criar o bolão → aparece a caixa de repetidos citando `03 07 15 22 41` em `Conjunto B e Conjunto A`.
5. Clicar OK → abrir 🎱 Jogos do bolão → 3 jogos, começando pelos de B.
6. Repetir, agora clicando Cancelar → 4 jogos, com o repetido duas vezes.
7. Criar um bolão sem marcar conjunto nenhum → nada muda em relação a hoje, nenhuma chamada extra.

- [ ] **Step 6: Commit**

```bash
rtk git add worker/public/index.html
rtk git commit -m "feat: seletor de conjuntos na criacao do bolao"
```

---

### Task 8: Conjuntos no modal de jogos do bolão, e documentação

**Files:**
- Modify: `worker/public/index.html` (dois botões no modal 🎱 Jogos, e as funções no bloco de conjuntos)
- Create: `docs/funcionalidade-conjuntos-jogos.md`
- Modify: `docs/checklist-deploy.md` (uma linha na seção de backup)

**Interfaces:**
- Consumes: tudo das Tasks 4, 5, 6 e 7; as variáveis `jgBolao` e as funções do modal de jogos que já existem.
- Produces: `inserirDeConjunto(bolaoId)` e `salvarJogosComoConjunto(bolaoId)`.

- [ ] **Step 1: Acrescentar os botões no modal de jogos**

Em `abrirJogos()`, na área de ações do modal (junto dos botões que já existem para salvar os jogos), acrescentar ao HTML gerado:

```html
      <button class="btn btn-sm" onclick="inserirDeConjunto('${b.id}')">🎲 Inserir de um conjunto</button>
      <button class="btn btn-sm" onclick="salvarJogosComoConjunto('${b.id}')">💾 Salvar como conjunto</button>
```

- [ ] **Step 2: Escrever as duas funções**

No bloco de conjuntos:

```js
// Reaproveita o mesmo endpoint da criação do bolão. Substitui a lista de
// jogos atual — igual ao que "colar e salvar" já faz — então o aviso vem
// antes, quando o bolão já tem jogos.
async function inserirDeConjunto(bolaoId) {
  if (!conjuntosCache.length) await carregarConjuntos();
  const b = allBoloes.find(x => x.id === bolaoId);
  const disponiveis = conjuntosCache.filter(c => c.loteria === b?.loteria && !c.arquivado_em);
  if (!disponiveis.length) { toast('Nenhum conjunto salvo para essa loteria.', true); return; }

  const opcoes = disponiveis.map((c, i) => `${i + 1}. ${c.nome} (${c.total_jogos} jogo(s))`).join('\n');
  const resposta = prompt(
    `Conjuntos disponíveis:\n\n${opcoes}\n\n` +
    `Digite os números na ordem desejada, separados por vírgula (ex: 2,1).\n` +
    `ATENÇÃO: isto substitui todos os jogos atuais do bolão.`
  );
  if (!resposta) return;

  const ids = resposta.split(/[\s,;]+/).filter(Boolean)
    .map(n => disponiveis[parseInt(n, 10) - 1]?.id).filter(Boolean);
  if (!ids.length) { toast('Nenhum conjunto reconhecido.', true); return; }

  if (await aplicarConjuntosAoBolao(bolaoId, ids)) {
    closeModal('modal-jogos');
    await abrirJogos(bolaoId);
  }
}

// Grava o que está na tela como conjunto novo. O comprovante não vai: é da
// aposta registrada na lotérica, não do conjunto.
async function salvarJogosComoConjunto(bolaoId) {
  const b = allBoloes.find(x => x.id === bolaoId);
  const jogosRes = await api.get(`/boloes/${bolaoId}/jogos`);
  const jogos = (jogosRes.data?.jogos || []).map(j => j.dezenas);
  if (!jogos.length) { toast('Este bolão não tem jogos para salvar.', true); return; }

  const nome = prompt('Nome do conjunto:', `${LOTERIA_LABEL[b.loteria] || b.loteria} — concurso ${b.concurso || ''}`.trim());
  if (!nome) return;

  const dezenasBase = document.getElementById('jg-dezenas-base')?.value
    .split(/[\s,;]+/).filter(Boolean).map(p => parseInt(p, 10)).filter(n => !Number.isNaN(n)) || [];

  const res = await api.post('/conjuntos', {
    nome: nome.trim(),
    loteria: b.loteria,
    estrategia: {
      tipo: document.getElementById('jg-estrategia-tipo')?.value || 'SIMPLES',
      dezenas_base: dezenasBase.length ? dezenasBase : null,
      descricao: document.getElementById('jg-estrategia-desc')?.value.trim() || null,
    },
    jogos,
  });
  if (res.error) { toast('Erro ao salvar o conjunto: ' + res.error.message, true); return; }
  conjuntosCache = [];
  toast(`Conjunto "${nome.trim()}" salvo com ${jogos.length} jogo(s).`);
}
```

O `prompt` numerado é deliberado: o modal de jogos é montado por template de string e enfiar um seletor de múltipla escolha ali exigiria mais estado do que a funcionalidade merece neste momento. A tela própria da Task 6 é onde o seletor confortável vive.

- [ ] **Step 3: Verificar à mão**

Rodar: `rtk npm run dev`

1. Abrir 🎱 Jogos de um bolão de Quina que tenha jogos → 💾 Salvar como conjunto → aceitar o nome sugerido → toast de confirmação → a página Conjuntos mostra o conjunto novo com os mesmos jogos.
2. No mesmo modal, 🎲 Inserir de um conjunto → escolher `1` → os jogos do bolão passam a ser os do conjunto, e o modal reabre já atualizado.
3. Conferir que o número do comprovante do bolão continua lá depois de inserir de um conjunto.
4. Abrir a página pública `/jogos_e_resultado/<codigo>` do bolão → os jogos aparecem, nenhum nome de conjunto aparece.

- [ ] **Step 4: Escrever a documentação da funcionalidade**

Criar `docs/funcionalidade-conjuntos-jogos.md`, seguindo a forma de `docs/funcionalidade-jogos-resultado-sorteio.md`, cobrindo:

- para que serve e qual problema resolve (os jogos só existiam dentro de um bolão);
- o modelo de dados das duas tabelas, com as colunas;
- as rotas, com corpo e respostas, inclusive o 409 de repetidos;
- a regra de resolução da estratégia (tipo único vs. tipos divergentes) e a de dezenas-base só com um conjunto;
- que aplicar substitui a lista de jogos inteira;
- que o comprovante nunca entra nem sai de um conjunto;
- que arquivar não apaga, e que não existe exclusão definitiva;
- os dois espelhos em `public/index.html` (`LOTERIAS_CORES` e `LOTERIAS_REGRAS`) e o aviso de replicar mudanças;
- o que ficou de fora e por quê (rastreio bolão ↔ conjunto; modo "acrescentar" em vez de substituir).

- [ ] **Step 5: Acrescentar a linha no checklist de deploy**

Em `docs/checklist-deploy.md`, na seção de backup obrigatório, acrescentar:

```markdown
- A migração `0010_conjuntos_jogos.sql` é aditiva (só `CREATE TABLE`/`CREATE INDEX`), então um `wrangler rollback` do Worker é seguro: as tabelas novas ficam ociosas até o Worker voltar. Mesmo assim, backup antes de aplicar.
```

- [ ] **Step 6: Rodar a suíte inteira**

Rodar: `rtk npm test`
Esperado: tudo passando — o admin não tem teste automatizado, mas nada do back-end pode ter regredido.

- [ ] **Step 7: Commit**

```bash
rtk git add worker/public/index.html docs/funcionalidade-conjuntos-jogos.md docs/checklist-deploy.md
rtk git commit -m "feat: conjuntos no modal de jogos do bolao e documentacao"
```

---

## Verificação final, antes do pull request

- [ ] `rtk npm test` — suíte inteira passando (os 82 anteriores mais cerca de 61 novos).
- [ ] `rtk npm audit --omit=dev` — sem vulnerabilidade em dependência de produção.
- [ ] `rtk git status --short` — nada de `worker/backups/` nem arquivo de token versionado.
- [ ] `rtk git diff main --stat` — nenhum arquivo fora do previsto neste plano.
- [ ] Repositório é público: reler o diff procurando telefone, valor ou nome real em teste, fixture ou documentação.
- [ ] Publicar em staging antes de produção, conforme `docs/checklist-deploy.md`, e aplicar a migração lá primeiro.
- [ ] `rtk npm run db:backup:prod` antes de aplicar a migração em produção.
