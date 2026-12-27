# Conjunto vira a aposta registrada — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O conjunto de jogos passa a representar uma aposta real — jogos, estratégia e comprovante juntos —, um bolão passa a aceitar vários comprovantes, entra o tipo "Bolão de terceiros", e jogos repetidos passam a ser detectados também no cadastro.

**Architecture:** Três migrações (duas aditivas, uma que recria tabelas para alterar `CHECK`), uma tabela nova `bolao_apostas` gravada no mesmo `env.DB.batch()` que já grava os jogos, e a detecção de repetidos extraída de `planAplicarConjuntos` para uma função pura reusada por três rotas. O comprovante antigo de `bolao_estrategias` vira legado: ainda e exibido enquanto o bolao nao tem apostas novas, mas e zerado assim que os jogos sao trocados, para nunca atestar jogos que nao sao mais os dele.

**Tech Stack:** Cloudflare Workers, D1 (SQLite), Vitest 4 com `@cloudflare/vitest-plugin` (D1 real do Miniflare), HTML/JS sem framework em `worker/public/`.

**Spec:** `docs/superpowers/specs/2026-12-23-conjuntos-como-aposta-design.md`

## Global Constraints

- **O repositório é público.** Nenhum telefone, valor ou nome real em código, teste, fixture, comentário ou documentação. Telefones de teste seguem `5584900000001`.
- **A página pública nunca expõe** telefone, nome de participante, valor de participação, **nem nome ou id de conjunto**. Há teste automatizado protegendo isso; ele é estendido na Task 7, nunca afrouxado.
- **O servidor nunca confia no cliente:** toda validação feita na tela é refeita na rota.
- Rodar os testes com `npx vitest run` de dentro de `worker/`. **Não existe** script `vitest` no `package.json` — `npm run vitest` falha.
- O `worker/node_modules` desta cópia estava desatualizado e sem `vitest` (instalação anterior ao `package.json` atual). Resolvido com `npm ci` em `worker/` durante a Task 1; se `npx vitest` voltar a falhar com `ERR_MODULE_NOT_FOUND`, rode `npm ci` de novo em vez de improvisar com o `node_modules` de outro worktree.
- Suíte na base deste plano: **150 testes passando**. Nenhuma task pode deixá-la vermelha.
- Padrão `plan*` de `src/lib/negocio.js`: função pura decide, chamador executa.
- Handlers recebem `(env, request, params)` e devolvem `Response`; erros são `ApiError(status, msg)`.
- Todo o HTML/JS novo no admin fica **dentro** do bloco delimitado `CONJUNTOS DE JOGOS (início)` / `(fim)` em `worker/public/index.html`, quando pertencer a essa funcionalidade.
- Commits frequentes, um por passo de commit descrito nas tasks.
- O tipo novo é `TERCEIROS` no banco e na API; o rótulo na tela é **Bolão de terceiros**.

---

### Task 1: Migrações de schema

**Files:**
- Create: `worker/migrations/0011_conjunto_comprovante.sql`
- Create: `worker/migrations/0012_estrategia_terceiros.sql`
- Create: `worker/migrations/0013_bolao_apostas.sql`
- Test: `worker/test/conjuntos-aposta-schema.test.js`

**Interfaces:**
- Consumes: nada (primeira task).
- Produz: as colunas `conjuntos_jogos.comprovante_numero|comprovante_data|comprovante_horario`; o valor `'TERCEIROS'` aceito em `conjuntos_jogos.estrategia_tipo` e `bolao_estrategias.tipo`; a tabela `bolao_apostas(id, bolao_id, ordem, comprovante_numero, comprovante_data, comprovante_horario, criado_em)`.

- [ ] **Step 1: Escrever o teste que falha**

Crie `worker/test/conjuntos-aposta-schema.test.js`. O `beforeEach` global de `worker/test/apply-migrations.js` já aplica todas as migrações, então os três primeiros testes rodam contra o schema final. O quarto precisa reaplicar parcialmente — leia o comentário dele com atenção.

```js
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
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd worker && npx vitest run test/conjuntos-aposta-schema.test.js`
Expected: FAIL — `no such column: comprovante_numero` no primeiro teste.

Se `applyD1Migrations` com uma lista parcial não funcionar neste ambiente, **não desative o quarto teste**: ele cobre o único risco de perda de dados da entrega. Reporte como BLOCKED com o erro exato.

- [ ] **Step 3: Escrever a 0011**

`worker/migrations/0011_conjunto_comprovante.sql`:

```sql
-- O conjunto de jogos passa a representar uma aposta real feita na lotérica:
-- jogos, estratégia e comprovante juntos (ver
-- docs/superpowers/specs/2026-12-23-conjuntos-como-aposta-design.md, seção 3.1).
--
-- Mesmos nomes, tipos e formatos das colunas de bolao_estrategias (migrações
-- 0006 e 0007), para o serializador e a tela reaproveitarem o que já existe.
-- Os três são opcionais: um conjunto sem comprovante continua válido.
--
-- Migração aditiva: só ADD COLUMN. Precisa vir ANTES da 0012, que recria a
-- tabela com um INSERT ... SELECT — na ordem inversa, as colunas novas se
-- perderiam.
ALTER TABLE conjuntos_jogos ADD COLUMN comprovante_numero  TEXT;
ALTER TABLE conjuntos_jogos ADD COLUMN comprovante_data    TEXT;  -- 'YYYY-MM-DD'
ALTER TABLE conjuntos_jogos ADD COLUMN comprovante_horario TEXT;  -- 'HH:MM'
```

- [ ] **Step 4: Escrever a 0012**

`worker/migrations/0012_estrategia_terceiros.sql`. Copie a lista de colunas de `conjuntos_jogos` **exatamente** como ela fica depois da 0011, e a de `bolao_estrategias` como ficou depois da 0007 — o `INSERT ... SELECT` sem lista de colunas depende da ordem.

```sql
-- Acrescenta TERCEIROS ("Bolão de terceiros") como tipo de estratégia válido:
-- o organizador entra num bolão de outra pessoa, não há estratégia a declarar
-- nem dezenas-base a informar (ver spec de 2026-12-23, seção 3.2).
--
-- O SQLite não altera um CHECK no lugar — recria cada tabela pelo padrão já
-- usado na migração 0005 (tabela _new, copia, dropa, renomeia).
--
-- ATENÇÃO: conjunto_jogos_itens referencia conjuntos_jogos com
-- ON DELETE CASCADE, e o D1 aplica migrações com as foreign keys LIGADAS:
-- o DROP TABLE abaixo apaga os itens de todos os conjuntos. PRAGMA
-- defer_foreign_keys não evita isso (adia a checagem, não a cascata). Por
-- isso os itens são copiados para uma tabela auxiliar, sem foreign key, antes
-- do DROP e devolvidos depois do RENAME. O teste "a recriação das tabelas não
-- perde conjuntos nem seus jogos" (test/conjuntos-aposta-schema.test.js)
-- existe exatamente para provar isso a cada execução da suíte.

CREATE TABLE conjuntos_jogos_new (
  id            TEXT PRIMARY KEY,
  nome          TEXT NOT NULL,
  loteria       TEXT NOT NULL,
  estrategia_tipo         TEXT NOT NULL DEFAULT 'SIMPLES'
                            CHECK (estrategia_tipo IN ('SIMPLES','DESDOBRAMENTO','FECHAMENTO','SURPRESINHA','TERCEIROS')),
  estrategia_dezenas_base TEXT,
  estrategia_descricao    TEXT,
  observacao    TEXT,
  arquivado_em  TEXT,
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT,
  comprovante_numero  TEXT,
  comprovante_data    TEXT,
  comprovante_horario TEXT
);
INSERT INTO conjuntos_jogos_new SELECT * FROM conjuntos_jogos;
CREATE TABLE conjunto_jogos_itens_bkp AS SELECT * FROM conjunto_jogos_itens;
DROP TABLE conjuntos_jogos;
ALTER TABLE conjuntos_jogos_new RENAME TO conjuntos_jogos;
CREATE UNIQUE INDEX idx_conjuntos_nome ON conjuntos_jogos(loteria, nome);
INSERT OR IGNORE INTO conjunto_jogos_itens SELECT * FROM conjunto_jogos_itens_bkp;
DROP TABLE conjunto_jogos_itens_bkp;

CREATE TABLE bolao_estrategias_new (
  bolao_id      TEXT PRIMARY KEY REFERENCES boloes(id) ON DELETE CASCADE,
  tipo          TEXT NOT NULL DEFAULT 'SIMPLES'
                   CHECK (tipo IN ('SIMPLES','DESDOBRAMENTO','FECHAMENTO','SURPRESINHA','TERCEIROS')),
  dezenas_base  TEXT,
  descricao     TEXT,
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT,
  comprovante_numero  TEXT,
  comprovante_horario TEXT,
  comprovante_data    TEXT
);
INSERT INTO bolao_estrategias_new SELECT * FROM bolao_estrategias;
DROP TABLE bolao_estrategias;
ALTER TABLE bolao_estrategias_new RENAME TO bolao_estrategias;
```

Confira contra o banco real antes de dar por pronto: `DROP TABLE` apaga os índices da tabela antiga, então todo índice que existia precisa ser recriado. `idx_conjuntos_nome` está acima; rode `PRAGMA index_list` (ou leia as migrações 0010 e 0004) e confirme que não há outro em `conjuntos_jogos` nem em `bolao_estrategias`.

- [ ] **Step 5: Escrever a 0013**

`worker/migrations/0013_bolao_apostas.sql`:

```sql
-- Um bolão pode reunir apostas feitas em momentos diferentes, cada uma com seu
-- comprovante (ver spec de 2026-12-23, seção 3.3). bolao_estrategias é uma
-- linha por bolão e guarda um comprovante só; esta tabela guarda vários.
--
-- Forma deliberadamente paralela à de `jogos` (id, bolao_id, ordem, criado_em):
-- aplicar conjuntos vira um mapeamento linha a linha.
--
-- SEM conjunto_id e SEM nome do conjunto, de propósito: é cópia, como os jogos
-- (o bolão é registro histórico), e o nome do conjunto é texto livre do
-- organizador que NUNCA pode chegar à página pública — não guardá-lo aqui é o
-- que torna o vazamento impossível, em vez de apenas improvável.
CREATE TABLE bolao_apostas (
  id                   TEXT PRIMARY KEY,
  bolao_id             TEXT NOT NULL REFERENCES boloes(id) ON DELETE CASCADE,
  ordem                INTEGER NOT NULL,
  comprovante_numero   TEXT,
  comprovante_data     TEXT,
  comprovante_horario  TEXT,
  criado_em            TEXT NOT NULL
);
CREATE INDEX idx_bolao_apostas_bolao ON bolao_apostas(bolao_id);
CREATE UNIQUE INDEX idx_bolao_apostas_ordem ON bolao_apostas(bolao_id, ordem);
```

- [ ] **Step 6: Rodar o teste e a suíte**

Run: `cd worker && npx vitest run`
Expected: PASS — os 4 testes novos e os 150 que já existiam.

- [ ] **Step 7: Commit**

```bash
git add worker/migrations/0011_conjunto_comprovante.sql worker/migrations/0012_estrategia_terceiros.sql worker/migrations/0013_bolao_apostas.sql worker/test/conjuntos-aposta-schema.test.js
git commit -m "feat: schema do conjunto como aposta (comprovante, TERCEIROS, bolao_apostas)"
```

---

### Task 2: `detectarRepetidos` — uma só definição de "repetido"

**Files:**
- Modify: `worker/src/lib/conjuntos.js` (bloco de detecção dentro de `planAplicarConjuntos`, hoje nas linhas 80-92)
- Test: `worker/test/conjuntos.test.js` (acrescentar um `describe`)

**Interfaces:**
- Consumes: `chaveJogo` e `normalizarDezenas`, já exportados do mesmo arquivo.
- Produz: `detectarRepetidos(jogos) -> [{ dezenas, vezes, linhas }]`, onde `dezenas` vem ordenada, `vezes` é a contagem total e `linhas` traz **todas** as posições 1-based. Usada pelas Tasks 5 e 6 e por `planAplicarConjuntos`.

Esta task é refatoração com comportamento preservado: `planAplicarConjuntos` continua devolvendo `duplicados` com o campo `conjuntos: [nomes]`, que a Task 6 e a tela já consomem.

- [ ] **Step 1: Escrever o teste que falha**

Acrescente ao final de `worker/test/conjuntos.test.js`:

```js
describe('detectarRepetidos', () => {
  it('devolve vazio quando não há repetidos', () => {
    expect(detectarRepetidos([[1, 2, 3, 4, 5], [10, 20, 30, 40, 50]])).toEqual([]);
  });

  it('ignora a ordem digitada — o jogo é o conjunto de dezenas', () => {
    const r = detectarRepetidos([[1, 2, 3, 4, 5], [5, 4, 3, 2, 1]]);
    expect(r).toHaveLength(1);
    expect(r[0].dezenas).toEqual([1, 2, 3, 4, 5]);
    expect(r[0].vezes).toBe(2);
  });

  it('reporta todas as linhas de cada repetição, 1-based', () => {
    const r = detectarRepetidos([
      [1, 2, 3, 4, 5],
      [10, 20, 30, 40, 50],
      [1, 2, 3, 4, 5],
      [11, 22, 33, 44, 55],
      [1, 2, 3, 4, 5],
    ]);
    expect(r).toHaveLength(1);
    expect(r[0].linhas).toEqual([1, 3, 5]);
    expect(r[0].vezes).toBe(3);
  });

  it('reporta mais de um jogo repetido', () => {
    const r = detectarRepetidos([[1, 2, 3, 4, 5], [10, 20, 30, 40, 50], [1, 2, 3, 4, 5], [10, 20, 30, 40, 50]]);
    expect(r).toHaveLength(2);
    expect(r.map(x => x.linhas)).toEqual([[1, 3], [2, 4]]);
  });

  it('aceita lista vazia', () => {
    expect(detectarRepetidos([])).toEqual([]);
  });
});
```

Acrescente `detectarRepetidos` ao `import` existente no topo do arquivo.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd worker && npx vitest run test/conjuntos.test.js`
Expected: FAIL — `detectarRepetidos is not a function`.

- [ ] **Step 3: Implementar e reusar em `planAplicarConjuntos`**

Em `worker/src/lib/conjuntos.js`, logo abaixo de `chaveJogo`:

```js
// Única definição de "jogo repetido" no sistema: usada pelo cadastro de jogos
// de um bolão, pelo cadastro de um conjunto e pela aplicação de conjuntos a um
// bolão. A chave é chaveJogo(dezenas) — a ordem digitada não importa.
//
// `linhas` guarda TODAS as ocorrências (1-based) para a mensagem poder dizer
// "linhas 2 e 7"; `vezes` é a contagem, igual a linhas.length.
export function detectarRepetidos(jogos) {
  const porChave = new Map();
  jogos.forEach((dezenas, i) => {
    const chave = chaveJogo(dezenas);
    const registro = porChave.get(chave);
    if (registro) {
      registro.vezes += 1;
      registro.linhas.push(i + 1);
    } else {
      porChave.set(chave, { dezenas: normalizarDezenas(dezenas), vezes: 1, linhas: [i + 1] });
    }
  });
  return [...porChave.values()].filter(r => r.vezes > 1);
}
```

Em `planAplicarConjuntos`, substitua o bloco que monta `porChave`/`repetidos` (hoje logo depois de `const sequencia = ...`) por uma chamada à função nova, enriquecida com a origem. **O formato de `duplicados` não muda**: os consumidores esperam `{ dezenas, vezes, conjuntos }`.

```js
  // Reusa a detecção comum e acrescenta de onde cada repetido veio — `linhas`
  // é a posição na sequência concatenada, que não quer dizer nada para quem
  // escolheu conjuntos, então vira `conjuntos`.
  const repetidos = detectarRepetidos(sequencia.map(item => item.dezenas)).map(r => {
    const origens = [];
    for (const linha of r.linhas) {
      const origem = sequencia[linha - 1].origem;
      if (!origens.includes(origem)) origens.push(origem);
    }
    return { dezenas: r.dezenas, vezes: r.vezes, conjuntos: origens };
  });
```

- [ ] **Step 4: Rodar a suíte inteira**

Run: `cd worker && npx vitest run`
Expected: PASS — os testes novos e, sobretudo, os que já cobriam o fluxo do 409 na aplicação de conjuntos. Se algum deles quebrar, o formato de `duplicados` mudou e precisa voltar ao que era.

- [ ] **Step 5: Commit**

```bash
git add worker/src/lib/conjuntos.js worker/test/conjuntos.test.js
git commit -m "refactor: extrai detectarRepetidos, uma so definicao de jogo repetido"
```

---

### Task 3: Tipo `TERCEIROS` no backend, com lista unificada

**Files:**
- Create: `worker/src/lib/estrategias.js`
- Modify: `worker/src/routes/conjuntos.js:10` (constante local `TIPOS_ESTRATEGIA`) e `lerCorpo`
- Modify: `worker/src/routes/jogos.js:31` (lista literal dentro de `putEstrategia`)
- Test: `worker/test/conjuntos-rotas.test.js` e `worker/test/conjuntos-aplicar.test.js`

**Interfaces:**
- Consumes: as migrações da Task 1.
- Produz: `TIPOS_ESTRATEGIA` (array) e `TIPO_SEM_DEZENAS_BASE` exportados de `worker/src/lib/estrategias.js`, usados pelas duas rotas e pela Task 4.

A lista de tipos está hoje **duplicada**: em `TIPOS_ESTRATEGIA` (`routes/conjuntos.js:10`) e como literal em `putEstrategia` (`routes/jogos.js:31`). Acrescentar `TERCEIROS` em um só lugar criaria um bug silencioso, então a unificação faz parte desta task.

- [ ] **Step 1: Escrever os testes que falham**

Em `worker/test/conjuntos-rotas.test.js`:

```js
  it('aceita o tipo TERCEIROS', async () => {
    const res = await conjuntos.criar(env, req({
      nome: 'Bolão do escritório', loteria: 'quina',
      estrategia: { tipo: 'TERCEIROS' },
      jogos: [[1, 2, 3, 4, 5]],
    }, { url: 'http://t/api/conjuntos' }));
    const { conjunto } = await res.json();
    expect(conjunto.estrategia.tipo).toBe('TERCEIROS');
  });

  it('descarta dezenas-base quando o tipo é TERCEIROS', async () => {
    const res = await conjuntos.criar(env, req({
      nome: 'Terceiros com base', loteria: 'quina',
      estrategia: { tipo: 'TERCEIROS', dezenas_base: [1, 2, 3, 4, 5, 6] },
      jogos: [[1, 2, 3, 4, 5]],
    }, { url: 'http://t/api/conjuntos' }));
    expect(res.status).toBe(200);
    const { conjunto } = await res.json();
    expect(conjunto.estrategia.dezenas_base).toBeNull();
  });
```

Em `worker/test/conjuntos-aplicar.test.js`:

```js
  it('putEstrategia aceita TERCEIROS e descarta dezenas-base', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const res = await putEstrategia(env, req({
      tipo: 'TERCEIROS', dezenas_base: [1, 2, 3],
    }, { method: 'PUT' }), bolaoId);
    expect(res.status).toBe(200);
    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.tipo).toBe('TERCEIROS');
    expect(estrategia.dezenas_base).toBeNull();
  });

  it('dois conjuntos TERCEIROS dão um bolão TERCEIROS', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const p = await criarConjunto({ nome: 'T1', jogos: [A], tipo: 'TERCEIROS' });
    const s = await criarConjunto({ nome: 'T2', jogos: [B], tipo: 'TERCEIROS' });
    await aplicarConjuntos(env, req({ conjunto_ids: [p, s] }), bolaoId);
    const { estrategia } = await (await getEstrategia(env, bolaoId)).json();
    expect(estrategia.tipo).toBe('TERCEIROS');
  });
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd worker && npx vitest run test/conjuntos-rotas.test.js test/conjuntos-aplicar.test.js`
Expected: FAIL — `Tipo de estratégia inválido.` (400) nos testes de `TERCEIROS`.

- [ ] **Step 3: Criar a constante compartilhada**

`worker/src/lib/estrategias.js`:

```js
// Tipos de estratégia de um bolão ou de um conjunto de jogos. Esta lista
// estava duplicada em routes/conjuntos.js e routes/jogos.js; acrescentar um
// tipo em só um dos dois aceitava o valor numa rota e o recusava na outra.
//
// O CHECK das tabelas conjuntos_jogos e bolao_estrategias precisa casar com
// esta lista (migrações 0005 e 0012) — mudar aqui sem migrar faz o INSERT
// falhar no banco em vez de responder 400.
export const TIPOS_ESTRATEGIA = ['SIMPLES', 'DESDOBRAMENTO', 'FECHAMENTO', 'SURPRESINHA', 'TERCEIROS'];

// Bolão de terceiros: o organizador entrou num bolão de outra pessoa. Não há
// estratégia própria a declarar nem dezenas-base a informar, e a tela nem
// oferece o campo — então o servidor descarta o valor em vez de recusar a
// requisição com um erro que o organizador não conseguiria explicar.
export const TIPO_SEM_DEZENAS_BASE = 'TERCEIROS';
```

- [ ] **Step 4: Usar nas duas rotas**

Em `worker/src/routes/conjuntos.js`: apague a constante local da linha 10, importe de `../lib/estrategias.js`, e em `lerCorpo` troque o cálculo de `dezenasBase` por:

```js
  const dezenasBase = tipo !== TIPO_SEM_DEZENAS_BASE
    && Array.isArray(estrategia.dezenas_base) && estrategia.dezenas_base.length
    ? JSON.stringify(estrategia.dezenas_base.map(Number))
    : null;
```

Em `worker/src/routes/jogos.js`, dentro de `putEstrategia`, troque a lista literal por `TIPOS_ESTRATEGIA.includes(tipo)` e aplique a mesma guarda ao `dezenasBase`.

- [ ] **Step 5: Rodar a suíte**

Run: `cd worker && npx vitest run`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add worker/src/lib/estrategias.js worker/src/routes/conjuntos.js worker/src/routes/jogos.js worker/test/conjuntos-rotas.test.js worker/test/conjuntos-aplicar.test.js
git commit -m "feat: tipo TERCEIROS e lista de tipos unificada em lib/estrategias.js"
```

---

### Task 4: Comprovante no conjunto (API e serializador)

**Files:**
- Modify: `worker/src/routes/conjuntos.js` (`lerCorpo`, `criar`, `atualizar`)
- Modify: `worker/src/lib/serializers.js:196` (`serializeConjunto`)
- Test: `worker/test/conjuntos-rotas.test.js`

**Interfaces:**
- Consumes: as colunas da Task 1; `TIPO_SEM_DEZENAS_BASE` da Task 3.
- Produz: `serializeConjunto` passa a devolver `comprovante_numero`, `comprovante_data` e `comprovante_horario` na raiz do conjunto (não dentro de `estrategia`) — a Task 6 lê esses campos de `lerConjuntos`, e a Task 8 os preenche na tela.

- [ ] **Step 1: Escrever o teste que falha**

Em `worker/test/conjuntos-rotas.test.js`:

```js
  it('grava e devolve o comprovante do conjunto', async () => {
    const res = await conjuntos.criar(env, req({
      nome: 'Com comprovante', loteria: 'quina',
      estrategia: { tipo: 'SIMPLES' },
      comprovante_numero: '1234567890',
      comprovante_data: '2026-12-14',
      comprovante_horario: '19:32',
      jogos: [[1, 2, 3, 4, 5]],
    }, { url: 'http://t/api/conjuntos' }));
    const { conjunto } = await res.json();
    expect(conjunto.comprovante_numero).toBe('1234567890');
    expect(conjunto.comprovante_data).toBe('2026-12-14');
    expect(conjunto.comprovante_horario).toBe('19:32');

    const detalhe = await (await conjuntos.detalhe(env, conjunto.id)).json();
    expect(detalhe.conjunto.comprovante_numero).toBe('1234567890');
  });

  it('o comprovante é opcional', async () => {
    const res = await conjuntos.criar(env, req({
      nome: 'Sem comprovante', loteria: 'quina',
      estrategia: { tipo: 'SIMPLES' }, jogos: [[1, 2, 3, 4, 5]],
    }, { url: 'http://t/api/conjuntos' }));
    const { conjunto } = await res.json();
    expect(conjunto.comprovante_numero).toBeNull();
  });

  it('atualizar troca o comprovante', async () => {
    const criado = await (await conjuntos.criar(env, req({
      nome: 'Troca', loteria: 'quina', estrategia: { tipo: 'SIMPLES' },
      comprovante_numero: '111', jogos: [[1, 2, 3, 4, 5]],
    }, { url: 'http://t/api/conjuntos' }))).json();

    await conjuntos.atualizar(env, req({
      nome: 'Troca', loteria: 'quina', estrategia: { tipo: 'SIMPLES' },
      comprovante_numero: '222', jogos: [[1, 2, 3, 4, 5]],
    }, { method: 'PUT' }), criado.conjunto.id);

    const detalhe = await (await conjuntos.detalhe(env, criado.conjunto.id)).json();
    expect(detalhe.conjunto.comprovante_numero).toBe('222');
  });
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd worker && npx vitest run test/conjuntos-rotas.test.js`
Expected: FAIL — `expected undefined to be '1234567890'`.

- [ ] **Step 3: Ler os campos em `lerCorpo`**

Acrescente ao objeto devolvido por `lerCorpo`, com o comentário que explica por que eles vivem na raiz:

```js
    // Na raiz do conjunto, não dentro de `estrategia`: o comprovante não é
    // estratégia, é a prova de que esta aposta foi registrada na lotérica.
    comprovanteNumero: body.comprovante_numero || null,
    comprovanteData: body.comprovante_data || null,
    comprovanteHorario: body.comprovante_horario || null,
```

- [ ] **Step 4: Gravar em `criar` e `atualizar`**

Acrescente as três colunas ao `INSERT` de `criar` e ao `UPDATE` de `atualizar`, com os `?` e os `bind` na mesma ordem. Confira a contagem de `?` contra a de valores — é o erro mais fácil de cometer aqui.

- [ ] **Step 5: Serializar**

Em `serializeConjunto`, acrescente ao objeto `out`, depois de `observacao`:

```js
    comprovante_numero: row.comprovante_numero,
    comprovante_data: row.comprovante_data,
    comprovante_horario: row.comprovante_horario,
```

Verifique que `listar` (que usa `serializeConjunto` sem itens) continua funcionando: ele faz `SELECT c.*`, então as colunas vêm.

- [ ] **Step 6: Rodar a suíte**

Run: `cd worker && npx vitest run`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add worker/src/routes/conjuntos.js worker/src/lib/serializers.js worker/test/conjuntos-rotas.test.js
git commit -m "feat: comprovante no conjunto de jogos"
```

---

### Task 5: Jogos repetidos no cadastro

**Files:**
- Modify: `worker/src/routes/jogos.js` (`putJogos`, hoje nas linhas 79-100)
- Modify: `worker/src/routes/conjuntos.js` (`lerCorpo`, `criar`, `atualizar`)
- Test: `worker/test/jogos-repetidos.test.js` (criar)

**Interfaces:**
- Consumes: `detectarRepetidos` da Task 2.
- Produz: `DUPLICADOS_VALIDOS` passa a ser **exportado de `worker/src/lib/conjuntos.js`** (hoje e uma `const` nao exportada em `worker/src/routes/jogos.js:168`); `routes/jogos.js` passa a importa-la de la, para que exista uma definicao so.
- Produz: `PUT /api/boloes/:id/jogos`, `POST /api/conjuntos` e `PUT /api/conjuntos/:id` passam a aceitar `duplicados` e a responder 409 `{ ok: false, duplicados: [...] }`.

O contrato é o mesmo que `aplicarConjuntos` já implementa: sem `duplicados` ou com `'avisar'` → 409 sem gravar; `'remover'` → mantém a primeira ocorrência; `'manter'` → grava tudo; qualquer outro valor → 400.

- [ ] **Step 1: Escrever os testes que falham**

Crie `worker/test/jogos-repetidos.test.js`:

```js
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { getJogos, putJogos } from '../src/routes/jogos.js';
import * as conjuntos from '../src/routes/conjuntos.js';
import { criarBolao } from './fixtures.js';
import { ApiError } from '../src/lib/errors.js';

function req(body, { method = 'PUT', url = 'http://t/' } = {}) {
  return new Request(url, {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
}

const A = [1, 2, 3, 4, 5];
const B = [10, 20, 30, 40, 50];

describe('PUT /api/boloes/:id/jogos — repetidos', () => {
  it('avisa e não grava nada quando duplicados vem ausente', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const res = await putJogos(env, req({ jogos: [A, B, A] }), bolaoId);
    expect(res.status).toBe(409);
    const corpo = await res.json();
    expect(corpo.ok).toBe(false);
    expect(corpo.duplicados).toHaveLength(1);
    expect(corpo.duplicados[0].linhas).toEqual([1, 3]);

    const { jogos } = await (await getJogos(env, bolaoId)).json();
    expect(jogos).toHaveLength(0);
  });

  it('a ordem digitada não esconde a repetição', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const res = await putJogos(env, req({ jogos: [[1, 2, 3, 4, 5], [5, 4, 3, 2, 1]] }), bolaoId);
    expect(res.status).toBe(409);
  });

  it('remover mantém a primeira ocorrência', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await putJogos(env, req({ jogos: [A, B, A], duplicados: 'remover' }), bolaoId);
    const { jogos } = await (await getJogos(env, bolaoId)).json();
    expect(jogos.map(j => j.dezenas)).toEqual([A, B]);
  });

  it('manter grava as duas', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await putJogos(env, req({ jogos: [A, B, A], duplicados: 'manter' }), bolaoId);
    const { jogos } = await (await getJogos(env, bolaoId)).json();
    expect(jogos).toHaveLength(3);
  });

  it('valor inválido de duplicados é 400', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    await expect(putJogos(env, req({ jogos: [A, A], duplicados: 'remove' }), bolaoId))
      .rejects.toThrow(ApiError);
  });

  it('sem repetidos, grava normalmente mesmo sem duplicados', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const res = await putJogos(env, req({ jogos: [A, B] }), bolaoId);
    expect(res.status).toBe(200);
  });
});

describe('cadastro de conjunto — repetidos', () => {
  const corpo = (extra = {}) => ({
    nome: 'Com repetido', loteria: 'quina', estrategia: { tipo: 'SIMPLES' },
    jogos: [A, B, A], ...extra,
  });

  it('avisa e não cria o conjunto', async () => {
    const res = await conjuntos.criar(env, req(corpo(), { method: 'POST', url: 'http://t/api/conjuntos' }));
    expect(res.status).toBe(409);
    const { duplicados } = await res.json();
    expect(duplicados[0].linhas).toEqual([1, 3]);

    const lista = await (await conjuntos.listar(env, new Request('http://t/api/conjuntos'))).json();
    expect(lista.conjuntos).toHaveLength(0);
  });

  it('remover cria com os jogos únicos', async () => {
    const res = await conjuntos.criar(env, req(corpo({ duplicados: 'remover' }),
      { method: 'POST', url: 'http://t/api/conjuntos' }));
    const { conjunto } = await res.json();
    expect(conjunto.jogos.map(j => j.dezenas)).toEqual([A, B]);
  });

  it('manter cria com os três', async () => {
    const res = await conjuntos.criar(env, req(corpo({ duplicados: 'manter' }),
      { method: 'POST', url: 'http://t/api/conjuntos' }));
    const { conjunto } = await res.json();
    expect(conjunto.jogos).toHaveLength(3);
  });

  it('atualizar também avisa', async () => {
    const criado = await (await conjuntos.criar(env, req({
      nome: 'Ok', loteria: 'quina', estrategia: { tipo: 'SIMPLES' }, jogos: [A],
    }, { method: 'POST', url: 'http://t/api/conjuntos' }))).json();

    const res = await conjuntos.atualizar(env, req({
      nome: 'Ok', loteria: 'quina', estrategia: { tipo: 'SIMPLES' }, jogos: [A, A],
    }), criado.conjunto.id);
    expect(res.status).toBe(409);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd worker && npx vitest run test/jogos-repetidos.test.js`
Expected: FAIL — o primeiro teste recebe 200 e grava os três jogos.

- [ ] **Step 3: Escrever o helper compartilhado**

Primeiro, mova `DUPLICADOS_VALIDOS` para `worker/src/lib/conjuntos.js` e exporte-a:

```js
// Política de jogos repetidos, igual no cadastro e na aplicação de conjuntos.
// Estava em routes/jogos.js sem export; as três rotas que a usam agora
// importam daqui, para não haver duas listas de valores válidos.
export const DUPLICADOS_VALIDOS = ['avisar', 'manter', 'remover'];
```

Em `worker/src/routes/jogos.js`, apague a `const` da linha 168 e importe de
`../lib/conjuntos.js` — `aplicarConjuntos` já a usa e precisa continuar funcionando.

Depois, o helper, no mesmo arquivo, abaixo de `detectarRepetidos`:

```js
// Resolve a política de repetidos de um cadastro: devolve `repetidos` quando o
// chamador deve responder 409, ou a lista de jogos já tratada. Não lança nem
// monta Response: a rota decide o formato, como todo plan* deste projeto.
export function planJogosRepetidos(jogos, duplicados = 'avisar') {
  const repetidos = detectarRepetidos(jogos);
  if (duplicados === 'avisar' && repetidos.length) return { ok: false, repetidos, jogos: null };
  if (duplicados === 'remover') {
    const vistos = new Set();
    const unicos = [];
    for (const dezenas of jogos) {
      const chave = chaveJogo(dezenas);
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      unicos.push(dezenas);
    }
    return { ok: true, repetidos, jogos: unicos };
  }
  return { ok: true, repetidos, jogos };
}
```

- [ ] **Step 4: Usar em `putJogos`**

Em `worker/src/routes/jogos.js`, depois da validação linha a linha que já existe e **antes** de montar os `statements`:

```js
  const duplicados = body.duplicados == null ? 'avisar' : body.duplicados;
  if (!DUPLICADOS_VALIDOS.includes(duplicados)) {
    throw new ApiError(400, `duplicados deve ser um de: ${DUPLICADOS_VALIDOS.join(', ')}.`);
  }
  const plano = planJogosRepetidos(jogosInput.map(d => d.map(Number)), duplicados);
  if (!plano.ok) return json({ ok: false, duplicados: plano.repetidos }, 409);
```

E passe a montar os `INSERT` a partir de `plano.jogos`, não de `jogosInput`.

- [ ] **Step 5: Usar em `criar` e `atualizar`**

`lerCorpo` passa a validar `duplicados` e a devolvê-lo. Como `lerCorpo` lança `ApiError` e não pode devolver um 409, a decisão fica nas duas rotas:

```js
  const dados = lerCorpo(await readJson(request));
  const plano = planJogosRepetidos(dados.jogos, dados.duplicados);
  if (!plano.ok) return json({ ok: false, duplicados: plano.repetidos }, 409);
```

e `statementsItens(env, id, plano.jogos, agora)` no lugar de `dados.jogos`. Em `atualizar`, ajuste também o `total` da resposta para `plano.jogos.length`.

**Cuidado:** `criar` e `atualizar` já usam 409 para nome duplicado, com `{ error: ... }` vindo de `ApiError`. O 409 de jogos repetidos tem corpo diferente (`{ ok: false, duplicados }`). A tela precisa distinguir os dois — por isso a Task 8 testa os dois caminhos. Documente isso num comentário junto ao `return json(...)`.

- [ ] **Step 6: Rodar a suíte**

Run: `cd worker && npx vitest run`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add worker/src/lib/conjuntos.js worker/src/routes/jogos.js worker/src/routes/conjuntos.js worker/test/jogos-repetidos.test.js
git commit -m "feat: avisa jogos repetidos no cadastro de jogos e de conjuntos"
```

---

### Task 6: Gravar as apostas ao aplicar conjuntos

**Files:**
- Modify: `worker/src/routes/jogos.js` (`aplicarConjuntos`, hoje nas linhas 170-240)
- Modify: `worker/src/routes/conjuntos.js` (`lerConjuntos`, linhas 173+)
- Test: `worker/test/conjuntos-aplicar.test.js`

**Interfaces:**
- Consumes: a tabela `bolao_apostas` da Task 1; o comprovante no conjunto da Task 4.
- Produz: linhas em `bolao_apostas`, lidas pela Task 7.

- [ ] **Step 1: Escrever os testes que falham**

Em `worker/test/conjuntos-aplicar.test.js`. `criarConjunto` precisa passar a aceitar o comprovante — estenda o helper do arquivo.

```js
  async function apostasDoBolao(bolaoId) {
    const { results } = await env.DB.prepare(
      `SELECT * FROM bolao_apostas WHERE bolao_id=? ORDER BY ordem`
    ).bind(bolaoId).all();
    return results;
  }

  it('grava uma aposta por conjunto que tem comprovante, na ordem escolhida', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const p = await criarConjunto({ nome: 'P', jogos: [A], comprovante_numero: '111', comprovante_data: '2026-12-14' });
    const s = await criarConjunto({ nome: 'S', jogos: [B] }); // sem comprovante
    const t = await criarConjunto({ nome: 'T', jogos: [C], comprovante_numero: '333' });

    await aplicarConjuntos(env, req({ conjunto_ids: [t, p, s] }), bolaoId);

    const apostas = await apostasDoBolao(bolaoId);
    expect(apostas).toHaveLength(2);
    expect(apostas.map(a => a.comprovante_numero)).toEqual(['333', '111']);
    expect(apostas.map(a => a.ordem)).toEqual([1, 2]);
    expect(apostas[1].comprovante_data).toBe('2026-12-14');
  });

  it('reaplicar substitui as apostas, não acumula', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const p = await criarConjunto({ nome: 'P', jogos: [A], comprovante_numero: '111' });
    const s = await criarConjunto({ nome: 'S', jogos: [B], comprovante_numero: '222' });

    await aplicarConjuntos(env, req({ conjunto_ids: [p, s] }), bolaoId);
    await aplicarConjuntos(env, req({ conjunto_ids: [s] }), bolaoId);

    const apostas = await apostasDoBolao(bolaoId);
    expect(apostas).toHaveLength(1);
    expect(apostas[0].comprovante_numero).toBe('222');
  });

  it('uma aplicação recusada por repetidos não deixa aposta nenhuma', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const p = await criarConjunto({ nome: 'P', jogos: [A], comprovante_numero: '111' });
    const s = await criarConjunto({ nome: 'S', jogos: [A], comprovante_numero: '222' });

    const res = await aplicarConjuntos(env, req({ conjunto_ids: [p, s] }), bolaoId);
    expect(res.status).toBe(409);
    expect(await apostasDoBolao(bolaoId)).toHaveLength(0);
  });

  it('conjunto sem comprovante nenhum não gera aposta', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    const p = await criarConjunto({ nome: 'P', jogos: [A] });
    await aplicarConjuntos(env, req({ conjunto_ids: [p] }), bolaoId);
    expect(await apostasDoBolao(bolaoId)).toHaveLength(0);
  });
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd worker && npx vitest run test/conjuntos-aplicar.test.js`
Expected: FAIL — `expected length 0 to be 2`.

- [ ] **Step 3: `lerConjuntos` passa a trazer o comprovante**

Em `worker/src/routes/conjuntos.js`, `lerConjuntos` já faz `SELECT * FROM conjuntos_jogos`, então as colunas chegam. Confirme que o objeto montado para cada conjunto as repassa; se ele monta campo a campo, acrescente os três.

- [ ] **Step 4: Gravar no mesmo batch**

Em `aplicarConjuntos`, depois de montar os `statements` dos jogos e antes do `UPDATE`/`INSERT` da estratégia:

```js
  // As apostas registradas do bolão: uma por conjunto aplicado que tenha
  // comprovante. Entram no MESMO batch dos jogos — a consistência entre
  // "estes jogos" e "estes comprovantes" é o que dá sentido à prova pública.
  // Conjunto sem nenhum dos três campos não vira aposta: não há o que provar.
  const comComprovante = escolhidos.filter(c =>
    c.comprovante_numero || c.comprovante_data || c.comprovante_horario);
  statements.push(env.DB.prepare(`DELETE FROM bolao_apostas WHERE bolao_id=?`).bind(bolaoId));
  comComprovante.forEach((c, i) => {
    statements.push(env.DB.prepare(`
      INSERT INTO bolao_apostas (id, bolao_id, ordem, comprovante_numero, comprovante_data,
                                 comprovante_horario, criado_em)
      VALUES (?,?,?,?,?,?,?)
    `).bind(newId(), bolaoId, i + 1, c.comprovante_numero || null,
      c.comprovante_data || null, c.comprovante_horario || null, agora));
  });
```

`escolhidos` já vem na ordem dos ids pedidos (é o que `lerConjuntos` garante), então `i + 1` é a ordem da escolha.

- [ ] **Step 5: Rodar a suíte**

Run: `cd worker && npx vitest run`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add worker/src/routes/jogos.js worker/src/routes/conjuntos.js worker/test/conjuntos-aplicar.test.js
git commit -m "feat: aplicar conjuntos grava as apostas registradas do bolao"
```

---

### Task 7: Página pública — lista de comprovantes

**Files:**
- Modify: `worker/src/routes/public.js:32-54` (`detailPublico`)
- Modify: `worker/src/lib/serializers.js` (acrescentar `serializeAposta`)
- Modify: `worker/public/jogos-e-resultado.html:236` (`TIPO_ESTRATEGIA_LABEL`) e o bloco de estratégia (linhas 448-466)
- Test: `worker/test/conjuntos-aplicar.test.js` (estender o teste de privacidade) e `worker/test/publico-apostas.test.js` (criar)

**Interfaces:**
- Consumes: `bolao_apostas`, gravada pela Task 6.
- Produz: `GET /api/public/boloes/:codigo` devolve `apostas: [{ comprovante_numero, comprovante_data, comprovante_horario }]`.

- [ ] **Step 1: Escrever os testes que falham**

Crie `worker/test/publico-apostas.test.js`:

```js
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { aplicarConjuntos, putEstrategia } from '../src/routes/jogos.js';
import * as conjuntos from '../src/routes/conjuntos.js';
import { detailPublico } from '../src/routes/public.js';
import { criarBolao } from './fixtures.js';

function req(body, { method = 'POST', url = 'http://t/' } = {}) {
  return new Request(url, {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
}

async function criarConjunto({ nome, jogos, loteria = 'quina', tipo = 'SIMPLES',
  comprovante_numero = null, comprovante_data = null, comprovante_horario = null }) {
  const res = await conjuntos.criar(env, req({
    nome, loteria, jogos, estrategia: { tipo },
    comprovante_numero, comprovante_data, comprovante_horario,
  }, { url: 'http://t/api/conjuntos' }));
  const { conjunto } = await res.json();
  return conjunto.id;
}

const A = [1, 2, 3, 4, 5];
const B = [10, 20, 30, 40, 50];

describe('GET /api/public/boloes/:codigo — apostas registradas', () => {
  it('devolve os comprovantes dos conjuntos aplicados', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    // criarBolao nao tem parametro `codigo`: a coluna e preenchida por UPDATE,
    // como ja fazem os testes existentes (conjuntos-aplicar.test.js).
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880010', bolaoId).run();
    const p = await criarConjunto({ nome: 'P', jogos: [A], comprovante_numero: '111', comprovante_data: '2026-12-14', comprovante_horario: '19:32' });
    const s = await criarConjunto({ nome: 'S', jogos: [B], comprovante_numero: '222' });
    await aplicarConjuntos(env, req({ conjunto_ids: [p, s] }), bolaoId);

    const { apostas } = await (await detailPublico(env, 'QN-88880010')).json();
    expect(apostas).toHaveLength(2);
    expect(apostas[0]).toEqual({
      comprovante_numero: '111', comprovante_data: '2026-12-14', comprovante_horario: '19:32',
    });
  });

  it('o comprovante legado continua aparecendo quando não há apostas', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    // criarBolao nao tem parametro `codigo`: a coluna e preenchida por UPDATE,
    // como ja fazem os testes existentes (conjuntos-aplicar.test.js).
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880011', bolaoId).run();
    await putEstrategia(env, req({
      tipo: 'SIMPLES', comprovante_numero: 'LEGADO-1', comprovante_data: '2026-11-01',
    }, { method: 'PUT' }), bolaoId);

    const corpo = await (await detailPublico(env, 'QN-88880011')).json();
    expect(corpo.apostas).toEqual([]);
    expect(corpo.estrategia.comprovante_numero).toBe('LEGADO-1');
  });

  it('a aposta não carrega id nem nome do conjunto', async () => {
    const bolaoId = await criarBolao({ loteria: 'quina' });
    // criarBolao nao tem parametro `codigo`: a coluna e preenchida por UPDATE,
    // como ja fazem os testes existentes (conjuntos-aplicar.test.js).
    await env.DB.prepare(`UPDATE boloes SET codigo=? WHERE id=?`).bind('QN-88880012', bolaoId).run();
    const p = await criarConjunto({ nome: 'NOME-SENTINELA', jogos: [A], comprovante_numero: '111' });
    await aplicarConjuntos(env, req({ conjunto_ids: [p] }), bolaoId);

    const texto = await (await detailPublico(env, 'QN-88880012')).text();
    expect(texto).not.toContain('NOME-SENTINELA');
    expect(texto).not.toContain(p);
    expect(Object.keys(JSON.parse(texto).apostas[0])).toEqual([
      'comprovante_numero', 'comprovante_data', 'comprovante_horario',
    ]);
  });
});
```

Estenda também o teste de privacidade que já existe em `worker/test/conjuntos-aplicar.test.js` (o que aplica dois conjuntos de tipos divergentes com nomes-sentinela): ele passa a aplicar conjuntos **com comprovante**, para que a resposta pública contenha as apostas e a asserção de "nenhum nome de conjunto no corpo" cubra também esse campo. **Não troque a asserção existente — acrescente.**

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd worker && npx vitest run test/publico-apostas.test.js`
Expected: FAIL — `apostas` é `undefined`.

- [ ] **Step 3: Serializar**

Em `worker/src/lib/serializers.js`:

```js
// Uma aposta registrada do bolão, para a página pública. Devolve SÓ os três
// campos de comprovante: a tabela não guarda o conjunto de origem, e esta
// função não inventa um — nome e id de conjunto nunca chegam ao público.
export function serializeAposta(row) {
  return {
    comprovante_numero: row.comprovante_numero,
    comprovante_data: row.comprovante_data,
    comprovante_horario: row.comprovante_horario,
  };
}
```

- [ ] **Step 4: Ler em `detailPublico`**

Acrescente a consulta ao `Promise.all` que já existe, e `apostas` ao objeto do `json(...)`:

```js
    env.DB.prepare(`SELECT * FROM bolao_apostas WHERE bolao_id=? ORDER BY ordem`).bind(bolao.id).all(),
```

```js
    apostas: apostasRes.results.map(serializeAposta),
```

- [ ] **Step 5: Renderizar**

Em `worker/public/jogos-e-resultado.html`:

1. `TIPO_ESTRATEGIA_LABEL` ganha `TERCEIROS: 'Bolão de terceiros'`.
2. No bloco de estratégia, o trecho que hoje monta `partes` a partir de `estrategia.comprovante_*` passa a ser:
   - se `apostas` tem linhas, renderiza o bloco **Apostas registradas**, uma linha por aposta, no formato `Comprovante nº <b>111</b> · <b>14/12/2026</b> · <b>19:32</b>`, com as partes vazias omitidas (um comprovante sem data não mostra " · ");
   - senão, mantém exatamente o `partes.join(' · ')` de hoje, lido de `estrategia.comprovante_*`.
3. Se `estrategia` é nulo mas há apostas, o bloco de apostas ainda precisa aparecer — hoje tudo está dentro de `if (estrategia)`. Trate esse caso.
4. Todo valor vindo da API passa por `escapeHtml`, como já acontece no arquivo.

- [ ] **Step 6: Rodar a suíte e conferir no navegador**

Run: `cd worker && npx vitest run`
Expected: PASS.

Depois, com o dev server, abra um bolão com duas apostas e confirme: as duas linhas aparecem, e um bolão legado continua mostrando o comprovante antigo.

- [ ] **Step 7: Commit**

```bash
git add worker/src/routes/public.js worker/src/lib/serializers.js worker/public/jogos-e-resultado.html worker/test/publico-apostas.test.js worker/test/conjuntos-aplicar.test.js
git commit -m "feat: pagina publica lista as apostas registradas do bolao"
```

---

### Task 8: Admin — tela 🎲 Conjuntos

**Files:**
- Modify: `worker/public/index.html` (formulário do conjunto, linhas 3058-3160; lista de conjuntos; `revalidarJogosConjunto`, linha 3109; `salvarConjunto`, linha 3133)

**Interfaces:**
- Consumes: a API das Tasks 3, 4 e 5.
- Produz: nada que outra task consuma.

Tudo dentro do bloco `CONJUNTOS DE JOGOS (início)` / `(fim)`. Reaproveite os helpers que já existem (`regraLoteriaAdmin`, `parseLinhaJogoAdmin`, `validarJogoAdmin`) — **não** crie helpers paralelos.

- [ ] **Step 1: Três campos de comprovante**

Depois de `cj-observacao`, acrescente `cj-comprovante-numero` (texto), `cj-comprovante-data` (`type="date"`) e `cj-comprovante-horario` (`type="time"`), preenchidos de `conjunto?.comprovante_*`. Copie a marcação dos equivalentes `jg-comprovante-*` (linhas 1591-1601), que já têm o layout certo.

- [ ] **Step 2: `TERCEIROS` no select, escondendo dezenas-base**

Acrescente `<option value="TERCEIROS">Bolão de terceiros</option>` a `cj-estrategia-tipo` e um `onchange` que esconde a linha de `cj-dezenas-base` quando o valor é `TERCEIROS`. Chame a mesma função ao abrir o formulário, para um conjunto já salvo como `TERCEIROS` abrir com o campo escondido.

- [ ] **Step 3: Enviar o comprovante em `salvarConjunto`**

Acrescente os três campos ao corpo do POST/PUT, na raiz (não dentro de `estrategia`).

- [ ] **Step 4: Aviso de repetidos ao vivo**

`revalidarJogosConjunto()` já escreve em `cj-jogos-status`. Acrescente a detecção de linhas repetidas entre as linhas válidas, e mostre, por exemplo, `2 jogo(s) repetido(s): linhas 2 e 5`. É aviso, não impedimento — o organizador pode querer manter.

- [ ] **Step 5: Tratar o 409 de repetidos em `salvarConjunto`**

O 409 de **nome duplicado** já é tratado (reabre o `prompt`). O 409 de **jogos repetidos** tem corpo diferente: `{ ok: false, duplicados: [...] }`. Distinga pelos campos do corpo (`res.error.body.duplicados`), e mostre um `confirm` listando as linhas, com as opções de remover ou manter — reenviando com `duplicados: 'remover'` ou `'manter'`. Cancelar não salva nada.

- [ ] **Step 6: Botão Duplicar**

Na lista de conjuntos, acrescente **Duplicar** ao lado dos botões existentes. Ele abre o formulário preenchido com `"<nome> (cópia)"`, mesma loteria, mesma estratégia, mesmos jogos, e **os três campos de comprovante em branco** — é o que permite reaproveitar um conjunto agora que ele representa uma aposta. Não grava nada sozinho: o organizador revisa e salva.

- [ ] **Step 7: Conferir no navegador**

Com o dev server: criar conjunto com comprovante; escolher `TERCEIROS` e ver dezenas-base sumir; colar dois jogos iguais e ver o aviso; salvar e escolher "remover"; duplicar um conjunto e confirmar que o comprovante vem vazio. Confira também em 375px de largura, como foi feito na entrega anterior.

- [ ] **Step 8: Commit**

```bash
git add worker/public/index.html
git commit -m "feat(admin): comprovante, TERCEIROS, duplicar e aviso de repetidos na tela de conjuntos"
```

---

### Task 9: Admin — modal 🎱 Jogos perde a estratégia

**Files:**
- Modify: `worker/public/index.html` (formulário do modal, linhas 1570-1612; `salvarEstrategia`, linha 1678; `salvarJogos`, linha 1694; `salvarJogosComoConjunto`, linha 3236; `renderJogosPreview`, linha 1661)

**Interfaces:**
- Consumes: a API da Task 5.
- Produz: nada.

- [ ] **Step 1: Remover os campos**

Saem do modal: `jg-estrategia-tipo`, `jg-dezenas-base`, `jg-estrategia-desc`, `jg-comprovante-numero`, `jg-comprovante-data`, `jg-comprovante-horario`, o rótulo da seção de estratégia e o botão que salvava a estratégia. Sai também a função `salvarEstrategia` e qualquer chamada a ela.

**Ficam:** o seletor de conjuntos, `jg-jogos-textarea` com seu preview, e toda a parte de resultado do sorteio.

A rota `PUT /api/boloes/:id/estrategia` **continua existindo** na API — é o único caminho dos bolões legados e é usada pelos testes. Só deixa de ser chamada pela tela.

- [ ] **Step 2: Consertar `salvarJogosComoConjunto`**

Ela lê hoje `jg-estrategia-tipo`, `jg-dezenas-base` e `jg-estrategia-desc`, que acabaram de sumir. Passa a criar o conjunto com `estrategia: { tipo: 'SIMPLES', dezenas_base: null, descricao: null }` e sem comprovante, e o toast de sucesso passa a dizer que estratégia e comprovante se completam na tela 🎲 Conjuntos.

- [ ] **Step 3: Aviso de repetidos no preview**

`renderJogosPreview()` passa a marcar as linhas repetidas, no mesmo espírito do aviso da Task 8.

- [ ] **Step 4: Tratar o 409 em `salvarJogos`**

`confirm` listando as linhas repetidas, com remover ou manter, reenviando com o campo `duplicados`. Cancelar não grava.

**Avisar que salvar jogos digitados apaga as apostas registradas.** Desde a correção da Task 6, `putJogos` apaga `bolao_apostas` no mesmo lote (ver a spec, seção 6, "Salvar jogos digitados apaga as apostas registradas"). Se o bolão aberto tem apostas registradas, `salvarJogos` pede confirmação antes: algo como "Este bolão tem N comprovante(s) de aposta, vindos dos conjuntos aplicados. Salvar os jogos digitados remove esses comprovantes da página pública. Continuar?". Cancelar não grava nada. O dado para essa contagem vem do bolão já carregado no modal — não invente uma rota nova.

**Os números das linhas precisam ser traduzidos.** `extrairJogosValidos()` pula linhas em branco antes de montar o array enviado, e o `linhas` que o servidor devolve é a posição **nesse array**, não no campo de texto. Sem tradução, a mensagem "linhas 2 e 7" aponta para linhas erradas na tela — e o organizador procura um jogo repetido onde não há. Guarde, ao extrair, o índice original de cada jogo no textarea, e use esse índice ao montar a mensagem.

- [ ] **Step 4b: Consertar os dois chamadores que a Task 5 quebrou**

A Task 5 passou a responder 409 onde antes vinha 200. Dois chamadores existentes não esperam isso, e **não foram previstos neste plano** — foram achados na revisão da Task 5:

1. **`copiarJogosEstrategia` (fluxo 🔁 Replicar, `index.html:1396-1410`)** chama `PUT /boloes/:id/jogos` sem `duplicados` e **ignora o retorno**. Se o bolão de origem tem jogos repetidos mantidos de propósito, o destino agora recebe 409 e fica **sem jogos nenhum, em silêncio** — regressão real, com perda de trabalho do organizador. Passe `duplicados: 'manter'`: replicar é cópia fiel de um bolão que já existe, não é hora de perguntar nada. Passe a checar o erro e avise por toast se falhar.

2. **`salvarJogosComoConjunto` (`index.html`, por volta da linha 3256)** trata **qualquer** 409 como nome duplicado, e com jogos repetidos o pedido de nome reabre indefinidamente até o organizador cancelar. Distinga os dois 409 pelo corpo (`error.body.duplicados` indica jogos repetidos; a mensagem de nome vem em `error.message`) e trate cada um como merece.

Cubra os dois no navegador, não só por leitura: replique um bolão que tenha jogos repetidos e confirme que o destino recebe todos eles.

- [ ] **Step 4c: Validar o formato do comprovante no servidor**

Passo de servidor dentro da ultima task de codigo, acrescentado na execucao. A falta de validacao de formato em `comprovante_data` e `comprovante_horario` (hoje `lerCorpo` so faz `trim`) ja apareceu como causa raiz de **tres** sintomas distintos:

1. a pagina publica renderizava `undefined/undefined/...` para uma data fora de `AAAA-MM-DD` (contornado na Task 7, mostrando o texto cru);
2. o campo `type="date"` do admin aparece **vazio** quando recebe um valor fora do formato;
3. por consequencia do 2, abrir e salvar esse conjunto **apaga o comprovante em silencio** — perda de dado sem aviso.

Os contornos tratam sintomas; a validacao trata a causa. Em `worker/src/routes/conjuntos.js`, dentro de `lerCorpo`, recuse com `ApiError(400, ...)` um `comprovante_data` que nao case com `^\d{4}-\d{2}-\d{2}$` e um `comprovante_horario` que nao case com `^\d{2}:\d{2}$`. Nulo e vazio continuam validos (sao a ausencia de comprovante). A mensagem diz qual campo e qual formato se espera.

Testes em `worker/test/conjuntos-rotas.test.js`: data fora do formato -> 400; horario fora do formato -> 400; ambos nulos -> 2xx; ambos no formato -> 2xx. Confirme tambem que nenhum teste existente enviava valor fora do formato.

- [ ] **Step 5: Caçar referências órfãs**

Procure no arquivo inteiro por `jg-estrategia`, `jg-dezenas-base`, `jg-comprovante` e `salvarEstrategia`. Qualquer ocorrência remanescente é um `null` esperando acontecer — incluindo `replicarBolao` e `copiarJogosEstrategia`, que podem tocar esses campos.

- [ ] **Step 6: Conferir no navegador**

Abrir o modal 🎱 Jogos de um bolão: nenhum campo de estratégia ou comprovante, nenhum erro no console. Aplicar um conjunto e ver os jogos e o comprovante aparecerem na página pública. Salvar jogos digitados com uma linha repetida e usar as duas saídas do `confirm`. "Salvar como conjunto" cria o conjunto sem quebrar.

- [ ] **Step 7: Commit**

```bash
git add worker/public/index.html
git commit -m "feat(admin): modal de jogos sem estrategia e com aviso de repetidos"
```

---

### Task 10: Documentação e checklist de deploy

**Files:**
- Modify: `docs/funcionalidade-conjuntos-jogos.md`
- Modify: `docs/checklist-deploy.md`

**Interfaces:**
- Consumes: tudo que as tasks anteriores produziram.
- Produz: nada.

- [ ] **Step 1: Atualizar a doc da funcionalidade**

O documento descreve o conjunto como biblioteca reutilizável sem comprovante. Atualize: o conjunto agora **é** a aposta registrada e carrega o comprovante; existe o tipo **Bolão de terceiros**, que não tem dezenas-base; um bolão pode ter várias apostas; o modal 🎱 Jogos não tem mais estratégia nem comprovante; para reaproveitar um conjunto, duplique-o.

Na seção técnica 8, acrescente `bolao_apostas` ao modelo de dados, as três colunas novas de `conjuntos_jogos`, e o novo contrato de 409 por jogos repetidos. **Mantenha o aviso sobre os espelhos em `index.html`** que já está lá.

Registre também as duas dívidas reconhecidas: o comprovante mora em dois lugares (o legado em `bolao_estrategias`, o novo em `bolao_apostas`), e `PUT /api/boloes/:id/estrategia` continua na API sem ser chamada por tela nenhuma.

- [ ] **Step 2: Checklist de deploy**

Acrescente as três migrações, e um aviso destacado: diferente da entrega dos conjuntos, **esta não é puramente aditiva** — a 0012 recria `conjuntos_jogos` e `bolao_estrategias`. O backup (`npm run db:backup:prod`) deixa de ser precaução e vira obrigatório, e um `wrangler rollback` do Worker **não** desfaz a recriação das tabelas.

Acrescente também um passo obrigatório de **ensaio em staging antes de produção**, com a razão escrita por extenso: a 0012 preserva os jogos dos conjuntos copiando-os para uma tabela auxiliar entre o `DROP` e o `RENAME`. Isso só é seguro se `wrangler d1 migrations apply --remote` desfizer o arquivo inteiro quando uma instrução falha no meio. Não foi possível verificar essa garantia, e ela não é controlável pelo código. Se não houver desfazimento, uma falha no meio deixa os jogos apenas em `conjunto_jogos_itens_bkp` — recuperáveis, mas só por quem souber que essa tabela existe. O ensaio em staging, num banco com dados, é o que transforma isso em risco conhecido em vez de surpresa.

Documente a receita de recuperação em uma linha: se a migração falhar no meio em produção, os jogos dos conjuntos estão em `conjunto_jogos_itens_bkp` e voltam com `INSERT OR IGNORE INTO conjunto_jogos_itens SELECT * FROM conjunto_jogos_itens_bkp;`.

- [ ] **Step 3: Commit**

```bash
git add docs/funcionalidade-conjuntos-jogos.md docs/checklist-deploy.md
git commit -m "docs: conjunto como aposta, bolao_apostas e migracao nao-aditiva"
```

---

## Verificação final

Antes de considerar o plano concluído:

- [ ] `cd worker && npx vitest run` — tudo verde, contagem ≥ 150 + os testes novos.
- [ ] Nenhum nome ou id de conjunto no corpo de `GET /api/public/boloes/:codigo`, verificado em execução e não só por teste.
- [ ] Um bolão legado (comprovante em `bolao_estrategias`, nada em `bolao_apostas`) continua mostrando o comprovante na página pública.
- [ ] Um conjunto criado antes da 0012, com itens, continua com todos eles depois dela.
- [ ] Nenhuma referência órfã a `jg-estrategia*`, `jg-comprovante*` ou `salvarEstrategia` em `worker/public/index.html`.
