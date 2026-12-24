# Funcionalidade: Conjuntos de Jogos

Guia para o organizador do Sistema N Chances. Explica o que são os conjuntos de
jogos, como criá-los e como usá-los ao montar um bolão.

---

## 1. Para que serve

Um **conjunto** é uma **aposta real feita na lotérica**: os jogos apostados, a
estratégia e o comprovante (número, data e horário), guardados com um nome.

Um bolão pode receber vários conjuntos, e portanto vários comprovantes. Eles
aparecem na página pública do bolão, como prova para o grupo de que as apostas
foram feitas.

Para reaproveitar um conjunto em outra aposta (a mesma estratégia no concurso
seguinte, por exemplo), **duplique-o** e preencha o comprovante novo (seção 3.3).

## 2. O que um conjunto contém

- **Nome**, único dentro de cada loteria.
- **Loteria** à qual pertence. Um conjunto de Quina só aparece para bolões de
  Quina.
- **Jogos**: uma ou mais combinações de dezenas, validadas pelas regras da
  loteria.
- **Estratégia**: o tipo (jogos avulsos, surpresinha, desdobramento, fechamento
  ou bolão de terceiros), as dezenas-base e a descrição, quando houver.
- **Comprovante**: número, data e horário da aposta registrada na lotérica. Os
  três são opcionais.
- **Observação** opcional, só para você se lembrar do que o conjunto é.

### Bolão de terceiros

É o tipo para quando você entra num bolão organizado por outra pessoa. Não há
estratégia própria a declarar, então ao escolhê-lo o campo de **dezenas-base
some** da tela e nada é gravado nele.

## 3. Como criar um conjunto

### 3.1 Pela tela Conjuntos

Na tela de Bolões, toque em **🎲 Conjuntos** (no topo) e depois em
**+ Novo conjunto**. Informe nome, loteria, estratégia, comprovante e cole os
jogos, um por linha. O sistema avisa linha por linha se algum jogo não respeita
as regras da loteria, e aponta as linhas repetidas. Na mesma tela você pode
editar, duplicar e arquivar conjuntos.

### 3.2 A partir de um bolão

Abra **🎱 Jogos** em um bolão e use **💾 Salvar como conjunto**.

- O conjunto leva os jogos que estão no campo de texto. Não é preciso salvar o
  bolão antes, mas jogos com erro precisam ser corrigidos.
- A loteria é a do bolão. Você não escolhe aqui.
- O sistema sugere um nome e você pode trocá-lo. Se já existir um conjunto com
  esse nome na mesma loteria, ele pede outro, sem perder o que foi digitado.
- O conjunto nasce como **jogos avulsos e sem comprovante**. Complete os dois
  depois, em **🎲 Conjuntos**.

### 3.3 Duplicando um conjunto

Em **🎲 Conjuntos**, **📋 Duplicar** abre o formulário já preenchido com a mesma
loteria, estratégia e jogos, nome terminado em "(cópia)" e os **três campos de
comprovante em branco**. Nada é gravado até você salvar.

### 3.4 Jogos repetidos

O sistema não grava jogos repetidos sem perguntar, seja no cadastro de um
conjunto, em **Salvar jogos** de um bolão ou ao aplicar conjuntos. A ordem das
dezenas não importa: `3 7 15` e `15 3 7` são o mesmo jogo.

Ao salvar um conjunto ou os jogos de um bolão, aparecem até duas perguntas:

1. **OK** remove os repetidos e salva. **Cancelar** passa para a segunda.
2. **OK** salva mantendo os repetidos. **Cancelar** não salva nada.

Manter é uma escolha legítima: duas apostas idênticas podem ter sido feitas de
verdade na lotérica. A pergunta da aplicação de conjuntos está na seção 4.

## 4. Usando conjuntos ao criar um bolão

No formulário de **novo bolão**, depois de escolher a loteria, aparece a lista
dos conjuntos dela. Marque um ou mais.

- A **ordem em que você marca** é a ordem em que os jogos e os comprovantes
  entram no bolão.
- Aplicar **copia** os jogos e os comprovantes para o bolão. Depois disso o
  bolão tem os dados dele: editar ou arquivar o conjunto não muda bolões que já
  o usaram. Para corrigir um comprovante já aplicado, corrija o conjunto e
  aplique de novo.
- Aplicar **substitui** os jogos e os comprovantes do bolão.
- Cada conjunto com algum campo de comprovante preenchido vira uma linha de
  comprovante no bolão. Conjunto sem comprovante entra só com os jogos.
- Os visitantes da página pública veem os jogos e os comprovantes. O nome do
  conjunto não aparece para eles.

### Estratégia do bolão

- Se todos os conjuntos marcados têm o mesmo tipo de estratégia, o bolão adota
  esse tipo.
- Se os tipos são diferentes, o bolão fica como jogos avulsos, com a descrição
  genérica "Jogos de mais de um tipo de estratégia.", de propósito sem nome de
  conjunto nenhum, porque essa descrição aparece na página pública.
- As dezenas-base só são levadas para o bolão quando **um único** conjunto é
  aplicado. Com vários, elas seriam misturadas sem sentido.

### Jogos repetidos entre conjuntos

Se o mesmo jogo aparece em mais de um conjunto marcado, o sistema mostra quais
são e em quais conjuntos estão, e pergunta o que fazer:

- **OK**: mantém uma só cópia de cada jogo repetido.
- **Cancelar**: mantém todos como estão, repetidos.

Na criação, o bolão já existe quando a pergunta aparece, então nada do que você
já fez se perde.

### Se a aplicação falhar

Se o bolão foi criado mas os conjuntos não puderam ser aplicados, o sistema
avisa claramente. Basta abrir **🎱 Jogos** no cartão do bolão e usar
**🎲 Inserir de um conjunto** (seção 5) para aplicá-los de novo.

## 5. O modal 🎱 Jogos de um bolão que já existe

O modal tem o campo de digitar jogos, os botões de conjunto e o resultado do
sorteio. **Estratégia e comprovante não são mais preenchidos aqui**: vêm dos
conjuntos aplicados.

### 5.1 Inserir de um conjunto

O botão **🎲 Inserir de um conjunto** usa a mesma regra da criação do bolão.

1. O sistema mostra os conjuntos da loteria daquele bolão, numerados.
2. Você digita os números na ordem desejada, separados por vírgula (ex.: `2,1`).
3. Os jogos do bolão são **substituídos**, e os comprovantes também, pelos dos
   conjuntos escolhidos. Depois da escolha, se o bolão já tiver jogos ou
   comprovante, o sistema pede uma confirmação só: ela diz quantos comprovantes
   o bolão tem hoje, quantos passará a ter e, se os conjuntos escolhidos não
   tiverem nenhum, que a página pública fica **sem prova de aposta**.
   **Cancelar não grava nada.**
4. Jogos repetidos abrem a pergunta da seção 4.
5. Terminando, o modal reabre já com os jogos novos.

Se algo der errado, nada é gravado e o bolão continua como estava.

### 5.2 Salvar jogos digitados remove os comprovantes

**Salvar jogos** num bolão que tem comprovante **remove todos os comprovantes
dele**, inclusive o antigo, da versão anterior. Um comprovante só vale como
prova enquanto atesta *aqueles* jogos: se os jogos mudam, ele passa a ser prova
falsa.

A tela avisa antes, dizendo quantos comprovantes saem. **Cancelar não grava
nada.** Para ter os comprovantes de volta, aplique os conjuntos de novo.

Aplicar conjuntos também remove os comprovantes anteriores, inclusive o antigo,
mesmo que os conjuntos escolhidos não tenham comprovante nenhum. A tela avisa
antes (seção 5.1).

Consequência: um bolão com jogos apenas digitados não tem comprovante para
exibir. Se o grupo precisa da prova, cadastre a aposta como conjunto e aplique-o.

### Bolões que já estavam no ar

O comprovante gravado neles pela versão anterior continua aparecendo na página
pública enquanto o bolão não recebe jogos novos.

## 6. Arquivar não é apagar

**Arquivar** tira o conjunto das listas e do seletor do novo bolão, mas ele
continua guardado. Não existe exclusão definitiva de conjunto no sistema.
Bolões que usaram o conjunto não são afetados.

Desarquivar ainda **não tem tela**: a rota existe na API
(`PUT /api/conjuntos/:id/arquivamento`), mas nenhum botão do admin a chama.
Pelo celular, arquivar é um caminho só de ida por enquanto — os dados não são
apagados e um conjunto arquivado pode voltar quando a tela existir.

## 7. Limites e o que ficou de fora

- Não há registro de qual bolão usou qual conjunto: aplicar copia os dados e só
  isso.
- Aplicar sempre substitui; não existe modo de acrescentar aos jogos que o
  bolão já tem.
- O sistema não gera combinações. O conjunto guarda jogos que você já tem
  prontos.
- O servidor confere só o **formato** da data e do horário do comprovante, não
  se a data existe.
- As regras de cada loteria (quantidade de dezenas e faixa de números) são
  conferidas na tela como cortesia, e o servidor revalida tudo ao gravar. Se
  uma loteria mudar de regra, a tela e o servidor precisam ser atualizados
  juntos.

---

## 8. Parte técnica

Daqui para baixo é referência de implementação, na forma de
`docs/funcionalidade-jogos-resultado-sorteio.md`. O organizador não precisa
ler esta seção.

### 8.1 Aviso: valores espelhados em `worker/public/index.html`

**Comece por aqui.** O admin é um bundle estático sem `import` compartilhado
com o Worker, então ele **duplica à mão** valores que a fonte de verdade
guarda em `worker/src/`. Mudar um lado e esquecer o outro é o erro mais fácil
de cometer nesta funcionalidade, e ele não quebra nenhum teste:

| Fonte de verdade (Worker) | Espelho no admin | O que acontece se divergirem |
| --- | --- | --- |
| `src/lib/loterias.js` → `LOTERIAS` (nome, `dezenasMin/Max`, `faixaMin/Max`, `cor`, `corTexto`) | `public/index.html` → `LOTERIAS_CORES`, lido por `regraLoteriaAdmin()` | A tela aceita ou recusa jogos por uma regra diferente da do servidor: o organizador cola, a tela diz "válido", e o `POST` volta 400 |
| `src/lib/estrategias.js` → `TIPOS_ESTRATEGIA` (e `TIPO_SEM_DEZENAS_BASE`) e o `CHECK` das colunas `conjuntos_jogos.estrategia_tipo` e `bolao_estrategias.tipo` | `public/index.html` → `ESTRATEGIA_LABEL` (monta o `<select>` `cj-estrategia-tipo`) e `public/jogos-e-resultado.html` → `TIPO_ESTRATEGIA_LABEL` | Um tipo novo não aparece no formulário ou sai cru na página pública, ou um tipo removido vira erro 400 ao gravar |
| `src/lib/negocio.js` → `SIGLA_LOTERIA` | `public/index.html` → `LOTERIA_LABEL` | Nomes de loteria diferentes entre a tela e os textos gerados |

A página pública `worker/public/jogos-e-resultado.html` tem um terceiro espelho
das mesmas cores, na sua própria constante `LOTERIAS` (nome, emoji, cor, tema).
Ao mexer em `src/lib/loterias.js`, confira os dois HTMLs.

Todo o JavaScript desta funcionalidade no admin vive entre os comentários
`CONJUNTOS DE JOGOS  (início)` e `CONJUNTOS DE JOGOS  (fim)`, para que a
separação futura de `index.html` seja um recorte e não uma arqueologia. Código
novo da funcionalidade entra dentro desse bloco.

### 8.2 Modelo de dados

| Migração | O que faz |
| --- | --- |
| `0010_conjuntos_jogos.sql` | Cria `conjuntos_jogos` e `conjunto_jogos_itens` |
| `0011_conjunto_comprovante.sql` | `ADD COLUMN` dos três campos de comprovante no conjunto |
| `0012_estrategia_terceiros.sql` | **Recria** `conjuntos_jogos` e `bolao_estrategias` para aceitar `TERCEIROS` no `CHECK` |
| `0013_bolao_apostas.sql` | Cria `bolao_apostas` |

`conjuntos_jogos`:

| Coluna | Tipo | Notas |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` | `crypto.randomUUID()` gerado no Worker |
| `nome` | `TEXT NOT NULL` | Texto livre do organizador |
| `loteria` | `TEXT NOT NULL` | Chave de `LOTERIAS` |
| `estrategia_tipo` | `TEXT NOT NULL DEFAULT 'SIMPLES'` | `CHECK` em `SIMPLES`, `DESDOBRAMENTO`, `FECHAMENTO`, `SURPRESINHA`, `TERCEIROS` |
| `estrategia_dezenas_base` | `TEXT` | JSON, ex. `"[1,4,7,12]"`; sempre `NULL` em `TERCEIROS` |
| `estrategia_descricao` | `TEXT` | Opcional |
| `observacao` | `TEXT` | Opcional, só para o organizador |
| `arquivado_em` | `TEXT` | ISO 8601; preenchido = fora das listas e do seletor |
| `criado_em` | `TEXT NOT NULL` | ISO 8601, escrito pelo Worker |
| `atualizado_em` | `TEXT` | ISO 8601 |
| `comprovante_numero` | `TEXT` | Opcional (0011) |
| `comprovante_data` | `TEXT` | Opcional, `AAAA-MM-DD` (0011) |
| `comprovante_horario` | `TEXT` | Opcional, `HH:MM` (0011) |

`UNIQUE INDEX idx_conjuntos_nome (loteria, nome)` — nomes iguais em loterias
diferentes são permitidos; na mesma loteria, não.

`conjunto_jogos_itens`:

| Coluna | Tipo | Notas |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` | |
| `conjunto_id` | `TEXT NOT NULL` | `REFERENCES conjuntos_jogos(id) ON DELETE CASCADE` |
| `ordem` | `INTEGER NOT NULL` | 1-based; `UNIQUE (conjunto_id, ordem)` |
| `dezenas` | `TEXT NOT NULL` | JSON, ex. `"[3,7,15,22,41]"` |
| `criado_em` | `TEXT NOT NULL` | ISO 8601 |

A forma é cópia deliberada da tabela `jogos` (`id, ordem, dezenas, criado_em`):
isso deixa `validarJogo(loteria, dezenas)` ser reaproveitada sem adaptação e
torna a aplicação ao bolão um mapeamento linha a linha.

`bolao_apostas` — os comprovantes das apostas registradas num bolão:

| Coluna | Tipo | Notas |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` | |
| `bolao_id` | `TEXT NOT NULL` | `REFERENCES boloes(id) ON DELETE CASCADE` |
| `ordem` | `INTEGER NOT NULL` | 1-based, na ordem da escolha; `UNIQUE (bolao_id, ordem)` |
| `comprovante_numero` | `TEXT` | |
| `comprovante_data` | `TEXT` | `AAAA-MM-DD` |
| `comprovante_horario` | `TEXT` | `HH:MM` |
| `criado_em` | `TEXT NOT NULL` | ISO 8601 |

**Não há `conjunto_id` nem nome do conjunto**, de propósito: a aposta é cópia, e
sem o vínculo não há como o nome vazar para a página pública.

**Foreign keys ligadas nas migrações.** O D1 aplica migrações com as foreign
keys **ligadas**. Recriar uma tabela referenciada com `ON DELETE CASCADE` faz o
`DROP TABLE` apagar as linhas filhas, e `PRAGMA defer_foreign_keys` não evita
isso (adia a checagem, não a cascata). A 0012 copia `conjunto_jogos_itens` para
`conjunto_jogos_itens_bkp` antes do `DROP` e devolve depois do `RENAME`. Vale
para **qualquer** migração futura que recrie uma tabela assim, `boloes`
inclusive.

### 8.3 Rotas

Registradas em `worker/src/index.js`. Todas atrás do Cloudflare Access, menos a
pública.

| Método | Rota | Corpo | Resposta |
| --- | --- | --- | --- |
| GET | `/api/conjuntos?loteria=&incluir_arquivados=1` | — | `200 { conjuntos: [...] }`, com estratégia, comprovante e `total_jogos` |
| POST | `/api/conjuntos` | `{ nome, loteria, estrategia: { tipo, dezenas_base, descricao }, observacao, comprovante_numero, comprovante_data, comprovante_horario, jogos, duplicados }` | `200 { conjunto }`; `400` jogo inválido, loteria desconhecida, data ou horário fora do formato, `duplicados` inválido; `409` jogos repetidos ou nome repetido |
| GET | `/api/conjuntos/:id` | — | `200 { conjunto }` com `jogos`; `404` |
| PUT | `/api/conjuntos/:id` | igual ao POST | `200 { ok: true, total }`; **substitui o conjunto inteiro** (comprovante omitido é apagado); mesmos `400` e `409` |
| DELETE | `/api/conjuntos/:id` | — | `200 { ok: true }`; arquiva, não apaga |
| PUT | `/api/conjuntos/:id/arquivamento` | `{ "arquivado": false }` | `200 { ok: true, arquivado }`; sem tela no admin (seção 6) |
| PUT | `/api/boloes/:id/jogos` | `{ jogos, duplicados }` | `200 { ok: true, total }`; `409` jogos repetidos; apaga apostas e comprovante legado |
| POST | `/api/boloes/:id/jogos/conjuntos` | `{ conjunto_ids: [...], duplicados }` | ver abaixo |
| GET | `/api/boloes/:id` | — | passou a trazer `apostas`, para o modal avisar antes de apagá-las |
| GET | `/api/public/boloes/:codigo` | — | passou a trazer `apostas`, só com os três campos de comprovante |

**Contrato de jogos repetidos**, igual nas quatro rotas que gravam jogos:

- `duplicados` é opcional e, ausente, vale `'avisar'`. Os únicos valores aceitos
  são `'avisar'`, `'manter'` e `'remover'`; qualquer outro é `400`. A validação
  é estrita de propósito: a função pura trata tudo que não for `'remover'` como
  "mantém tudo", então um `'remove'` sem validação gravaria os repetidos em
  silêncio.
- Com `'avisar'` e repetidos: `409 { ok: false, duplicados: [...] }`, e **nada é
  gravado**. No cadastro cada item é `{ dezenas, vezes, linhas }`, onde `linhas`
  é a posição (1-based) no array enviado; na aplicação de conjuntos é
  `{ dezenas, vezes, conjuntos }` (nomes dos conjuntos: resposta autenticada,
  nunca pública).
- O `409` de nome repetido tem corpo `{ error }`; é a chave `duplicados` que
  distingue os dois. Com os dois problemas juntos, o de jogos responde primeiro.

`POST /api/boloes/:id/jogos/conjuntos` em detalhe:

- `200 { ok: true, total }` — gravou `total` jogos.
- `400` — lista vazia, id que não é texto, mais de 20 conjuntos (limite
  técnico: `lerConjuntos` monta um `IN (...)` com um parâmetro por id e o D1
  aceita cerca de 100 por consulta), conjunto inexistente, conjunto de outra
  loteria, ou jogo que não passa na revalidação.
- `404` — bolão inexistente.

Jogos, apostas e estratégia são gravados num único `env.DB.batch()`: ou entra
tudo, ou não entra nada.

### 8.4 Regras que não podem regredir

- **O comprovante atesta os jogos publicados.** `PUT /api/boloes/:id/jogos` e a
  aplicação de conjuntos apagam `bolao_apostas` e zeram os três campos
  `comprovante_*` de `bolao_estrategias` no mesmo `batch` em que trocam os
  jogos. A garantia é o servidor. Na tela, só **Salvar jogos** avisa que
  comprovantes serão removidos; a aplicação de conjuntos não avisa.
- **Legado.** A página pública mostra o comprovante de `bolao_estrategias`
  apenas quando `apostas` vem vazio.
- **Privacidade.** Nenhum nome e nenhum id de conjunto pode chegar à página
  pública. O caminho em que isso quase aconteceu é a resolução de estratégia
  com tipos divergentes, em `worker/src/lib/conjuntos.js`: a descrição
  resultante é gravada em `bolao_estrategias.descricao`, que
  `GET /api/public/boloes/:codigo` devolve e
  `worker/public/jogos-e-resultado.html` exibe. Por isso ela é a frase fixa
  `Jogos de mais de um tipo de estratégia.`, sem nome nenhum. Teste:
  "não expõe os nomes dos conjuntos quando os tipos divergem" — ele aplica
  **dois** conjuntos com tipos divergentes, porque com um conjunto só esse
  ramo nem é executado.
- **Arquivar, nunca apagar** um conjunto: `DELETE /api/conjuntos/:id` preenche
  `arquivado_em`.
- **Validação no servidor, sempre.** O parse do texto colado acontece no
  navegador, mas `planAplicarConjuntos` revalida cada jogo contra as regras da
  loteria do bolão, mesmo que o conjunto já tenha sido validado na criação: a
  regra pode ter mudado desde então.

### 8.5 Arquivos e testes

| Arquivo | Papel |
| --- | --- |
| `worker/migrations/0010` a `0013` | Tabelas e colunas (seção 8.2) |
| `worker/src/lib/conjuntos.js` | `planAplicarConjuntos`, `detectarRepetidos`, `planJogosRepetidos` — funções puras, sem banco |
| `worker/src/lib/estrategias.js` | Lista única de tipos de estratégia |
| `worker/src/routes/conjuntos.js` | CRUD e `lerConjuntos` |
| `worker/src/routes/jogos.js` | `putJogos`, `putEstrategia` e `aplicarConjuntos` |
| `worker/src/routes/boloes.js`, `public.js` | Devolvem `apostas` |
| `worker/src/lib/serializers.js` | `serializeConjunto`, `serializeAposta` |
| `worker/public/index.html` | Página Conjuntos, seletor do novo bolão e modal 🎱 Jogos |
| `worker/public/jogos-e-resultado.html` | Lista "Apostas registradas" |
| `worker/test/conjuntos.test.js` | As funções puras |
| `worker/test/conjuntos-rotas.test.js` | CRUD contra D1 real |
| `worker/test/conjuntos-schema.test.js` | Índices, `CHECK` e `ON DELETE CASCADE` |
| `worker/test/conjuntos-aposta-schema.test.js` | Migrações 0011 a 0013, inclusive que a recriação não perde jogos |
| `worker/test/conjuntos-aplicar.test.js` | Aplicação, comprovantes e fronteira de privacidade |
| `worker/test/jogos-repetidos.test.js` | O `409` de jogos repetidos no cadastro |
| `worker/test/publico-apostas.test.js` | `apostas` na resposta pública |
| `worker/test/publico-formatacao.test.js` | Formatação da data e da linha de aposta |

Os testes rodam com `npx vitest run` de dentro de `worker/`.

**Atenção:** `publico-formatacao.test.js` extrai o `<script>` inline de
`jogos-e-resultado.html` e o executa via `new Function`. Ele **quebra se o HTML
deixar de ter um único bloco `<script>`**.

### 8.6 Dívidas reconhecidas

- **O comprovante mora em dois lugares:** o legado em `bolao_estrategias`
  (um por bolão) e o novo em `bolao_apostas`. Os antigos não foram migrados.
- **`PUT /api/boloes/:id/estrategia` continua na API sem campo em tela
  nenhuma.** O único chamador no admin é a réplica de bolão
  (`copiarJogosEstrategia`), que copia tipo, dezenas-base e descrição, sem
  comprovante. A rota ainda aceita gravar o comprovante legado e não valida o
  formato dele.
