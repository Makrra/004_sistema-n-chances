# Conjuntos de jogos — comprovante por conjunto aplicado

Data: 2026-12-23, revisto em 2026-12-24
Branch: `002_implementacoes/conjuntos-como-aposta`
Status: revisão aprovada em conversa, implementação em curso
Revisa: `docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md`

## 0. Revisão de 2026-12-24 — o comprovante sai do conjunto

Esta seção foi escrita depois que a primeira versão foi testada em staging, e
**desfaz a inversão central da seção 1**. Onde o texto adiante disser que o
conjunto "é a aposta registrada", vale o que está aqui.

O uso real mostrou que **o mesmo conjunto é apostado em momentos diferentes**:
as mesmas dezenas valem para vários concursos, cada aposta com seu comprovante.
Pôr o comprovante dentro do conjunto obrigava a duplicá-lo a cada aposta, o que
transforma uma biblioteca de dez conjuntos numa lista de cinquenta quase-iguais.

O comprovante pertence, portanto, **à aplicação do conjunto a um bolão**, não ao
conjunto:

| O que muda | De | Para |
| --- | --- | --- |
| Onde o organizador digita o comprovante | Tela 🎲 Conjuntos | Cadastro do bolão, por conjunto aplicado |
| Onde o comprovante é gravado | `conjuntos_jogos` | `bolao_apostas` (já existia), com o que foi digitado |
| Reaproveitar um conjunto | Duplicar e preencher comprovante novo | Aplicar o mesmo conjunto de novo, com outro comprovante |
| Vínculo aposta ↔ conjunto | Nenhum, de propósito | `conjunto_id` na aposta, nunca serializado ao público |

**O que não muda:** os três campos continuam sendo número, data e horário; o
comprovante segue **opcional** (sem ele, a tela avisa que aquela aposta fica sem
prova pública); a página pública continua exatamente como a seção 7 descreve; e
as regras de consistência da seção 6 (trocar os jogos apaga as apostas e o
comprovante legado) seguem valendo, pelo mesmo motivo de sempre.

**O `conjunto_id` é uma concessão consciente.** A primeira versão dispensava o
vínculo porque o que não é gravado não pode vazar, e esta funcionalidade já
vazou uma vez. Com ele, a proteção deixa de ser estrutural e passa a depender do
serializador mais o teste-sentinela. A troca foi aceita para que o organizador
possa reabrir um bolão e corrigir um número digitado errado sem reaplicar tudo.
A FK usa `ON DELETE SET NULL`: apagar um conjunto não pode apagar a prova de uma
aposta que foi mesmo feita.

## 1. Problema

A biblioteca de conjuntos está no ar desde 2026-12-13 e funciona, mas o uso
real mostrou três lacunas e uma inversão.

**O comprovante não cabe onde está.** Hoje o número do comprovante, a data e o
horário da aposta moram em `bolao_estrategias`, digitados no modal 🎱 Jogos do
bolão. Quem monta o conjunto na lotérica tem o comprovante em mãos naquele
momento — e precisa digitá-lo de novo, bolão por bolão, longe de onde montou
os jogos.

**Bolões de terceiros não têm tipo.** Quando o organizador entra num bolão de
outra pessoa, não há estratégia a declarar nem dezenas-base a informar; os
quatro tipos existentes (`SIMPLES`, `SURPRESINHA`, `DESDOBRAMENTO`,
`FECHAMENTO`) todos mentem um pouco.

**Um bolão guarda um comprovante só.** `bolao_estrategias` é uma linha por
bolão. Mas um bolão pode reunir apostas feitas em momentos diferentes, cada
uma com seu comprovante, e hoje não há onde guardá-las.

**Jogos repetidos só são pegos na aplicação.** `planAplicarConjuntos` detecta
dezenas repetidas quando conjuntos são aplicados a um bolão
(`worker/src/lib/conjuntos.js`), mas digitar a mesma linha duas vezes no
cadastro — de um conjunto ou dos jogos de um bolão — grava as duas em silêncio.

A inversão: para resolver a primeira lacuna, o conjunto deixa de ser
"biblioteca reutilizável" e passa a ser **a aposta registrada** — jogos,
estratégia e comprovante juntos, representando uma aposta real feita na
lotérica.

## 2. Decisões tomadas

| Decisão | Escolha |
| --- | --- |
| Onde mora o comprovante | ~~No conjunto~~ → na aplicação do conjunto ao bolão (seção 0) |
| Como reaproveitar um conjunto | ~~Duplicando-o~~ → aplicando-o de novo, com outro comprovante (seção 0) |
| "Bolões Terceiros" | Quinto **tipo de estratégia**, ao lado dos quatro atuais |
| Quantos comprovantes por bolão | Vários — um por conjunto aplicado |
| Como a página pública mostra | Lista de comprovantes num bloco à parte; jogos seguem em lista única |
| Bolões que já estão no ar | Continuam exibindo o comprovante que têm; nada some |
| Estratégia no modal 🎱 Jogos | Sai. Estratégia e comprovante passam a vir só dos conjuntos |
| Campo de digitar jogos no bolão | **Fica.** O bolão segue aceitando jogos digitados direto |
| Jogos repetidos na própria lista | Avisa e o organizador decide: remover ou manter (mesmo padrão já adotado) |

### Decisões de projeto embutidas

- **Convivência, não migração.** As três colunas de comprovante de
  `bolao_estrategias` permanecem e viram legado: exibidos enquanto o bolão não
  tem apostas novas, e zerados assim que os jogos são trocados (ver a seção 6,
  "O comprovante legado tambem e apagado"). Nenhum bolão
  existente é reescrito. Foi o preço de "o que está no ar continua aparecendo",
  e o preço é dois lugares guardando comprovante.
- **A aposta gravada no bolão é cópia, sem vínculo com o conjunto.** Mesmo
  princípio que já vale para os jogos: o bolão é registro histórico. A tabela
  nova não guarda `conjunto_id` nem nome do conjunto — e isso também é o que
  mantém intacta a regra de privacidade da página pública (seção 7).
- **"Manter repetidos" continua sendo uma escolha legítima.** Num bolão de
  terceiros, duas apostas idênticas podem ter sido feitas de verdade na
  lotérica. O sistema avisa, não proíbe.
- **Identidade do jogo é o conjunto de dezenas, não a ordem digitada.**
  `3 7 15` e `15 3 7` são o mesmo jogo. É o que `chaveJogo` já faz.

### Fora de escopo, de propósito

- Migrar os comprovantes antigos de `bolao_estrategias` para a tabela nova.
- Agrupar os jogos da página pública por comprovante de origem. Foi
  considerado e recusado: exigiria guardar a origem de cada jogo e quebraria a
  ordenação por acertos.
- Remover a rota `PUT /api/boloes/:id/estrategia`. Ela deixa de ser chamada
  pela tela, mas continua sendo o único caminho para os bolões legados e é
  usada pelos testes.

## 3. Modelo de dados

### 3.1 Comprovante no conjunto — revertido (seção 0)

A migração 0011 acrescentou `comprovante_numero`, `comprovante_data` e
`comprovante_horario` a `conjuntos_jogos`. A revisão de 2026-12-24 **remove as
três**: o conjunto volta a ser modelo reutilizável e não guarda comprovante.

A remoção é uma migração nova, não uma alteração da 0011 — a 0011 já foi
aplicada em staging, e migração aplicada não se reescreve. `ALTER TABLE ... DROP
COLUMN` basta: nenhuma das três participa de índice ou `CHECK`, então não há
recriação de tabela e, portanto, nenhum risco de cascata (ver 3.2).

Nada se perde: em produção nenhuma das migrações desta entrega foi aplicada, e
em staging as colunas só tiveram dados de ensaio, já removidos.

### 3.2 Tipo `TERCEIROS` (migração com recriação)

O SQLite não altera um `CHECK` no lugar. Duas tabelas precisam ser recriadas
pelo padrão já usado na migração 0005 (tabela `_new`, `INSERT ... SELECT`,
`DROP`, `RENAME`):

- `conjuntos_jogos.estrategia_tipo`
- `bolao_estrategias.tipo`

O novo `CHECK` passa a ser
`IN ('SIMPLES','DESDOBRAMENTO','FECHAMENTO','SURPRESINHA','TERCEIROS')`.

**Cuidado de ordem:** a recriação de `conjuntos_jogos` precisa acontecer
**depois** do `ADD COLUMN` da seção 3.1, ou o `INSERT ... SELECT` perde as
colunas novas. Alternativa aceita: fazer tudo numa recriação só.

**Cuidado de integridade:** `conjunto_jogos_itens` referencia
`conjuntos_jogos(id)` com `ON DELETE CASCADE`, e **o D1 aplica migrações com as
foreign keys LIGADAS** (`PRAGMA foreign_keys = 1`). O `DROP TABLE` da recriação
apaga em cascata os itens de todos os conjuntos, e `PRAGMA defer_foreign_keys`
não ajuda — ele adia a checagem, não a cascata.

Este parágrafo afirmava o contrário ("o D1 as mantém desligadas por padrão").
Era falso, e foi corrigido depois que o teste da Task 1 falhou provando a
cascata. A premissa vale para **qualquer** migração futura que recrie uma
tabela referenciada com `ON DELETE CASCADE` — `boloes` inclusive.

A solução adotada: copiar `conjunto_jogos_itens` para uma tabela auxiliar sem
foreign key antes do `DROP`, e devolver as linhas depois do `RENAME`. Este é o
risco mais alto desta entrega, e o teste que o cobre (seção 8, item 4) foi
verificado em execução: removida a proteção, ele é o único teste da suíte que
falha.

### 3.3 Apostas registradas no bolão (tabela nova)

```sql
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

Forma deliberadamente paralela à de `jogos` (`id`, `bolao_id`, `ordem`,
`criado_em`), pelo mesmo motivo: a aplicação de conjuntos vira um mapeamento
linha a linha.

~~Sem `conjunto_id`: é cópia, e o vínculo não pode existir (seção 7).~~

Revisto em 2026-12-24 (seção 0): a tabela ganha
`conjunto_id TEXT REFERENCES conjuntos_jogos(id) ON DELETE SET NULL`, para que o
admin saiba qual aposta veio de qual conjunto e permita corrigir o comprovante
depois. `serializeAposta` **nunca** o inclui, e o teste-sentinela da seção 7
passa a provar a ausência também do id.

## 4. Regra de negócio

### 4.1 Aplicar conjuntos a um bolão

`POST /api/boloes/:id/jogos/conjuntos` continua com o comportamento atual
(concatenar na ordem escolhida, 409 em repetidos, `duplicados: remover|manter`)
e ganha uma responsabilidade: gravar as apostas.

No **mesmo `env.DB.batch()`** que já grava os jogos, acrescenta:

1. `DELETE FROM bolao_apostas WHERE bolao_id = ?`
2. Um `INSERT` por conjunto aplicado **que tenha ao menos um dos três campos
   de comprovante preenchido**, na ordem da escolha, `ordem` começando em 1.

Conjunto sem nenhum campo de comprovante não gera linha. A atomicidade
continua sendo por construção: o 409 de repetidos retorna antes do batch e não
grava nada.

`resolverEstrategia` não muda de assinatura. Com tipo único, mantém o tipo e
junta as descrições; com tipos divergentes, cai em `SIMPLES` com a descrição
genérica `'Jogos de mais de um tipo de estratégia.'` — que **continua sem
nomear os conjuntos** (foi um vazamento de privacidade real, corrigido em
`ecc350b`, e o teste que o protege permanece).

`TERCEIROS` entra nessa regra como qualquer outro tipo: dois conjuntos
`TERCEIROS` dão um bolão `TERCEIROS`; misturado com outro tipo, cai em
`SIMPLES`.

### 4.2 Dezenas-base e `TERCEIROS`

Ao escolher `TERCEIROS`, o campo de dezenas-base some da tela e
`estrategia_dezenas_base` grava `null`. O servidor **não** confia nisso: ao
receber `tipo = 'TERCEIROS'`, descarta qualquer `dezenas_base` que venha no
corpo, em vez de rejeitar a requisição — é um campo que a tela já não oferece,
e rejeitar só criaria um erro que o organizador não consegue explicar.

### 4.3 Jogos repetidos na própria lista

A detecção que hoje está embutida em `planAplicarConjuntos` é extraída para
uma função pura em `worker/src/lib/conjuntos.js`:

```js
// Recebe a lista de jogos na ordem digitada; devolve só os que se repetem.
// A chave é chaveJogo(dezenas): a ordem digitada não importa.
export function detectarRepetidos(jogos) // -> [{ dezenas, vezes, linhas: [n, ...] }]
```

`linhas` guarda os números de linha (1-based) de **todas** as ocorrências, para
a mensagem poder dizer "linhas 2 e 7". `planAplicarConjuntos` passa a chamá-la,
para que exista uma só definição de "repetido" no sistema. O relatório que
`planAplicarConjuntos` já devolve (com `conjuntos: [nomes]`) é preservado: ele
enriquece o resultado de `detectarRepetidos` com a origem, em vez de recontar.

Três caminhos passam a verificar:

| Caminho | Hoje | Depois |
| --- | --- | --- |
| `PUT /api/boloes/:id/jogos` | só valida cada linha | + repetidos |
| `POST /api/conjuntos` e `PUT /api/conjuntos/:id` | só valida cada linha | + repetidos |
| `POST /api/boloes/:id/jogos/conjuntos` | já verifica | inalterado, via função extraída |

Contrato dos dois primeiros, copiado do que já existe no terceiro:

- Sem `duplicados` no corpo, ou `duplicados: 'avisar'`, havendo repetidos:
  responde **409** com `{ ok: false, duplicados: [...] }`, sem gravar nada.
- `duplicados: 'remover'`: grava mantendo a primeira ocorrência de cada jogo.
- `duplicados: 'manter'`: grava tudo como veio.
- Qualquer outro valor: **400**, como já faz `aplicarConjuntos` — um
  `'remove'` digitado errado não pode gravar repetidos em silêncio.

## 5. API

Nenhuma rota nova. O que muda:

| Rota | Mudança |
| --- | --- |
| `POST /api/conjuntos` | aceita `tipo: 'TERCEIROS'`; aceita `duplicados` e pode responder 409. ~~Comprovante~~ — removido na seção 0 |
| `PUT /api/conjuntos/:id` | idem |
| `GET /api/conjuntos`, `GET /api/conjuntos/:id` | ~~traz o comprovante~~ — removido na seção 0 |
| `PUT /api/boloes/:id/jogos` | aceita `duplicados` e pode responder 409 |
| `PUT /api/boloes/:id/estrategia` | aceita `tipo: 'TERCEIROS'`; deixa de ser chamada pela tela |
| `POST /api/boloes/:id/jogos/conjuntos` | grava `bolao_apostas` no mesmo batch. Revisto (seção 0): o corpo passa de `conjunto_ids: [id]` para `conjuntos: [{ id, comprovante_numero, comprovante_data, comprovante_horario }]`, e a aposta recebe o que foi **digitado**, não o que o conjunto guardava |
| `GET /api/boloes/:id` | devolve `apostas`, cada uma com `conjunto_id`, para a tela permitir corrigir o comprovante |
| `GET /api/public/boloes/:codigo` | devolve `apostas: [...]` (seção 7) |

`serializeConjunto` ganha os três campos. `TIPOS_ESTRATEGIA`
(`worker/src/routes/conjuntos.js:10`) e a lista literal em `putEstrategia`
(`worker/src/routes/jogos.js:31`) ganham `TERCEIROS` — e o plano deve notar que
são **duas** listas, hoje duplicadas; unificá-las numa constante compartilhada
faz parte desta entrega.

## 6. Admin (`worker/public/index.html`)

### Página 🎲 Conjuntos

- ~~Três campos novos no formulário~~ — **removidos na revisão de 2026-12-24**
  (seção 0). O conjunto não guarda comprovante; os três campos passam para o
  cadastro do bolão, por conjunto aplicado (ver "Seletor de conjuntos" abaixo).
- `TERCEIROS` entra no `<select>` de tipo com o rótulo **Bolão de terceiros**.
  Ao escolhê-lo, o campo `cj-dezenas-base` é escondido e seu valor ignorado.
- Botão **Duplicar** em cada conjunto da lista: abre o formulário preenchido
  com nome `"<nome> (cópia)"`, mesma loteria, mesma estratégia e mesmos jogos.
  Deixa de ser o meio de reaproveitar uma aposta (isso agora é aplicar o mesmo
  conjunto de novo) e passa a servir para criar uma variação dos jogos.
- `revalidarJogosConjunto()` já valida o textarea ao vivo em
  `cj-jogos-status`; passa a apontar também as linhas repetidas, como aviso
  (não impede digitar).

### Seletor de conjuntos (revisão de 2026-12-24)

Vale onde quer que o organizador aplique conjuntos: no cadastro de um bolão
novo e no modal 🎱 Jogos de um bolão existente. Substitui a lista de
checkboxes de hoje, que cresce sem limite e empurra o resto do formulário para
fora da tela.

- **Buscar e adicionar um por vez.** Um campo de busca filtra por nome e um
  botão adiciona o conjunto escolhido à lista abaixo. A busca enxerga **apenas
  os conjuntos da loteria do bolão**, não arquivados — o mesmo filtro que
  `atualizarSeletorConjuntos` já aplica hoje. Trocar a loteria do bolão limpa a
  busca e os já adicionados, porque deixaram de ser elegíveis.
- **Cada item adicionado mostra** o nome do conjunto, a quantidade de jogos, os
  três campos de comprovante (número, data, horário) e um botão para remover.
- **A ordem de adição é a ordem das apostas** (`bolao_apostas.ordem`), como a
  ordem de marcação era antes.
- **O comprovante é opcional.** Ao salvar com algum conjunto sem comprovante, a
  tela avisa que aquela aposta ficará sem prova na página pública e pede
  confirmação. Cancelar não grava nada.
- **Reabrir para corrigir.** Num bolão que já tem apostas, a lista vem
  preenchida a partir de `GET /api/boloes/:id` (que devolve `apostas` com
  `conjunto_id`), para que um número digitado errado seja corrigido sem
  reaplicar tudo.
- **Um mesmo conjunto pode aparecer duas vezes** na lista, com comprovantes
  diferentes: são duas apostas das mesmas dezenas, em momentos diferentes. Os
  jogos, porém, são os mesmos — a detecção de repetidos avisa, e o organizador
  decide remover ou manter, como em qualquer outra aplicação.

### Modal 🎱 Jogos de um bolão

- **Saem:** `jg-estrategia-tipo`, `jg-dezenas-base`, `jg-estrategia-desc`,
  `jg-comprovante-numero`, `jg-comprovante-data`, `jg-comprovante-horario`, e
  o botão que salvava a estratégia.
- **Ficam:** o seletor de conjuntos, o textarea `jg-jogos-textarea` com seu
  preview, e o resultado do sorteio.
- `renderJogosPreview()` passa a marcar as linhas repetidas no preview.
- `salvarJogosComoConjunto()` lê hoje os campos de estratégia que vão sumir.
  Passa a criar o conjunto com `tipo: 'SIMPLES'`, sem dezenas-base e sem
  descrição, e o toast de sucesso diz que a estratégia se completa na tela
  🎲 Conjuntos. (Revisão de 2026-12-24: não há mais comprovante a mencionar
  aqui — ele pertence à aplicação, não ao conjunto.)
- Ao salvar jogos, havendo repetidos, um `confirm` mostra as linhas e oferece
  remover ou manter — mesmo texto e mesma mecânica do aviso que já existe na
  aplicação de conjuntos.

### Consequência aceita

Um bolão cujos jogos foram digitados à mão, sem aplicar conjunto nenhum, não
tem comprovante para exibir. Depois da revisão de 2026-12-24 o motivo mudou — o
comprovante não nasce mais no conjunto — mas a consequência é a mesma: os campos
de comprovante vivem no seletor de conjuntos, e sem conjunto aplicado não há
aposta a registrar. A saída, quando o organizador quiser a prova pública, segue
sendo cadastrar o conjunto e aplicá-lo.

### Salvar jogos digitados apaga as apostas registradas

Esta seção foi acrescentada durante a execução, depois que a implementação da
Task 6 expôs um furo no desenho acima.

Como o campo de digitar jogos continua existindo no bolão, existe esta
sequência: o organizador aplica conjuntos (o bolão ganha jogos **e** os
comprovantes das apostas), depois corrige uma dezena digitando à mão. O
`PUT /api/boloes/:id/jogos` substituía os jogos sem tocar em `bolao_apostas` —
e a página pública passava a exibir comprovantes de apostas que não
correspondem mais aos jogos mostrados. É exatamente a **prova falsa** que o
desenho inteiro existe para evitar: o comprovante só vale como prova enquanto
atesta *aqueles* jogos.

Regra: `putJogos` **apaga as apostas registradas do bolão**, no mesmo
`env.DB.batch()` em que substitui os jogos. Jogos digitados à mão não têm
comprovante, por definição — é a mesma regra da subseção anterior, aplicada ao
caso em que já havia apostas.

Como isso descarta dado que o organizador digitou, a tela avisa antes
(seção 6, modal 🎱 Jogos): salvar jogos digitados num bolão que tem apostas
registradas pede confirmação, dizendo que os comprovantes serão removidos. O
servidor apaga de qualquer forma — a confirmação é cortesia da tela, não a
garantia. Recuperar é refazer: aplicar os conjuntos de novo.

### O comprovante legado tambem e apagado

Acrescentado na mesma revisao, pelo mesmo motivo.

Os campos `comprovante_*` de `bolao_estrategias` sao o comprovante unico que a
versao anterior gravava, e a secao 7 manda exibi-los quando `apostas` vier
vazio. Eles sofrem do mesmo problema: num bolao que ainda tenha comprovante
antigo, salvar jogos digitados -- ou aplicar conjuntos sem comprovante --
deixaria esse comprovante publicado sobre jogos que nao sao mais os dele.

Regra: `putJogos` e `aplicarConjuntos` zeram `bolao_estrategias.comprovante_numero`,
`comprovante_data` e `comprovante_horario` no mesmo lote em que trocam os jogos.
A consequencia e deliberada: um bolao legado que receba jogos novos perde o
comprovante antigo, e passa a exibir so os comprovantes dos conjuntos aplicados,
que sao os que de fato correspondem aos jogos publicados.

## 7. Página pública (`worker/public/jogos-e-resultado.html`)

`detailPublico` passa a devolver `apostas`, lido de `bolao_apostas` ordenado
por `ordem`, contendo **apenas** os três campos de comprovante. Nunca o id ou o
nome do conjunto de origem — não existem na tabela, justamente para que não
possam vazar.

Dentro do card **Estratégia**, um bloco novo lista as apostas, uma por linha:

```
Apostas registradas
Comprovante nº 1234567890 · 14/12/2026 · 19:32
Comprovante nº 1234567899 · 15/12/2026 · 08:05
```

Os jogos seguem como hoje: lista única, ordenada por acertos quando há
resultado. Nada muda ali.

**Compatibilidade:** quando `apostas` vem vazio, a tela exibe o comprovante
antigo de `estrategia.comprovante_*`, exatamente como hoje. Quando `apostas`
tem linhas, ele é ignorado. Assim nenhum bolão publicado perde o que mostra.

`TIPO_ESTRATEGIA_LABEL` (`jogos-e-resultado.html:236`) ganha
`TERCEIROS: 'Bolão de terceiros'`.

A regra de ouro das rotas públicas não muda: nem telefone, nem nome de
participante, nem valor de participação, nem nome ou id de conjunto.

## 8. Testes

Cada item é um teste que falha antes da mudança:

1. **Comprovante no conjunto:** criar conjunto com os três campos, ler de
   volta por `GET /api/conjuntos/:id`, conferir os três.
2. **`TERCEIROS` aceito** em `POST /api/conjuntos` e em
   `PUT /api/boloes/:id/estrategia`.
3. **`TERCEIROS` descarta dezenas-base:** enviar `tipo: 'TERCEIROS'` com
   `dezenas_base` preenchido grava `null`, respondendo 2xx.
4. **A recriação das tabelas não perde dados:** um conjunto com jogos criado
   antes da migração continua com nome, estratégia, comprovante **e todos os
   seus itens** depois dela. Cobre o risco de cascade da seção 3.2.
5. **Várias apostas:** aplicar três conjuntos, dois com comprovante e um sem,
   gera exatamente duas linhas em `bolao_apostas`, na ordem da escolha.
6. **Reaplicar substitui:** aplicar de novo não acumula linhas antigas.
7. **Atomicidade:** uma aplicação que termina em 409 por repetidos não deixa
   nenhuma linha em `bolao_apostas`.
8. **Público devolve as apostas:** `GET /api/public/boloes/:codigo` traz
   `apostas` com os comprovantes.
9. **Privacidade (estende o teste existente):** o corpo da resposta pública,
   com dois conjuntos de nomes-sentinela aplicados, não contém nenhum dos dois
   nomes nem os ids — nem na descrição da estratégia, nem nas apostas.
10. **Legado continua aparecendo:** bolão com comprovante em
    `bolao_estrategias` e sem linhas em `bolao_apostas` continua devolvendo
    `estrategia.comprovante_numero`.
11. **`detectarRepetidos`** (teste de unidade): detecta repetição com ordens
    de digitação diferentes, reporta todas as linhas, e devolve vazio quando
    não há repetidos.
12. **Repetidos em `PUT /api/boloes/:id/jogos`:** sem `duplicados`, 409 e
    nada gravado; com `'remover'`, grava uma ocorrência; com `'manter'`, grava
    as duas; com valor inválido, 400.
13. **Repetidos em `POST /api/conjuntos` e `PUT /api/conjuntos/:id`:** os
    mesmos quatro casos.
14. **Aplicação de conjuntos inalterada:** os testes que já existem para o
    fluxo do 409 continuam passando depois da extração de
    `detectarRepetidos`.

A suíte está em 150 testes e roda com `npx vitest run` de dentro de `worker/`
(o projeto **não** tem script `vitest` no `package.json` — `npm run vitest`
falha).

## 9. Entrega

Migrações novas, nesta ordem:

- `0011_conjunto_comprovante.sql` — os três `ADD COLUMN` da seção 3.1.
- `0012_estrategia_terceiros.sql` — a recriação das duas tabelas da seção 3.2.
- `0013_bolao_apostas.sql` — a tabela da seção 3.3.

`docs/checklist-deploy.md` ganha as três linhas. `docs/funcionalidade-conjuntos-jogos.md`
é atualizado: o conjunto agora é a aposta, o comprovante mora nele, existe o
tipo "Bolão de terceiros", e o modal 🎱 Jogos não tem mais estratégia.

Diferente da entrega anterior, **esta não é puramente aditiva**: a 0012 recria
duas tabelas com dados reais em produção. O backup do D1 antes de aplicar
(`npm run db:backup:prod`) deixa de ser precaução e passa a ser obrigatório.
