# Funcionalidade: Conjuntos de Jogos

Guia para o organizador do Sistema N Chances. Explica o que são os conjuntos de
jogos, como criá-los e como usá-los ao montar um bolão.

---

## 1. Para que serve

Antes, os jogos só existiam dentro de um bolão. Quem repete uma estratégia
(por exemplo, um fechamento que já funcionou para a Quina) precisava colar tudo
de novo a cada bolão.

Um **conjunto** é uma lista de jogos com um nome, guardada para ser
reaproveitada. Você monta uma vez e escolhe quando for criar um bolão novo.

## 2. O que um conjunto contém

- **Nome**, único dentro de cada loteria.
- **Loteria** à qual pertence. Um conjunto de Quina só aparece para bolões de
  Quina.
- **Jogos**: uma ou mais combinações de dezenas, validadas pelas regras da
  loteria.
- **Estratégia**: o tipo (jogos avulsos, surpresinha, desdobramento ou
  fechamento), as dezenas-base e a descrição, quando houver.
- **Observação** opcional, só para você se lembrar do que o conjunto é.

### O que um conjunto não contém: o comprovante

O número, a data e o horário do comprovante **nunca entram em um conjunto**. O
comprovante é da aposta que foi registrada na lotérica para um bolão específico.
Como o conjunto é reaproveitado em vários bolões, levar o comprovante junto
faria o bolão seguinte exibir o comprovante de outro. Por isso, ao salvar um
conjunto a partir de um bolão, o comprovante é deixado de fora, e ao aplicar um
conjunto o comprovante do bolão não é alterado.

## 3. Duas formas de criar um conjunto

### 3.1 Pela tela Conjuntos

Na tela de Bolões, toque em **🎲 Conjuntos** (no topo) e depois em
**+ Novo conjunto**. Informe nome, loteria, estratégia e cole os jogos, um por
linha. O sistema avisa linha por linha se algum jogo não respeita as regras da
loteria. Na mesma tela você pode editar, duplicar e arquivar conjuntos.

### 3.2 A partir de um bolão

Abra **🎱 Jogos** em um bolão e use **💾 Salvar como conjunto**.

- O conjunto leva exatamente o que está na tela do modal: os jogos do campo de
  texto e a estratégia dos campos. Não é preciso salvar o bolão antes, mas
  jogos com erro precisam ser corrigidos.
- A loteria é a do bolão. Você não escolhe aqui.
- O sistema sugere um nome e você pode trocá-lo.
- Se já existir um conjunto com esse nome na mesma loteria, o sistema avisa e
  pede outro nome, sem perder o que foi digitado.

## 4. Usando conjuntos ao criar um bolão

No formulário de **novo bolão**, depois de escolher a loteria, aparece a lista
dos conjuntos dela. Marque um ou mais.

- A **ordem em que você marca** é a ordem em que os jogos entram no bolão.
- Aplicar **copia** os números para o bolão. Depois disso o bolão tem os jogos
  dele: editar ou arquivar o conjunto não muda bolões que já o usaram, e editar
  os jogos do bolão não muda o conjunto.
- Aplicar **substitui** a lista de jogos do bolão inteira.
- Os visitantes da página pública do bolão veem só os jogos. O nome do conjunto
  não aparece para eles.

### Estratégia do bolão

- Se todos os conjuntos marcados têm o mesmo tipo de estratégia, o bolão adota
  esse tipo.
- Se os tipos são diferentes, o bolão fica como jogos avulsos, com a descrição
  genérica "Jogos de mais de um tipo de estratégia." — de propósito sem nome de
  conjunto nenhum, porque essa descrição aparece na página pública.
- As dezenas-base só são levadas para o bolão quando **um único** conjunto é
  aplicado. Com vários, elas seriam misturadas sem sentido.
- O comprovante do bolão não é tocado.

### Jogos repetidos entre conjuntos

Se o mesmo jogo aparece em mais de um conjunto marcado, o sistema mostra quais
são e em quais conjuntos estão, e pergunta o que fazer:

- **OK**: mantém uma só cópia de cada jogo repetido.
- **Cancelar**: mantém todos como estão, repetidos.

Em qualquer caso o bolão já existe quando a pergunta aparece, então nada do que
você já fez se perde.

### Se a aplicação falhar

Se o bolão foi criado mas os conjuntos não puderam ser aplicados, o sistema
avisa claramente. Basta abrir **🎱 Jogos** no cartão do bolão e usar
**🎲 Inserir de um conjunto** (seção 5) para aplicá-los de novo.

## 5. Inserindo conjuntos em um bolão que já existe

Em **🎱 Jogos**, ao lado de **💾 Salvar como conjunto**, há o botão
**🎲 Inserir de um conjunto**. Ele usa a mesma regra da criação do bolão, só
que num bolão que já está lá.

1. O sistema mostra os conjuntos da loteria daquele bolão, numerados.
2. Você digita os números na ordem desejada, separados por vírgula (ex.: `2,1`).
   A ordem digitada é a ordem em que os jogos entram.
3. Os jogos do bolão são **substituídos** pelos jogos dos conjuntos escolhidos.
   Se o bolão já tiver jogos, o sistema pede confirmação antes.
4. Jogos repetidos entre os conjuntos escolhidos abrem a mesma pergunta da
   seção 4 (**OK** remove os repetidos, **Cancelar** mantém todos).
5. Terminando, o modal reabre já com os jogos e a estratégia novos.

O comprovante do bolão não é tocado. Se algo der errado, nada é gravado e os
jogos do bolão continuam exatamente como estavam.

## 6. Arquivar não é apagar

**Arquivar** tira o conjunto das listas e do seletor do novo bolão, mas ele
continua guardado. Não existe exclusão definitiva de conjunto no sistema.
Bolões que usaram o conjunto não são afetados.

Desarquivar ainda **não tem tela**: a rota existe na API
(`PUT /api/conjuntos/:id/arquivamento`), mas nenhum botão do admin a chama.
Pelo celular, arquivar é um caminho só de ida por enquanto — os dados não são
apagados e um conjunto arquivado pode voltar quando a tela existir.

## 7. Limites e o que ficou de fora

- Não há registro de qual bolão usou qual conjunto: aplicar copia os números e
  só isso.
- Aplicar sempre substitui os jogos; não existe modo de acrescentar aos jogos
  que o bolão já tem.
- O sistema não gera combinações. O conjunto guarda jogos que você já tem
  prontos.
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
| `src/routes/conjuntos.js` → `TIPOS_ESTRATEGIA` e o `CHECK` da coluna `estrategia_tipo` | `public/index.html` → `ESTRATEGIA_LABEL` (e o `<select>` do modal 🎱 Jogos) | Um tipo novo não aparece no formulário, ou um tipo removido vira erro de `CHECK` no gravar |
| `src/lib/negocio.js` → `SIGLA_LOTERIA` | `public/index.html` → `LOTERIA_LABEL` | Nomes de loteria diferentes entre a tela e os textos gerados |

A página pública `worker/public/jogos-e-resultado.html` tem um terceiro espelho
das mesmas cores, na sua própria constante `LOTERIAS` (nome, emoji, cor, tema).
Ao mexer em `src/lib/loterias.js`, confira os dois HTMLs.

Todo o JavaScript desta funcionalidade no admin vive entre os comentários
`CONJUNTOS DE JOGOS  (início)` e `CONJUNTOS DE JOGOS  (fim)`, para que a
separação futura de `index.html` seja um recorte e não uma arqueologia. Código
novo da funcionalidade entra dentro desse bloco.

### 8.2 Modelo de dados

Migração `worker/migrations/0010_conjuntos_jogos.sql`, puramente aditiva (só
`CREATE TABLE`/`CREATE INDEX`).

`conjuntos_jogos`:

| Coluna | Tipo | Notas |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` | `crypto.randomUUID()` gerado no Worker |
| `nome` | `TEXT NOT NULL` | Texto livre do organizador |
| `loteria` | `TEXT NOT NULL` | Chave de `LOTERIAS` |
| `estrategia_tipo` | `TEXT NOT NULL DEFAULT 'SIMPLES'` | `CHECK` em `SIMPLES`, `DESDOBRAMENTO`, `FECHAMENTO`, `SURPRESINHA` |
| `estrategia_dezenas_base` | `TEXT` | JSON, ex. `"[1,4,7,12]"` |
| `estrategia_descricao` | `TEXT` | Opcional |
| `observacao` | `TEXT` | Opcional, só para o organizador |
| `arquivado_em` | `TEXT` | ISO 8601; preenchido = fora das listas e do seletor |
| `criado_em` | `TEXT NOT NULL` | ISO 8601, escrito pelo Worker |
| `atualizado_em` | `TEXT` | ISO 8601 |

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

**Não existe coluna de comprovante em nenhuma das duas tabelas**, e isso é
intencional — ver 8.4.

### 8.3 Rotas

Todas atrás do Cloudflare Access, registradas em `worker/src/index.js`.

| Método | Rota | Corpo | Resposta |
| --- | --- | --- | --- |
| GET | `/api/conjuntos?loteria=&incluir_arquivados=1` | — | `200 { conjuntos: [{ id, nome, loteria, estrategia, observacao, arquivado_em, total_jogos, ... }] }` |
| POST | `/api/conjuntos` | `{ nome, loteria, estrategia: { tipo, dezenas_base, descricao }, observacao, jogos: [[...], ...] }` | `200 { conjunto }` com os jogos; `400` jogo inválido ou loteria desconhecida; `409` nome repetido na loteria |
| GET | `/api/conjuntos/:id` | — | `200 { conjunto }` com `jogos`; `404` |
| PUT | `/api/conjuntos/:id` | igual ao POST | `200 { ok: true, total }`; **substitui a lista de jogos inteira**; `409` nome repetido |
| DELETE | `/api/conjuntos/:id` | — | `200 { ok: true }`; arquiva, não apaga |
| PUT | `/api/conjuntos/:id/arquivamento` | `{ "arquivado": false }` | `200 { ok: true, arquivado }`; sem tela no admin (seção 6) |
| POST | `/api/boloes/:id/jogos/conjuntos` | `{ conjunto_ids: [...], duplicados }` | ver abaixo |

`POST /api/boloes/:id/jogos/conjuntos` em detalhe:

- `duplicados` é opcional e, ausente, vale `'avisar'`. Os únicos valores
  aceitos são `'avisar'`, `'manter'` e `'remover'`; qualquer outro é `400`.
  A validação é estrita de propósito: a função pura trata tudo que não for
  `'remover'` como "mantém tudo", então um `'remove'` sem validação gravaria
  os repetidos em silêncio.
- `200 { ok: true, total }` — gravou `total` jogos.
- `409 { ok: false, duplicados: [{ dezenas, vezes, conjuntos }] }` — só com
  `duplicados: 'avisar'`. **Nada é gravado.** O admin mostra o relatório e
  reenvia com `'manter'` ou `'remover'`. `conjuntos` traz os nomes dos
  conjuntos de origem: é resposta autenticada, nunca pública.
- `400` — lista vazia, id que não é texto, mais de 20 conjuntos (limite
  técnico: `lerConjuntos` monta um `IN (...)` com um parâmetro por id e o D1
  aceita cerca de 100 por consulta), conjunto inexistente, conjunto de outra
  loteria, ou jogo que não passa na revalidação.
- `404` — bolão inexistente.

Os jogos e a estratégia são gravados num único `env.DB.batch()`: ou entra
tudo, ou não entra nada.

### 8.4 Regras que não podem regredir

- **Comprovante.** `comprovante_numero`, `comprovante_data` e
  `comprovante_horario` nunca entram nem saem de um conjunto. O `UPDATE` de
  `bolao_estrategias` em `aplicarConjuntos` omite essas três colunas de
  propósito, para preservar o que o bolão de destino já tinha. Teste:
  `worker/test/conjuntos-aplicar.test.js`, "preserva o comprovante que já
  estava no bolão".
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
- **Arquivar, nunca apagar.** Não há `DELETE` de linha em lugar nenhum da
  funcionalidade; `DELETE /api/conjuntos/:id` preenche `arquivado_em`.
- **Validação no servidor, sempre.** O parse do texto colado acontece no
  navegador, mas `planAplicarConjuntos` revalida cada jogo contra as regras da
  loteria do bolão, mesmo que o conjunto já tenha sido validado na criação: a
  regra pode ter mudado desde então.

### 8.5 Arquivos

| Arquivo | Papel |
| --- | --- |
| `worker/migrations/0010_conjuntos_jogos.sql` | As duas tabelas |
| `worker/src/lib/conjuntos.js` | `planAplicarConjuntos` — função pura, sem banco |
| `worker/src/routes/conjuntos.js` | CRUD e `lerConjuntos` |
| `worker/src/routes/jogos.js` | `aplicarConjuntos` (o endpoint do bolão) |
| `worker/src/lib/serializers.js` | `serializeConjunto` |
| `worker/public/index.html` | Página Conjuntos, seletor do novo bolão e os dois botões do modal 🎱 Jogos |
| `worker/test/conjuntos.test.js` | A função pura |
| `worker/test/conjuntos-rotas.test.js` | CRUD contra D1 real |
| `worker/test/conjuntos-schema.test.js` | Índices, `CHECK` e `ON DELETE CASCADE` |
| `worker/test/conjuntos-aplicar.test.js` | O endpoint de aplicação e a fronteira de privacidade |
