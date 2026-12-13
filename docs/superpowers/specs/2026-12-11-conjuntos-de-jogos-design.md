# Conjuntos de jogos — biblioteca reutilizável

Data: 2026-12-11
Branch: `002_implementacoes/conjuntos-de-jogos`
Status: aprovado em conversa, pronto para o plano de implementação

## 1. Problema

Os jogos só existem dentro de um bolão. A tabela `jogos` tem
`bolao_id NOT NULL`, e não há como guardar um conjunto de dezenas fora de um
bolão.

Hoje o reaproveitamento se dá pelo botão **🔁 Replicar** de um bolão:
`replicarBolao()` preenche o formulário de novo bolão com os dados do antigo e,
na criação, `copiarJogosEstrategia()` copia os jogos e a estratégia do bolão de
origem. Funciona, mas o conjunto não tem nome nem vida própria — para
reaproveitar, o organizador precisa lembrar em qual bolão passado estava aquele
conjunto de dezenas.

O objetivo é promover "conjunto de jogos" a entidade de primeira classe: uma
biblioteca de conjuntos nomeados, por loteria, montada uma vez e escolhida na
criação do bolão.

## 2. Decisões tomadas

| Decisão | Escolha |
| --- | --- |
| Como criar um conjunto | Dos dois lados: tela própria para montar do zero **e** "Salvar como conjunto" dentro do modal 🎱 Jogos de um bolão |
| Conteúdo do conjunto | Jogos **e** estratégia (tipo, dezenas-base, descrição). Comprovante nunca |
| Quantos conjuntos por bolão | Vários, concatenados na ordem da escolha |
| Jogos repetidos entre conjuntos | O sistema avisa e o organizador decide: remover duplicados ou manter |

### Decisões de projeto embutidas

- **Loteria é obrigatória no conjunto.** Sem ela não há como validar as dezenas
  nem filtrar o seletor. Um conjunto de Lotofácil nunca aparece num bolão de
  Mega-Sena.
- **O conjunto é copiado, não referenciado.** As dezenas são gravadas em
  `jogos` do bolão. Editar o conjunto meses depois não altera bolões já
  criados: o bolão é registro histórico e a página pública confere os jogos
  contra o resultado do sorteio.
- **Excluir arquiva.** `arquivado_em` preenchido tira o conjunto do seletor e
  da lista; nada é apagado. Exclusão definitiva fica fora da v1 — é a operação
  sem volta.

### Fora de escopo, de propósito

Tabela de rastreio ligando bolão ↔ conjunto de origem ("este conjunto já foi
jogado em 7 bolões"). É útil e barata, mas não é necessária para o que foi
pedido, e entra depois sem mexer no que estiver feito.

## 3. Modelo de dados

Migração aditiva `worker/migrations/0010_conjuntos_jogos.sql`, apenas
`CREATE TABLE` e `CREATE INDEX` — não toca nenhuma tabela existente.

```sql
CREATE TABLE conjuntos_jogos (
  id            TEXT PRIMARY KEY,
  nome          TEXT NOT NULL,
  loteria       TEXT NOT NULL,
  estrategia_tipo         TEXT NOT NULL DEFAULT 'SIMPLES'
                            CHECK (estrategia_tipo IN ('SIMPLES','DESDOBRAMENTO','FECHAMENTO','SURPRESINHA')),
  estrategia_dezenas_base TEXT,   -- JSON, igual a bolao_estrategias
  estrategia_descricao    TEXT,
  observacao    TEXT,
  arquivado_em  TEXT,
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT
);
CREATE UNIQUE INDEX idx_conjuntos_nome ON conjuntos_jogos(loteria, nome);

CREATE TABLE conjunto_jogos_itens (
  id          TEXT PRIMARY KEY,
  conjunto_id TEXT NOT NULL REFERENCES conjuntos_jogos(id) ON DELETE CASCADE,
  ordem       INTEGER NOT NULL,
  dezenas     TEXT NOT NULL,      -- JSON, ex. "[3,7,15,22,41,44]"
  criado_em   TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_conjunto_itens_ordem ON conjunto_jogos_itens(conjunto_id, ordem);
```

Convenções seguidas, as mesmas de `0001_init.sql` e `0004`: IDs `TEXT` via
`crypto.randomUUID()` gerado no Worker; timestamps `TEXT` ISO 8601 escritos
pelo Worker; arrays como `TEXT` contendo JSON, porque o D1/SQLite não tem tipo
JSON nativo.

`conjunto_jogos_itens` é cópia deliberada da forma de `jogos`
(`id, ordem, dezenas, criado_em`). Isso deixa a validação reaproveitar
`validarJogo(loteria, dezenas)` sem adaptação e torna a aplicação no bolão um
mapeamento linha a linha.

O índice único `(loteria, nome)` impede dois conjuntos com o mesmo nome na
mesma loteria. Nomes iguais em loterias diferentes são permitidos.

## 4. Regra de negócio: aplicar conjuntos a um bolão

Função pura em `worker/src/lib/conjuntos.js`, seguindo o nome dos `plan*` que
já existem em `negocio.js`:

```
planAplicarConjuntos({ loteriaBolao, conjuntos, duplicados })
  → { ok, erro, jogos, estrategia, duplicados }
```

Comportamento:

1. **Loteria.** Todo conjunto recebido precisa ser da mesma loteria do bolão.
   Qualquer divergência rejeita a operação inteira.
2. **Ordem.** Os jogos são concatenados na ordem em que os conjuntos foram
   escolhidos e, dentro de cada conjunto, por `ordem`.
3. **Duplicados.** Dezenas repetidas são detectadas comparando conjuntos
   ordenados de dezenas (`[3,7,1]` e `[1,3,7]` são o mesmo jogo). A detecção
   cobre repetição entre conjuntos diferentes e dentro do mesmo conjunto.
   - `duplicados: 'avisar'` (padrão) e havendo repetição: **nada é gravado**;
     devolve o relatório — quais dezenas, quantas vezes, de quais conjuntos.
   - `duplicados: 'remover'`: mantém a primeira ocorrência, descarta as
     demais.
   - `duplicados: 'manter'`: concatena tudo, repetidos inclusive.
4. **Estratégia.** Se todos os conjuntos escolhidos têm o mesmo
   `estrategia_tipo`, mantém o tipo e junta as descrições. Se divergem, não há
   tipo honesto a declarar: grava `SIMPLES` e uma descrição genérica, que diz o
   que aconteceu sem identificar nada —
   `Jogos de mais de um tipo de estratégia.`. **A descrição não pode nomear os
   conjuntos**: ela é gravada em `bolao_estrategias` e a página pública do
   bolão a exibe, e a seção 6 ("Página pública") proíbe que qualquer nome ou id
   de conjunto chegue ao público. As dezenas-base só são aproveitadas quando há
   um único conjunto; com mais de um, ficam nulas.
5. **Comprovante** (número, data, horário) nunca vem do conjunto: é da aposta
   registrada na lotérica. Se o bolão já tinha comprovante, ele é preservado.

Validação no servidor, sempre. O parse do texto colado acontece no navegador,
mas o Worker revalida contra as regras da loteria — mesmo padrão já adotado em
`putJogos` e `resolverSaldo`.

## 5. API

Todas as rotas ficam atrás do Cloudflare Access, como as demais `/api`.

| Método | Rota | O que faz |
| --- | --- | --- |
| GET | `/api/conjuntos?loteria=&incluir_arquivados=` | Lista conjuntos com contagem de jogos |
| POST | `/api/conjuntos` | Cria: nome, loteria, estratégia, `jogos: [[...], ...]` |
| GET | `/api/conjuntos/:id` | Conjunto com os jogos |
| PUT | `/api/conjuntos/:id` | Atualiza metadados **e substitui a lista de jogos inteira**, mesma semântica de `putJogos` |
| DELETE | `/api/conjuntos/:id` | Arquiva (preenche `arquivado_em`) |
| PUT | `/api/conjuntos/:id/arquivamento` | `{ "arquivado": false }` desarquiva; `true` arquiva |
| POST | `/api/boloes/:id/jogos/conjuntos` | Aplica conjuntos ao bolão |

Corpo de `POST /api/boloes/:id/jogos/conjuntos`:

```json
{ "conjunto_ids": ["...", "..."], "duplicados": "avisar" }
```

Respostas:

- `200 { ok: true, total: 18 }` — gravou.
- `409 { ok: false, duplicados: [{ dezenas: [...], vezes: 2, conjuntos: ["A", "B"] }] }`
  — com `duplicados: 'avisar'`; nada foi gravado. O admin mostra o relatório e
  reenvia com `'manter'` ou `'remover'`.
- `400` — conjunto de outra loteria, lista vazia, conjunto inexistente.

**Aplicar substitui a lista de jogos do bolão inteira**, igual ao que
`PUT /api/boloes/:id/jogos` já faz hoje. Não há modo "acrescentar" na v1.

"Salvar como conjunto" não precisa de rota própria: o admin já tem os jogos e a
estratégia carregados na tela e faz um `POST /api/conjuntos`.

## 6. Admin (`worker/public/index.html`)

A navegação inferior tem quatro botões e é desenhada para celular; um quinto
aperta o espaço. O código já tem o padrão de saída: existe uma página alcançada
por card do dashboard, sem botão próprio na nav (ver comentário em torno de
`goPage` e `navIdx`). A nova página segue esse padrão.

### Página `conjuntos`

Aberta por um botão no cabeçalho da tela de Bolões.

- Lista agrupada por loteria, com a cor oficial de `LOTERIAS_CORES`, mostrando
  nome, número de jogos e tipo de estratégia.
- Por item: ✏️ Editar, 📋 Duplicar, 🗑️ Arquivar.
- Formulário de novo/editar: nome, loteria, tipo de estratégia, dezenas-base,
  descrição, observação e um `textarea` "colar jogos" — o mesmo campo e o mesmo
  parser (`parseLinhaJogo`) do modal 🎱 Jogos, com a contagem de jogos válidos
  atualizada enquanto se digita. Trocar a loteria com jogos já colados
  revalida e aponta as linhas que deixaram de servir.

### Modal de novo bolão

Abaixo de "Jogos do Bolão", um campo de múltipla escolha **"Conjuntos de
jogos"**, listando só os conjuntos não arquivados da loteria escolhida, cada um
com a contagem (`Fechamento 20 em 6 — 15 jogos`). Trocar a loteria limpa a
seleção.

Em "Criar Bolão": o bolão é criado, depois vem a chamada de aplicação. Se
responder 409, aparece a caixa com "Remover duplicados" / "Manter como está" —
o bolão já existe nesse ponto, então nenhuma escolha perde trabalho já feito.

### Modal 🎱 Jogos de um bolão existente

- **"Inserir de um conjunto"** — mesmo seletor, mesmo endpoint. Substitui a
  lista de jogos atual; o aviso vem antes, quando o bolão já tem jogos.
- **"Salvar como conjunto"** — pede o nome e grava o que está na tela (jogos e
  estratégia, sem comprovante) como conjunto novo.

### Página pública

Não muda. `/jogos_e_resultado/` mostra os jogos do bolão, que já são cópia.
Nenhum nome de conjunto e nenhuma estratégia de biblioteca chegam ao público.

### Dívida reconhecida

`worker/public/index.html` tem 2.964 linhas e esta funcionalidade acrescenta
cerca de 300. A quebra do arquivo **não** entra nesta entrega: seria um
refactor grande competindo com a funcionalidade. O código novo fica num bloco
delimitado e comentado, para que a separação posterior seja um recorte e não
uma arqueologia.

## 7. Testes

A suíte existe (`npm test` em `worker/`). O código novo entra com teste.

`worker/test/conjuntos.test.js` — `planAplicarConjuntos`, sem banco:

- ordem preservada entre conjuntos e dentro de cada conjunto;
- duplicado detectado entre conjuntos diferentes;
- duplicado detectado dentro do mesmo conjunto;
- dezenas na ordem trocada contam como o mesmo jogo;
- `'remover'` mantém a primeira ocorrência;
- `'manter'` preserva as repetições;
- estratégia igual em todos os conjuntos é preservada;
- estratégias divergentes caem em `SIMPLES` com descrição genérica, sem nome de
  conjunto nenhum;
- dezenas-base só aproveitadas com um único conjunto;
- conjunto de loteria diferente da do bolão é recusado;
- lista de conjuntos vazia é recusada.

CRUD contra D1 real (mesmo `beforeEach` com `reset()` e `applyD1Migrations`):

- nome duplicado na mesma loteria é recusado;
- mesmo nome em loterias diferentes é aceito;
- `ON DELETE CASCADE` apaga os itens junto com o conjunto;
- arquivado sai da listagem padrão e volta com `incluir_arquivados`;
- desarquivar devolve o conjunto à listagem padrão;
- `PUT` substitui a lista de jogos inteira;
- jogo inválido para a loteria é recusado na criação.

Fronteira de privacidade: aplicar conjuntos a um bolão e conferir que a
serialização pública do bolão não passou a expor nada de conjunto.

## 8. Entrega

1. Integrar `002_implementacoes/rede-de-seguranca` na `main` (pull request #1),
   para trabalhar com a suíte de testes disponível.
2. Atualizar este branch a partir da `main`.
3. Implementar na ordem: migração → `lib/conjuntos.js` com testes →
   `routes/conjuntos.js` → serializers → rotas em `index.js` → admin.
4. Antes de aplicar a migração em produção: `npm run db:backup:prod`, conforme
   `docs/checklist-deploy.md`.

A migração `0010` é puramente aditiva, então `wrangler rollback` resolve
qualquer problema de código sem deixar o banco inconsistente — as tabelas novas
ficam ociosas até o Worker voltar.
