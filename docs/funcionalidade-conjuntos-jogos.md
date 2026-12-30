# Funcionalidade: Conjuntos de Jogos

Guia para o organizador do Sistema N Chances. Explica o que são os conjuntos de
jogos, como criá-los e como usá-los ao montar um bolão.

---

## 1. Para que serve

Um **conjunto** é uma lista de jogos pronta, com a estratégia, guardada com um
nome. Ele é um **modelo reutilizável e neutro**: as mesmas dezenas podem ser
apostadas em vários concursos, sem duplicar nada.

O **comprovante** da aposta (número, data e horário) não pertence ao conjunto.
Ele é informado **a cada aplicação** do conjunto a um bolão, porque é aquela
aposta, naquele concurso, que ele prova. Um bolão pode receber vários conjuntos,
e portanto vários comprovantes. Eles aparecem na página pública do bolão, como
prova para o grupo de que as apostas foram feitas.

## 2. O que um conjunto contém

- **Nome**, único dentro de cada loteria.
- **Loteria** à qual pertence. Um conjunto de Quina só aparece para bolões de
  Quina.
- **Jogos**: uma ou mais combinações de dezenas, validadas pelas regras da
  loteria.
- **Estratégia**: o tipo (jogos avulsos, surpresinha, desdobramento, fechamento
  ou bolão de terceiros), as dezenas-base e a descrição, quando houver.
- **Observação** opcional, só para você se lembrar do que o conjunto é.

O conjunto **não tem** campos de comprovante (seção 4).

### Bolão de terceiros

É o tipo para quando você entra num bolão organizado por outra pessoa. Não há
estratégia própria a declarar, então ao escolhê-lo o campo de **dezenas-base
some** da tela e nada é gravado nele.

**Some sozinho depois do sorteio.** Conjunto de terceiros costuma ser usado uma
vez só, então, na **primeira vez** que o resultado do sorteio é salvo num bolão,
os conjuntos de terceiros aplicados a ele são **arquivados** automaticamente:
saem das listas e do seletor, mas nada é apagado (aparecem em
`incluir_arquivados` e dá para desarquivar). Só a primeira vez conta: se você
desarquivar e depois corrigir o resultado, o conjunto não é arquivado de novo.
Conjuntos de outros tipos nunca são arquivados assim.

## 3. Como criar um conjunto

### 3.1 Pela tela Conjuntos

Na tela de Bolões, toque em **🎲 Conjuntos** (no topo) e depois em
**+ Novo conjunto**. Escolha a loteria e a estratégia e cole os jogos, um por
linha. O sistema avisa linha por linha se algum jogo não respeita
as regras da loteria, e aponta as linhas repetidas. Na mesma tela você pode
editar, duplicar e arquivar conjuntos.

**Nome automático.** Em conjunto novo a caixa *Nome automático* já vem marcada:
o nome se monta sozinho a partir da loteria, da estratégia e — em
desdobramento — dos números digitados, terminando sempre no número da versão
(`MS-DES_22x6x101_4em5_v1`). Basta digitar no campo Nome para assumi-lo: a caixa
desmarca sozinha e a tela para de sobrescrever, mostrando abaixo qual seria o
automático. Ao **editar** um conjunto que já existe, o nome dele é preservado e
a caixa começa desmarcada.

A prévia mostra o nome **com o `_v{n}` que será gravado**, calculado dos
conjuntos que a tela já carregou — inclusive os arquivados, que o servidor
também conta. Quando a tela ainda não carregou conjunto nenhum, ela não promete
número: mostra o nome sem o `_v` e avisa que ele sai ao salvar. Depois de
salvar, o aviso traz o nome que o servidor gravou, que é o que vale. Com nome
digitado à mão, um nome repetido continua voltando `409`.

**Campos de desdobramento.** Ao escolher a estratégia **Desdobramento**, a
*Descrição da estratégia* some e entram cinco campos só de número, todos
opcionais: **Universo de números**, **Dezenas por jogo**, **Jogos totais** e a
**Promessa** em dois (*garante quantos acertos* / *acertando quantos números*).
A tela monta a frase do que entendeu — "Faz uma quadra acertando 5 números do
universo de 22, em 101 jogos." — usando o nome do prêmio quando a loteria tem
um, e "N acertos" quando não tem. A frase é só informativa, não é enviada, e
reaparece no card do conjunto. Em qualquer outro tipo acontece o contrário: os
cinco campos somem, a descrição volta, e nada de desdobramento é enviado.

### 3.2 A partir de um bolão

Abra **🎱 Jogos** em um bolão e use **💾 Salvar como conjunto**.

- O conjunto leva os jogos que estão no campo de texto. Não é preciso salvar o
  bolão antes, mas jogos com erro precisam ser corrigidos.
- A loteria é a do bolão. Você não escolhe aqui.
- O sistema sugere um nome e você pode trocá-lo. Se já existir um conjunto com
  esse nome na mesma loteria, ele pede outro, sem perder o que foi digitado.
- O conjunto nasce como **jogos avulsos**. Complete a estratégia depois, em
  **🎲 Conjuntos**.

### 3.3 Duplicando um conjunto

Em **🎲 Conjuntos**, **📋 Duplicar** abre o formulário já preenchido com a mesma
loteria, estratégia e jogos, com o nome terminado em "(cópia)". Nada é gravado
até você salvar.

Duplicar serve para criar uma **variação** dos jogos. Para apostar as mesmas
dezenas de novo não é preciso: aplique o mesmo conjunto, com o comprovante novo.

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

No formulário de **novo bolão**, depois de escolher a loteria, aparece o seletor
de conjuntos dela:

1. Use a busca para achar o conjunto pelo nome.
2. Toque em **Adicionar** (um conjunto por vez).
3. Cada conjunto adicionado vira um item numerado, com três campos próprios:
   **número do comprovante**, **data** (seletor de calendário, dia/mês/ano) e
   **horário** (`HH:MM`). O campo de data é `type="date"`: o que é exibido
   segue o idioma do aparelho, mas o valor enviado continua sendo `AAAA-MM-DD`.
4. **Remover** tira o item da lista.

Regras:

- O seletor só mostra conjuntos da **loteria do bolão**, não arquivados. Trocar
  a loteria esvazia a lista de adicionados.
- A **ordem em que você adiciona** é a ordem em que os jogos e os comprovantes
  entram no bolão.
- O mesmo conjunto pode ser adicionado mais de uma vez (duas apostas das mesmas
  dezenas), cada uma com o seu comprovante.
- O máximo é de **20 conjuntos** por aplicação.
- O comprovante é **opcional**, conjunto a conjunto. Se algum ficar sem nenhum
  dos três campos, a tela avisa antes de gravar: aquela aposta fica **sem prova**
  na página pública. **Cancelar não grava nada**, nem o bolão. Conjunto sem
  comprovante entra só com os jogos.
- Data ou horário fora do formato são apontados pelo nome e pela posição do
  conjunto, antes de gravar.
- Aplicar **copia** os jogos e os comprovantes para o bolão. Depois disso o
  bolão tem os dados dele: editar ou arquivar o conjunto não muda, sozinho,
  bolões que já o usaram. Para corrigir um comprovante, veja a seção 5.3.
- Aplicar **substitui** todos os jogos e todas as apostas do bolão. Se o bolão
  foi criado por réplica, os jogos copiados do original também são substituídos.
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

### Jogos repetidos na aplicação

Os repetidos são procurados na sequência de todos os jogos dos conjuntos
adicionados, um após o outro: vale tanto para jogos repetidos entre conjuntos
diferentes quanto dentro de um mesmo conjunto (ou do mesmo conjunto adicionado
duas vezes). Se houver, o sistema mostra quais são e em quais conjuntos estão, e
pergunta o que fazer:

- **OK**: mantém uma só cópia de cada jogo repetido.
- **Cancelar**: mantém todos como estão, repetidos.

Na criação, o bolão já existe quando a pergunta aparece, então nada do que você
já fez se perde.

### Se a aplicação falhar

Se o bolão foi criado mas os conjuntos não puderam ser aplicados, o sistema
avisa claramente. Basta abrir **🎱 Jogos** no cartão do bolão, adicionar os
conjuntos de novo, redigitar os comprovantes e tocar em **🎲 Aplicar conjuntos**
(seção 5).

## 5. O modal 🎱 Jogos de um bolão que já existe

O modal tem o campo de digitar jogos, a seção **Conjuntos aplicados e
comprovantes** e o resultado do sorteio. **A estratégia não é preenchida aqui**:
vem dos conjuntos aplicados.

### 5.1 Aplicar conjuntos

A seção de conjuntos usa o mesmo seletor da criação do bolão (seção 4). Ao abrir
o modal, ela já vem preenchida com os conjuntos aplicados e seus comprovantes.
**Abrir e fechar o modal não grava nada**: só o botão **🎲 Aplicar conjuntos**
grava.

> **Atenção: aplicar SUBSTITUI os jogos e as apostas do bolão**, pelos dos
> conjuntos que estão na lista, e nada além deles.
>
> A lista é montada a partir das apostas gravadas, então **não mostra tudo o que
> o bolão tem**:
>
> - apostas sem conjunto de origem (de bolões anteriores a este vínculo) não
>   aparecem no seletor e são **apagadas** ao aplicar;
> - o comprovante antigo, da versão de um só por bolão, também não aparece e é
>   apagado;
> - jogos digitados à mão são substituídos.
>
> Conjunto aplicado **sem nenhum comprovante** reaparece na lista normalmente:
> toda aplicação vira aposta (seção 8.6).
>
> Antes de aplicar, confira se **todos** os conjuntos do bolão estão na lista.
>
> **Para corrigir só um número de comprovante, não use este botão**: use
> **Salvar comprovante** na aposta (seção 5.3).

Antes de gravar, a tela junta num único aviso o que for o caso: que os jogos
serão substituídos; quantos comprovantes o bolão tem hoje e quantos passará a
ter (só quando ele já tem comprovante; com jogos e nenhum comprovante não há
contagem); quantas apostas sem conjunto serão apagadas; e quantas ficarão sem
prova. **Cancelar não grava nada.**

Jogos repetidos abrem a pergunta da seção 4. Terminando, o modal reabre com os
jogos novos. Se algo der errado, nada é gravado e o bolão continua como estava.

Um conjunto **arquivado** depois de aplicado continua na lista, marcado como
"(arquivado)", e pode ser reaplicado. Não dá para adicioná-lo de novo pelo
seletor depois de removido.

### 5.2 Salvar jogos digitados remove os comprovantes

**Salvar jogos** num bolão que tem comprovante **remove todos os comprovantes
dele**, inclusive o antigo, da versão anterior. Um comprovante só vale como
prova enquanto atesta *aqueles* jogos: se os jogos mudam, ele passa a ser prova
falsa.

A tela avisa antes, dizendo quantos comprovantes saem **e quantas apostas
registradas serão apagadas** — porque salvar jogos digitados também apaga o
**vínculo com os conjuntos aplicados**: a lista de conjuntos do modal fica
vazia e não há como restaurá-la (é dela que ela é reconstruída). O aviso sai
mesmo quando nenhuma aposta tem comprovante; antes, nesse caso, o vínculo sumia
em silêncio. **Cancelar não grava nada.** Para ter os comprovantes de volta,
adicione os conjuntos de novo, redigite os comprovantes e aplique.

Consequência: um bolão com jogos apenas digitados não tem comprovante para
exibir. Se o grupo precisa da prova, cadastre os jogos como conjunto e aplique-o.

### 5.3 Corrigir um comprovante já gravado

Abra **🎱 Jogos**, corrija o campo na aposta e toque em **Salvar comprovante**,
o botão da própria aposta. Isso grava **só os três campos daquela aposta**: não
encosta nos jogos, nas outras apostas, na estratégia nem no conjunto de origem.
O bolão pode já ter participantes — nada muda para eles.

Apagar o comprovante é uma edição legítima: esvazie os três campos e salve
(a tela confirma antes). A aposta sai da lista de apostas registradas da página
pública, mas continua existindo e com o conjunto de origem preservado, pronta
para receber um comprovante novo.

**Os dois botões não fazem a mesma coisa:**

| Quero | Botão | O que acontece |
| --- | --- | --- |
| acertar número, data ou horário de uma aposta | **Salvar comprovante** (na aposta) | grava só aquele comprovante |
| mudar QUAIS conjuntos o bolão tem | **🎲 Aplicar conjuntos** | substitui todos os jogos, todas as apostas e a estratégia (seção 5.1) |

Aposta recém-adicionada no seletor ainda não existe no banco: ela não tem
**Salvar comprovante**, só entra pelo **Aplicar conjuntos**.

### Bolões que já estavam no ar

O comprovante gravado neles pela versão anterior continua aparecendo na página
pública enquanto o bolão não recebe jogos novos.

## 6. Arquivar não é apagar

**Arquivar** tira o conjunto das listas e do seletor, mas ele continua
guardado. Não existe exclusão definitiva de conjunto no sistema.
Bolões que usaram o conjunto não são afetados.

Desarquivar ainda **não tem tela**: a rota existe na API
(`PUT /api/conjuntos/:id/arquivamento`), mas nenhum botão do admin a chama.
Pelo celular, arquivar é um caminho só de ida por enquanto — os dados não são
apagados e um conjunto arquivado pode voltar quando a tela existir.

## 7. Limites e o que ficou de fora

- O único registro de qual bolão usou qual conjunto está nas apostas, e serve
  para preencher o modal 🎱 Jogos. Não há tela de histórico por conjunto.
- Não há tela para editar o comprovante de aposta **sem conjunto de origem**
  (jogos manuais ou bolão antigo): ela não aparece na lista do modal. A rota
  `PATCH` aceita qualquer aposta, pela `ordem`.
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
| `src/lib/estrategias.js` → `nomeAutomaticoConjunto` (e `SIGLA_LOTERIA`, `TIPO_ABREVIADO`) | `public/index.html` → `nomeAutomaticoConjuntoAdmin` (e `SIGLA_LOTERIA_ADMIN`, `TIPO_ABREVIADO_ADMIN`), usado só na pré-visualização | A tela mostra um nome e o servidor grava outro. Não quebra nada (o nome gravado é sempre o do servidor, reexibido depois de salvar), mas confunde o organizador |
| `src/routes/jogos.js` → `MAX_CONJUNTOS_POR_APLICACAO` (20) | `public/index.html` → constante de mesmo nome | A tela barra antes do limite real, ou deixa passar e o `POST` volta 400, na criação já com o bolão criado |
| `src/routes/conjuntos.js` → `lerComprovante` (formatos `AAAA-MM-DD` e `HH:MM`) | `public/index.html` → as mesmas expressões em `erroComprovantesConjuntos` | A tela recusa um comprovante que o servidor aceitaria, ou deixa passar e o `POST` volta 400 sem dizer qual conjunto |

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
| `0014_comprovante_na_aplicacao.sql` | `DROP COLUMN` dos três `comprovante_*` de `conjuntos_jogos`; `ADD COLUMN conjunto_id` em `bolao_apostas`, com índice |
| `0015_desdobramento_campos.sql` | `ADD COLUMN` dos cinco campos do desdobramento em `conjuntos_jogos` (aditiva) |

`conjuntos_jogos`:

| Coluna | Tipo | Notas |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` | `crypto.randomUUID()` gerado no Worker |
| `nome` | `TEXT NOT NULL` | Texto livre do organizador |
| `loteria` | `TEXT NOT NULL` | Chave de `LOTERIAS` |
| `estrategia_tipo` | `TEXT NOT NULL DEFAULT 'SIMPLES'` | `CHECK` em `SIMPLES`, `DESDOBRAMENTO`, `FECHAMENTO`, `SURPRESINHA`, `TERCEIROS` |
| `estrategia_dezenas_base` | `TEXT` | JSON, ex. `"[1,4,7,12]"`; sempre `NULL` em `TERCEIROS` |
| `estrategia_descricao` | `TEXT` | Opcional; em `DESDOBRAMENTO` a tela nem oferece o campo (os cinco de baixo o substituem) |
| `estrategia_universo` | `INTEGER` | 0015; quantos números a estratégia usa (ex. 22). Só `DESDOBRAMENTO` |
| `estrategia_dezenas_por_jogo` | `INTEGER` | 0015; dezenas de cada jogo (ex. 6 na Mega-Sena). Só `DESDOBRAMENTO` |
| `estrategia_jogos_totais` | `INTEGER` | 0015; quantos jogos o desdobramento gera (ex. 101). Só `DESDOBRAMENTO` |
| `estrategia_garante_acertos` | `INTEGER` | 0015; quantos acertos a promessa garante (ex. 4, uma quadra). Só `DESDOBRAMENTO` |
| `estrategia_acertos_necessarios` | `INTEGER` | 0015; com quantos números acertados do universo (ex. 5). Só `DESDOBRAMENTO` |
| `observacao` | `TEXT` | Opcional, só para o organizador |
| `arquivado_em` | `TEXT` | ISO 8601; preenchido = fora das listas e do seletor |
| `criado_em` | `TEXT NOT NULL` | ISO 8601, escrito pelo Worker |
| `atualizado_em` | `TEXT` | ISO 8601 |

`UNIQUE INDEX idx_conjuntos_nome (loteria, nome)` — nomes iguais em loterias
diferentes são permitidos; na mesma loteria, não.

As cinco colunas da 0015 são todas opcionais (`NULL`) e não têm `CHECK`: a
coerência depende da loteria e é validada no Worker (seção 8.3), onde a
mensagem de erro consegue explicar o que está errado. Em `DESDOBRAMENTO` elas
continuam opcionais — o organizador pode ainda não saber os números —, mas as
que ele preencher precisam ser coerentes entre si.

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
| `ordem` | `INTEGER NOT NULL` | 1-based, na ordem da escolha, contando só as apostas gravadas; `UNIQUE (bolao_id, ordem)` |
| `conjunto_id` | `TEXT` | `REFERENCES conjuntos_jogos(id) ON DELETE SET NULL` (0014); índice `idx_bolao_apostas_conjunto` |
| `comprovante_numero` | `TEXT` | |
| `comprovante_data` | `TEXT` | `AAAA-MM-DD` |
| `comprovante_horario` | `TEXT` | `HH:MM` |
| `criado_em` | `TEXT NOT NULL` | ISO 8601 |

Só conjunto com algum dos três campos preenchido vira linha.

**O `conjunto_id` existe só para o admin** reabrir o bolão com os conjuntos e
comprovantes preenchidos. A 0013 o dispensava de propósito; a 0014 reverte essa
parte. Nome e id de conjunto continuam proibidos na página pública (seção 8.4).
`SET NULL`, e não `CASCADE`: apagar um conjunto não pode apagar a prova de uma
aposta feita.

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
| GET | `/api/conjuntos?loteria=&incluir_arquivados=1` | — | `200 { conjuntos: [...] }`, com estratégia e `total_jogos` |
| POST | `/api/conjuntos` | `{ nome, nome_automatico?, loteria, estrategia: { tipo, dezenas_base, descricao, universo, dezenas_por_jogo, jogos_totais, garante_acertos, acertos_necessarios }, observacao, jogos, duplicados }` (campos `comprovante_*` são ignorados) | `200 { conjunto }`; `400` jogo inválido, loteria desconhecida, `duplicados` inválido, campo de desdobramento não inteiro ou incoerente; `409` jogos repetidos ou nome repetido (este último **não** acontece com `nome_automatico: true`) |
| GET | `/api/conjuntos/:id` | — | `200 { conjunto }` com `jogos`; `404` |
| PUT | `/api/conjuntos/:id` | igual ao POST | `200 { ok: true, total }`; **substitui o conjunto inteiro**; mesmos `400` e `409` |
| DELETE | `/api/conjuntos/:id` | — | `200 { ok: true }`; arquiva, não apaga |
| PUT | `/api/conjuntos/:id/arquivamento` | `{ "arquivado": false }` | `200 { ok: true, arquivado }`; sem tela no admin (seção 6) |
| PUT | `/api/boloes/:id/jogos` | `{ jogos, duplicados }` | `200 { ok: true, total }`; `409` jogos repetidos; apaga apostas e comprovante legado |
| POST | `/api/boloes/:id/jogos/conjuntos` | `{ conjuntos: [{ id, comprovante_numero, comprovante_data, comprovante_horario }], duplicados? }` | ver abaixo |
| PATCH | `/api/boloes/:id/apostas/:ordem/comprovante` | `{ comprovante_numero, comprovante_data, comprovante_horario }` (os três opcionais; os três vazios apagam o comprovante) | `200 { ok: true, aposta: { ordem, comprovante_* } }`; `400` formato de data/horário ou `ordem` inválida; `404` bolão inexistente ou bolão sem aposta nessa `ordem`. **Grava só os três campos**: jogos, apostas vizinhas, estratégia e `conjunto_id` ficam intactos |
| GET | `/api/boloes/:id` | — | traz `apostas`, com `ordem`, `conjunto_id` e os três campos, para o modal preencher o seletor, corrigir o comprovante pela `ordem` e avisar antes de apagá-las |
| GET | `/api/public/boloes/:codigo` | — | passou a trazer `apostas`, só com os três campos de comprovante |

**Desdobramento em números** (0015). Um desdobramento se descreve por números —
"garante uma quadra acertando 5 de um universo de 22, em 101 jogos" —, e não por
texto livre. Os cinco campos vão dentro de `estrategia` no corpo e voltam dentro
de `estrategia` na resposta (`serializeConjunto`), sempre presentes, nulos nos
outros tipos. Regras, em `lerDesdobramento` (`src/routes/conjuntos.js`):

- Inteiro maior que zero ou nulo. Texto e fração dão `400`.
- Só valem em `DESDOBRAMENTO`. Em outro tipo são **descartados em silêncio** e
  nem chegam a ser validados — mesma política com que `TERCEIROS` descarta
  `dezenas_base` (a tela nem oferece os campos; recusar daria um erro que o
  organizador não conseguiria explicar).
- Coerência, pelas regras de `LOTERIAS`/`regrasLoteria`: `universo` ≤ `faixaMax`;
  `dezenas_por_jogo` entre `dezenasMin` e `dezenasMax`; `acertos_necessarios` ≤
  `universo`; `garante_acertos` ≤ `acertos_necessarios` (não se garante uma quina
  acertando só 4).
- Todos opcionais, inclusive em `DESDOBRAMENTO`: nenhum preenchido é válido.
- **Privacidade:** `serializeConjunto` só serve às rotas `/api/conjuntos`
  (admin). Nada disso entra em `/api/public/*`; os testes-sentinela de
  `test/publico-apostas.test.js` seguem valendo.

**Nome automático do conjunto**
(`nomeAutomaticoConjunto(loteria, tipo, desdobramento = {}, versao = 1)` em
`src/lib/estrategias.js`). É `{SIGLA}-{TIPO3}`, depois blocos opcionais
separados por `_`, e sempre o `_v{n}` no fim. A sigla reusa `SIGLA_LOTERIA` de
`negocio.js`; o tipo entra em **três letras**: `SIMPLES`→`SIM`,
`DESDOBRAMENTO`→`DES`, `FECHAMENTO`→`FEC`, `SURPRESINHA`→`SUR`,
`TERCEIROS`→`TER`.

| Situação | Nome |
| --- | --- |
| Desdobramento completo | `MS-DES_22x6x101_4em5_v1` |
| Desdobramento sem a promessa | `MS-DES_22x6x101_v2` |
| Desdobramento só com universo e jogos totais | `MS-DES_22x101_v3` |
| Desdobramento sem número nenhum | `MS-DES_v4` |
| Simples | `MS-SIM_v5` |
| Fechamento · Surpresinha · Terceiros | `LF-FEC_v1` · `DS-SUR_v1` · `QN-TER_v1` |

- O bloco dos números só existe em desdobramento: universo, dezenas por jogo e
  jogos totais, nessa ordem, unidos por `x`.
- **Campo ausente some** e os outros não mudam de lugar: faltar o do meio dá
  `22x101`, igual ao que daria universo 22 com 101 dezenas por jogo. A
  ambiguidade é **de propósito** — o nome é curto para o organizador ler, e quem
  garante a unicidade é o `_v{n}`.
- A promessa é um bloco só e exige os **dois** números: `4em5`. `4em5` em vez de
  uma inicial porque "quadra" e "quina" começam com a mesma letra: na Mega-Sena
  e na Quina o nome seria ambíguo.
- A `versao` vem de fora (rota ou tela) porque depende dos conjuntos que já
  existem na loteria; a função é pura.

**O `_v{n}`.** Sequencial **por loteria**, na ordem de criação, presente
inclusive no primeiro conjunto da loteria:

- a próxima versão é o **maior `v` já usado naquela loteria + 1**
  (`proximaVersaoConjunto`), **nunca** a quantidade de conjuntos: contando
  conjuntos, arquivar ou apagar um faria o número voltar atrás e colidir com um
  nome que ainda existe. A conta inclui os **arquivados**;
- conta **todos** os conjuntos da loteria, não só os da mesma estratégia;
- **editar não renumera**: o `v` do próprio conjunto é preservado e só o resto
  do nome acompanha os números novos (`versaoDoNome` lê o `_v{n}` do nome
  gravado). Sem versão a preservar — nome do formato antigo, ou troca de loteria
  na edição — vale a próxima versão da loteria;
- nome sem `_v` não entra na conta: `MS-DESD-22-6-101-4em5` e `Meu conjunto`
  não consomem versão.

**Conjuntos do formato antigo não são renomeados.** `MS-DESD-22-6-101-4em5` e
`MS-SIMPLES` são dados em uso: renomear mudaria o nome que o organizador já
conhece. O formato novo vale para os próximos. Um conjunto antigo editado com o
nome automático **desligado** continua com o nome intacto; editado com ele
**ligado**, ganha o formato novo e a próxima versão da loteria (não havia `v` a
preservar).

**Unicidade com nome automático.** O índice `(loteria, nome)` é único, e dois
desdobramentos com os mesmos números geram o mesmo bloco de números. Por isso o
corpo aceita `nome_automatico: true`, que diz que o nome foi gerado, não
digitado:

- com `nome_automatico: true` o servidor **monta** o nome (o campo `nome` do
  corpo é dispensável e ignorado), com a versão calculada como acima. Na edição,
  o conjunto não colide consigo mesmo;
- o `_v{n}` já garante a unicidade no caminho normal, mas não manda em nome
  digitado à mão nem em dado importado: se mesmo assim o nome final já existir,
  vale o menor sufixo livre (`-2`, `-3`, ...) em vez de recusar — o índice único
  não aceitaria a duplicata. `versaoDoNome` entende esse sufixo (`_v3-2` é a
  versão 3), para que ele não faça o contador parar;
- sem o sinalizador, nada muda: nome repetido continua dando
  `409 Já existe um conjunto chamado "X" nessa loteria.` — o organizador
  escolheu o nome, só ele pode trocá-lo.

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

- `duplicados` aceita `'avisar'` (o padrão, quando ausente), `'manter'` ou
  `'remover'`; qualquer outro valor é `400`.
- Os três campos de comprovante são opcionais em cada item; só espaços contam
  como ausência.
- O formato antigo, `{ conjunto_ids: [...] }`, é recusado com `400`.
- `200 { ok: true, total }` — gravou `total` jogos.
- `409 { ok: false, duplicados: [{ dezenas, vezes, conjuntos }] }` — há jogos
  repetidos e `duplicados` é `'avisar'`; nada é gravado.
- `400` — lista vazia, id que não é texto, data ou horário fora do formato, mais de 20 conjuntos (limite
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
  jogos. A garantia é o servidor; os avisos da tela são cortesia.
- **Legado.** A página pública mostra o comprovante de `bolao_estrategias`
  apenas quando `apostas` vem vazio.
- **Privacidade.** A página pública exibe o comprovante de propósito, mas
  **nenhum nome e nenhum id de conjunto** pode chegar a ela. Há duas camadas;
  não remova uma confiando na outra:
  1. o `SELECT` de `worker/src/routes/public.js` nomeia as colunas, sem
     `conjunto_id` (nunca trocar por `SELECT *`);
  2. `serializeAposta`, em `worker/src/lib/serializers.js`, devolve só os três
     campos, mesmo que a linha traga mais. `serializeApostaAdmin`, que inclui
     `conjunto_id`, **nunca** pode ser usado em rota pública.

  Cada camada precisa de um teste isolado porque, olhando só a resposta pública,
  o id ou o nome de um conjunto só apareceria se as duas caíssem:

  - consulta: "a consulta pública não busca o conjunto_id no banco", em
    `worker/test/publico-apostas.test.js`, que observa as linhas lidas do banco;
  - serializador: "o serializador público descarta o conjunto_id mesmo que a
    linha o traga", em `worker/test/conjuntos-aplicar.test.js`;
  - ponta a ponta: "não expõe nome nem id de conjunto no detalhe público"
    (`conjuntos-aplicar.test.js`) e "a aposta não carrega id nem nome do
    conjunto" (`publico-apostas.test.js`).

  O outro caminho em que um nome quase vazou é a resolução de estratégia com
  tipos divergentes, em `worker/src/lib/conjuntos.js`: a descrição resultante é
  gravada em `bolao_estrategias.descricao`, que `GET /api/public/boloes/:codigo`
  devolve e `worker/public/jogos-e-resultado.html` exibe. Por isso ela é a frase
  fixa `Jogos de mais de um tipo de estratégia.`, sem nome nenhum. Teste: "não
  expõe os nomes dos conjuntos quando os tipos divergem" — ele aplica **dois**
  conjuntos com tipos divergentes, porque com um conjunto só esse ramo nem é
  executado.
- **Arquivar, nunca apagar** um conjunto: `DELETE /api/conjuntos/:id` preenche
  `arquivado_em`.
- **Validação no servidor, sempre.** O parse do texto colado acontece no
  navegador, mas `planAplicarConjuntos` revalida cada jogo contra as regras da
  loteria do bolão, mesmo que o conjunto já tenha sido validado na criação: a
  regra pode ter mudado desde então.

### 8.5 Arquivos e testes

| Arquivo | Papel |
| --- | --- |
| `worker/migrations/0010` a `0015` | Tabelas e colunas (seção 8.2) |
| `worker/src/lib/conjuntos.js` | `planAplicarConjuntos`, `detectarRepetidos`, `planJogosRepetidos` — funções puras, sem banco |
| `worker/src/lib/estrategias.js` | Lista única de tipos de estratégia, campos do desdobramento e `nomeAutomaticoConjunto` |
| `worker/src/routes/conjuntos.js` | CRUD e `lerConjuntos` |
| `worker/src/routes/jogos.js` | `putJogos`, `putEstrategia` e `aplicarConjuntos` |
| `worker/src/routes/boloes.js`, `public.js` | Devolvem `apostas` |
| `worker/src/lib/serializers.js` | `serializeConjunto`, `serializeAposta` (público), `serializeApostaAdmin` |
| `worker/public/index.html` | Página Conjuntos e seletor de conjuntos (novo bolão e modal 🎱 Jogos) |
| `worker/public/jogos-e-resultado.html` | Lista "Apostas registradas" |
| `worker/test/conjuntos.test.js` | As funções puras |
| `worker/test/conjuntos-rotas.test.js` | CRUD contra D1 real |
| `worker/test/conjuntos-schema.test.js` | Índices, `CHECK` e `ON DELETE CASCADE` |
| `worker/test/conjuntos-aposta-schema.test.js` | Migrações 0011 a 0014, inclusive que a recriação não perde jogos e que os três `comprovante_*` saíram de `conjuntos_jogos` |
| `worker/test/migracoes.test.js` | Migração 0014 |
| `worker/test/comprovante-aposta.test.js` | `PATCH /boloes/:id/apostas/:ordem/comprovante` — corrige só o comprovante |
| `worker/test/conjuntos-aplicar.test.js` | Aplicação, comprovantes e fronteira de privacidade |
| `worker/test/jogos-repetidos.test.js` | O `409` de jogos repetidos no cadastro |
| `worker/test/conjuntos-desdobramento.test.js` | Migração 0015, validação dos cinco campos, nome automático, o `_v{n}` (por loteria, sem voltar atrás ao arquivar, preservado na edição) e o 409 do nome digitado |
| `worker/test/publico-apostas.test.js` | `apostas` na resposta pública e as colunas que a consulta pública busca |
| `worker/test/publico-formatacao.test.js` | Formatação da data e da linha de aposta |

Os testes rodam com `npx vitest run` de dentro de `worker/`.

**Atenção:** `publico-formatacao.test.js` extrai o `<script>` inline de
`jogos-e-resultado.html` e o executa via `new Function`. Ele **quebra se o HTML
deixar de ter um único bloco `<script>`**.

### 8.6 Dívidas reconhecidas

- **O comprovante mora em dois lugares:** o legado em `bolao_estrategias`
  (um por bolão) e o novo em `bolao_apostas`. Os antigos não foram migrados.
- **A aposta é identificada pela `ordem` dentro do bolão**, não por id:
  `PATCH /api/boloes/:id/apostas/:ordem/comprovante`. O `UNIQUE (bolao_id,
  ordem)` já garante a chave, é o que a tela tem em mãos, e o escopo pelo bolão
  fica estrutural — não há como passar o id de um bolão com a aposta de outro.
  O preço: renumerar apostas mudaria a chave, e hoje só `aplicarConjuntos`
  numera (do zero, 1..n), então não acontece.
- **A rota `PATCH` não tem `atualizado_em`**: `bolao_apostas` (0013) não tem a
  coluna, e um `UPDATE` de três campos não justificou migração.
- **Toda aplicação de conjunto vira aposta, com comprovante ou sem.** É o que
  faz o modal 🎱 Jogos restaurar a lista inteira de conjuntos aplicados (seção
  5.1) — sem isso, o conjunto sem comprovante sumia da lista e os jogos dele
  eram apagados na aplicação seguinte. Em troca, existem apostas sem nada a
  exibir: a página pública `/jogos_e_resultado/` omite da listagem as apostas
  sem nenhum dos três campos, para não mostrar linha em branco sob "Apostas
  registradas".
- **`PUT /api/boloes/:id/estrategia` continua na API sem campo em tela
  nenhuma.** O único chamador no admin é a réplica de bolão
  (`copiarJogosEstrategia`), que copia tipo, dezenas-base e descrição, sem
  comprovante. A rota ainda aceita gravar o comprovante legado (com a mesma
  validação de formato da aplicação de conjuntos).
- **O universo do desdobramento é comparado com a maior dezena da loteria, não
  com a quantidade de dezenas.** A validação em `lerDesdobramento`
  (`worker/src/routes/conjuntos.js`) usa `regra.faixaMax`, que é o maior número
  que pode ser sorteado. Na Lotomania as dezenas vão de 00 a 99, então
  `faixaMax` é 99 e um universo de 100 números — que é o volante inteiro, caso
  legítimo — seria recusado. As duas grandezas se confundem porque nas demais
  loterias a faixa começa em 1 e os dois números coincidem. Não foi corrigido
  agora porque não há efeito prático: nenhum conjunto de Lotomania com
  desdobramento existe, e o conserto certo é a loteria publicar quantas dezenas
  tem (algo como `regra.totalDezenas`), o que mexe em `lib/loterias.js` e em
  quem mais lê `faixaMax`. Fica como dívida consciente: ao surgir o primeiro
  desdobramento de Lotomania, trocar a comparação pela quantidade de dezenas.
