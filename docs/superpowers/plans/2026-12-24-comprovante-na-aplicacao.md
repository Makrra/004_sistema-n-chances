# Comprovante por conjunto aplicado — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tirar o comprovante do conjunto e passá-lo para cada conjunto aplicado a um bolão, e trocar a lista de checkboxes de conjuntos por um seletor que busca e adiciona um por vez.

**Architecture:** Uma migração não-aditiva remove três colunas de `conjuntos_jogos` e acrescenta `conjunto_id` a `bolao_apostas`. O corpo de `POST /api/boloes/:id/jogos/conjuntos` passa de `conjunto_ids: [id]` para `conjuntos: [{ id, comprovante_* }]`, e a aposta grava o que foi digitado. O serializador de aposta se divide em dois — um para o admin (com `conjunto_id`) e um para o público (sem) — porque hoje a mesma função serve as duas rotas.

**Tech Stack:** Cloudflare Workers, D1 (SQLite), Vitest 4 com `@cloudflare/vitest-plugin`, HTML/JS sem framework.

**Spec:** `docs/superpowers/specs/2026-12-23-conjuntos-como-aposta-design.md` — a seção 0 é a autoridade; onde o resto do documento a contradisser, vale a seção 0.

## Global Constraints

- O repositório é **público**: nenhum telefone, valor ou nome real em código, teste, fixture, comentário ou documentação. Telefones de teste seguem `5584900000001`.
- A página pública `/jogos_e_resultado/` não pode expor telefone, nome de participante, valores de participação, **nem nome ou id de conjunto**. Há teste automatizado protegendo isso, e ele passa a cobrir também `conjunto_id`.
- O comprovante (número, data, horário) **é exibido publicamente de propósito**.
- Migração aplicada não se reescreve: 0010–0013 já estão em staging. Toda mudança de schema é uma migração nova.
- Os três campos são **opcionais**. Texto só com espaços não vira comprovante — `trim` na origem.
- Formatos validados no servidor: data `^\d{4}-\d{2}-\d{2}$`, horário `^\d{2}:\d{2}$`, com 400 em caso de erro.
- Atomicidade por `env.DB.batch()`: jogos e apostas de uma aplicação entram no mesmo batch.
- `lib/` não acessa banco. Função pura decide (`plan*`), chamador executa.
- Rodar a suíte com `npx vitest run` de dentro de `worker/`. `rtk npx vitest` e `npm run vitest` **não** funcionam neste projeto.
- Commits terminam com `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.

---

### Task 1: Migração 0014 — tirar o comprovante do conjunto, ligar a aposta ao conjunto

**Files:**
- Create: `worker/migrations/0014_comprovante_na_aplicacao.sql`
- Test: `worker/test/migracoes.test.js` (arquivo existe; acrescentar casos)

**Interfaces:**
- Consumes: as tabelas `conjuntos_jogos` e `bolao_apostas` como as migrações 0011 e 0013 as deixaram.
- Produces: `conjuntos_jogos` **sem** `comprovante_numero`, `comprovante_data`, `comprovante_horario`; `bolao_apostas` **com** `conjunto_id TEXT` referenciando `conjuntos_jogos(id) ON DELETE SET NULL`.

- [ ] **Step 1: Escrever o teste que falha**

Em `worker/test/migracoes.test.js`, acrescentar:

```js
it('0014 remove o comprovante do conjunto e liga a aposta ao conjunto', async () => {
  const cols = await env.DB.prepare(`SELECT name FROM pragma_table_info('conjuntos_jogos')`).all();
  const nomes = cols.results.map(r => r.name);
  expect(nomes).not.toContain('comprovante_numero');
  expect(nomes).not.toContain('comprovante_data');
  expect(nomes).not.toContain('comprovante_horario');

  const apostaCols = await env.DB.prepare(`SELECT name FROM pragma_table_info('bolao_apostas')`).all();
  expect(apostaCols.results.map(r => r.name)).toContain('conjunto_id');
});

it('0014 preserva a aposta quando o conjunto e apagado', async () => {
  const agora = '2026-12-24T12:00:00.000Z';
  await env.DB.prepare(`INSERT INTO boloes (id, nome, loteria, status, criado_em) VALUES ('b1','B','quina','aberto',?)`).bind(agora).run();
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
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `cd worker && npx vitest run test/migracoes.test.js`
Expected: FAIL — as colunas de comprovante ainda existem e `conjunto_id` não existe.

- [ ] **Step 3: Escrever a migração**

`worker/migrations/0014_comprovante_na_aplicacao.sql`:

```sql
-- O conjunto volta a ser modelo reutilizavel: o mesmo conjunto e apostado em
-- concursos diferentes, cada aposta com seu comprovante. Guardar o comprovante
-- no conjunto obrigava a duplica-lo a cada aposta.
--
-- DROP COLUMN basta aqui: nenhuma das tres participa de indice ou CHECK, entao
-- nao ha recriacao de tabela e nenhum risco da cascata que a 0012 enfrentou.
ALTER TABLE conjuntos_jogos DROP COLUMN comprovante_numero;
ALTER TABLE conjuntos_jogos DROP COLUMN comprovante_data;
ALTER TABLE conjuntos_jogos DROP COLUMN comprovante_horario;

-- SET NULL, nao CASCADE: apagar um conjunto nao pode apagar a prova de uma
-- aposta que foi mesmo feita na loterica.
ALTER TABLE bolao_apostas ADD COLUMN conjunto_id TEXT REFERENCES conjuntos_jogos(id) ON DELETE SET NULL;

CREATE INDEX idx_bolao_apostas_conjunto ON bolao_apostas(conjunto_id);
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `cd worker && npx vitest run test/migracoes.test.js`
Expected: PASS. Se o `ON DELETE SET NULL` não disparar, investigar antes de seguir — o segundo teste é o que prova que a prova da aposta sobrevive.

- [ ] **Step 5: Rodar a suíte inteira**

Run: `cd worker && npx vitest run`
Expected: falham os testes que ainda gravam comprovante em conjunto — essas falhas são esperadas e as Tasks 2 e 3 as resolvem. Anotar quais são, no relatório, para que a Task 2 saiba o alvo.

- [ ] **Step 6: Commit**

```bash
git add worker/migrations/0014_comprovante_na_aplicacao.sql worker/test/migracoes.test.js
git commit -m "feat: migracao 0014 tira o comprovante do conjunto"
```

---

### Task 2: Backend — o conjunto deixa de aceitar comprovante

**Files:**
- Modify: `worker/src/routes/conjuntos.js` (POST e PUT deixam de ler comprovante)
- Modify: `worker/src/lib/serializers.js` (`serializeConjunto` perde os três campos)
- Test: `worker/test/conjuntos.test.js`

**Interfaces:**
- Consumes: `lerComprovante(body)` de `worker/src/routes/conjuntos.js` — continua existindo porque `putEstrategia` a usa; apenas deixa de ser chamada pelas rotas de conjunto.
- Produces: `serializeConjunto(row)` sem `comprovante_numero`, `comprovante_data`, `comprovante_horario`.

- [ ] **Step 1: Escrever o teste que falha**

```js
it('ignora comprovante enviado ao criar conjunto', async () => {
  const res = await SELF.fetch('https://x/api/conjuntos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nome: 'Sem comprovante', loteria: 'quina',
      estrategia: { tipo: 'SIMPLES' },
      comprovante_numero: '999', comprovante_data: '2026-12-20', comprovante_horario: '19:30',
      jogos: [[1, 2, 3, 4, 5]],
    }),
  });
  expect(res.status).toBe(201);
  const { conjunto } = await res.json();
  expect(conjunto).not.toHaveProperty('comprovante_numero');
  expect(conjunto).not.toHaveProperty('comprovante_data');
  expect(conjunto).not.toHaveProperty('comprovante_horario');
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `cd worker && npx vitest run test/conjuntos.test.js -t "ignora comprovante"`
Expected: FAIL — hoje a rota grava e o serializador devolve os campos.

- [ ] **Step 3: Implementar**

Em `worker/src/routes/conjuntos.js`, remover a chamada a `lerComprovante` e os três campos das listas de colunas e valores do `INSERT` e do `UPDATE`. **Conferir à mão que a contagem de `?` bate com a de valores** depois da remoção — foi exatamente aqui que um erro de alinhamento quase passou na entrega anterior. Em `worker/src/lib/serializers.js`, remover os três campos de `serializeConjunto`.

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `cd worker && npx vitest run test/conjuntos.test.js`
Expected: PASS. Remover ou reescrever os testes que afirmavam o contrário (que o conjunto guarda comprovante) — eles afirmam a regra antiga; deixá-los seria manter dois contratos.

- [ ] **Step 5: Commit**

```bash
git add worker/src/routes/conjuntos.js worker/src/lib/serializers.js worker/test/conjuntos.test.js
git commit -m "feat: conjunto deixa de guardar comprovante"
```

---

### Task 3: Backend — comprovante por conjunto aplicado

**Files:**
- Modify: `worker/src/routes/jogos.js` (`aplicarConjuntos`)
- Modify: `worker/src/lib/serializers.js` (dividir o serializador de aposta)
- Modify: `worker/src/routes/boloes.js` (detail usa a versão admin)
- Test: `worker/test/jogos.test.js`, `worker/test/publico.test.js`

**Interfaces:**
- Consumes: `lerComprovante` de `worker/src/routes/conjuntos.js`, exportada para reúso; `planAplicarConjuntos` de `worker/src/lib/conjuntos.js`.
- Produces: `serializeAposta(row)` → público, só número/data/horário; `serializeApostaAdmin(row)` → o mesmo **mais** `conjunto_id`.

- [ ] **Step 1: Escrever os testes que falham**

```js
it('grava o comprovante digitado em cada conjunto aplicado', async () => {
  // ... cria bolao e dois conjuntos (c1, c2) com jogos
  const res = await SELF.fetch(`https://x/api/boloes/${bolaoId}/jogos/conjuntos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conjuntos: [
        { id: 'c1', comprovante_numero: '111', comprovante_data: '2026-12-20', comprovante_horario: '19:30' },
        { id: 'c2' },  // sem comprovante: valido, nao vira aposta
      ],
    }),
  });
  expect(res.status).toBe(200);

  const apostas = await env.DB.prepare(
    `SELECT ordem, conjunto_id, comprovante_numero FROM bolao_apostas WHERE bolao_id=? ORDER BY ordem`
  ).bind(bolaoId).all();
  expect(apostas.results).toHaveLength(1);           // so c1 tinha comprovante
  expect(apostas.results[0].conjunto_id).toBe('c1'); // vinculo gravado
  expect(apostas.results[0].comprovante_numero).toBe('111');
});

it('recusa data de comprovante fora do formato', async () => {
  const res = await SELF.fetch(`https://x/api/boloes/${bolaoId}/jogos/conjuntos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conjuntos: [{ id: 'c1', comprovante_data: '20/12/2026' }] }),
  });
  expect(res.status).toBe(400);
});

it('nao grava comprovante feito so de espacos', async () => {
  // envia comprovante_numero: '   ' e espera ZERO linhas em bolao_apostas:
  // uma aposta em branco seria publicada como prova de aposta inexistente
});
```

Em `worker/test/publico.test.js`, estender o teste-sentinela:

```js
it('a rota publica nao expoe id de conjunto', async () => {
  // aplica um conjunto com comprovante, busca /api/public/boloes/:codigo
  const texto = JSON.stringify(await res.json());
  expect(texto).not.toContain('conjunto_id');
  expect(texto).not.toContain(conjuntoId);   // nem o valor do id
  expect(texto).not.toContain('ENSAIO-A');   // nem o nome
});
```

- [ ] **Step 2: Rodar e confirmar que falham**

Run: `cd worker && npx vitest run test/jogos.test.js test/publico.test.js`
Expected: FAIL — a rota ainda lê `conjunto_ids` e não existe `conjunto_id`.

- [ ] **Step 3: Implementar**

Em `worker/src/routes/jogos.js`, `aplicarConjuntos`:

```js
const lista = body.conjuntos;
if (!Array.isArray(lista) || lista.length === 0) {
  throw new ApiError(400, 'Escolha ao menos um conjunto de jogos.');
}
if (!lista.every(c => c && typeof c.id === 'string' && c.id)) {
  throw new ApiError(400, 'Identificador de conjunto inválido.');
}
if (lista.length > MAX_CONJUNTOS_POR_APLICACAO) {
  throw new ApiError(400, `Escolha no máximo ${MAX_CONJUNTOS_POR_APLICACAO} conjuntos por vez.`);
}
// Valida cada comprovante com a mesma funcao das outras rotas, para que
// '20/12/2026' e '2026-13-45' sejam recusados aqui tambem.
const comprovantes = lista.map(c => lerComprovante(c));
const ids = lista.map(c => c.id);
```

A aposta passa a nascer do que foi digitado, não do conjunto: para cada posição `i`, se `comprovantes[i]` tiver ao menos um campo não vazio, inserir em `bolao_apostas` com `conjunto_id = ids[i]` e a `ordem` sequencial. **Mesmo batch** dos jogos, e o `DELETE FROM bolao_apostas WHERE bolao_id=?` continua vindo antes dos `INSERT`.

**Atenção à numeração:** a `ordem` é sequencial nas apostas gravadas (1, 2, 3…), não o índice do conjunto na lista. Um buraco na numeração **não** quebraria o índice único — ele só impede duplicata — então um buraco passaria em silêncio. Numerar com um contador próprio das apostas gravadas, não com `i + 1`.

Em `worker/src/lib/serializers.js`, dividir:

```js
// O publico ve a prova da aposta, nunca de qual conjunto ela veio: nome e id
// de conjunto sao dados do organizador. Ha teste-sentinela sobre isto.
export function serializeAposta(row) { /* numero, data, horario */ }

// So para o admin, atras do Cloudflare Access.
export function serializeApostaAdmin(row) {
  return { ...serializeAposta(row), conjunto_id: row.conjunto_id ?? null };
}
```

Em `worker/src/routes/boloes.js`, trocar o `map(serializeAposta)` por `map(serializeApostaAdmin)`. **Não tocar em `worker/src/routes/public.js`.**

Se `lerComprovante` ainda não estiver exportada de `worker/src/routes/conjuntos.js`, exportá-la — ou, melhor, movê-la para `worker/src/lib/` junto das outras funções puras, já que não acessa banco.

- [ ] **Step 4: Rodar e confirmar que passam**

Run: `cd worker && npx vitest run`
Expected: PASS — a suíte inteira, incluindo os testes das Tasks 1 e 2.

- [ ] **Step 5: Provar que o teste-sentinela discrimina**

Acrescentar `conjunto_id` temporariamente a `serializeAposta` (a versão pública), rodar `npx vitest run test/publico.test.js` e confirmar que **falha**. Desfazer. Um sentinela que passa dos dois jeitos não protege nada.

- [ ] **Step 6: Commit**

```bash
git add worker/src/routes/jogos.js worker/src/lib/serializers.js worker/src/routes/boloes.js worker/test/
git commit -m "feat: comprovante por conjunto aplicado ao bolao"
```

---

### Task 4: Admin — a tela 🎲 Conjuntos perde os três campos

**Files:**
- Modify: `worker/public/index.html`

**Interfaces:**
- Consumes: o contrato da Task 2 — `POST /api/conjuntos` ignora comprovante.
- Produces: nenhuma função nova.

- [ ] **Step 1: Remover os campos do formulário**

Tirar os três `<input>` de comprovante da aba 🎲 Conjuntos e, do JavaScript, toda leitura e escrita de `cj-comprovante-numero`, `cj-comprovante-data`, `cj-comprovante-horario` — inclusive onde Duplicar e a edição os preenchiam. Procurar por `cj-comprovante` e não deixar referência órfã: um `document.getElementById(...)` para id que não existe mais devolve `null` e quebra a tela no `.value`.

- [ ] **Step 2: Ajustar os textos que mencionam o comprovante**

O toast de `salvarJogosComoConjunto()` deixa de prometer que o comprovante se completa na tela 🎲 Conjuntos — agora ele pertence à aplicação. O rótulo de Duplicar deixa de falar em "comprovante em branco".

- [ ] **Step 3: Conferir no navegador**

Abrir a aba 🎲 Conjuntos, criar um conjunto e editá-lo. Confirmar no console que **não** há erro, e que o conjunto salva e reabre.

- [ ] **Step 4: Rodar a suíte**

Run: `cd worker && npx vitest run`
Expected: PASS. `publico-formatacao.test.js` extrai o `<script>` da página pública — não desta — mas rodar a suíte inteira confirma que nada mais quebrou.

- [ ] **Step 5: Commit**

```bash
git add worker/public/index.html
git commit -m "feat(admin): tela de conjuntos sem campos de comprovante"
```

---

### Task 5: Admin — seletor que busca e adiciona um conjunto por vez

**Files:**
- Modify: `worker/public/index.html`

**Interfaces:**
- Consumes: `conjuntosCache`, `escapeHtmlAdmin`, e o contrato `conjuntos: [{ id, comprovante_* }]` da Task 3.
- Produces: `conjuntosEscolhidos(prefixo)` passa a devolver **objetos** `{ id, comprovante_numero, comprovante_data, comprovante_horario }` em vez de ids. Todo chamador precisa acompanhar.

- [ ] **Step 1: Substituir a lista de checkboxes**

Trocar o corpo de `atualizarSeletorConjuntos(prefixo)` por: um `<input>` de busca, um `<select>` (ou datalist) com os conjuntos que casam, um botão **Adicionar**, e um contêiner para os adicionados. O filtro continua sendo `c.loteria === loteria && !c.arquivado_em` — **os conjuntos da loteria do bolão, e só eles**. A lista de candidatos ganha `max-height` com rolagem, para não crescer sem limite.

- [ ] **Step 2: Renderizar cada item adicionado**

Cada linha mostra nome, `total_jogos`, os três campos de comprovante e um botão remover. Escapar o nome com `escapeHtmlAdmin` — a lista vem do banco. Guardar o estado (id + os três valores, na ordem de adição) numa estrutura por prefixo, como `ordemConjuntosMarcados` fazia.

- [ ] **Step 3: Permitir o mesmo conjunto duas vezes**

Adicionar o mesmo conjunto de novo é válido — são duas apostas das mesmas dezenas, em momentos diferentes. A chave do item na lista é a posição, não o id.

- [ ] **Step 4: Trocar a loteria limpa a lista**

Ao mudar a loteria do bolão, esvaziar busca e adicionados: eles deixaram de ser elegíveis. Sem isso, um conjunto de Quina seguiria marcado num bolão virado para Mega-Sena, e o servidor o recusaria com um 400 que a tela não explica.

- [ ] **Step 5: Atualizar os chamadores**

`conjuntosEscolhidos` agora devolve objetos. Procurar **todos** os pontos que montavam `conjunto_ids` e passá-los para `conjuntos`. Incluir `inserirDeConjunto` e o fluxo do modal 🎱 Jogos.

- [ ] **Step 6: Avisar quando faltar comprovante**

Ao salvar com algum conjunto sem nenhum dos três campos, um `confirm` diz quantas apostas ficarão sem prova na página pública e pede confirmação. Cancelar **não grava nada**. Este aviso se soma ao de jogos repetidos e ao de perda de apostas que já existem — fundi-los num `confirm` só, como `avisarAplicarConjuntos` já faz, em vez de empilhar três caixas.

- [ ] **Step 7: Conferir no navegador**

Criar um bolão, buscar, adicionar dois conjuntos, preencher comprovante só no primeiro, salvar, confirmar o aviso. Reabrir o bolão e verificar que a lista volta preenchida e que corrigir um número funciona. Conferir o console a cada passo.

- [ ] **Step 8: Rodar a suíte e commit**

Run: `cd worker && npx vitest run`

```bash
git add worker/public/index.html
git commit -m "feat(admin): seletor de conjuntos com busca e comprovante por item"
```

---

### Task 6: Documentação

**Files:**
- Modify: `docs/funcionalidade-conjuntos-jogos.md`
- Modify: `docs/checklist-deploy.md`

- [ ] **Step 1: Atualizar a descrição da funcionalidade**

Onde o documento disser que o conjunto guarda o comprovante, corrigir: o conjunto é modelo reutilizável e o comprovante pertence a cada aplicação. Descrever o seletor novo. Corrigir a seção 5.1, que hoje afirma que a confirmação informa contagens "se o bolão já tiver jogos ou comprovante" — com jogos e nenhum comprovante não há contagem.

- [ ] **Step 2: Acrescentar a 0014 ao checklist de deploy**

Incluir a migração 0014 na sequência, com a observação de que ela é `DROP COLUMN` mais `ADD COLUMN` — sem recriação de tabela, portanto sem o cuidado de cascata que a 0012 exigiu. Registrar que o ensaio da 0012 em staging confirmou que os itens sobrevivem.

- [ ] **Step 3: Commit**

```bash
git add docs/
git commit -m "docs: comprovante por conjunto aplicado"
```
