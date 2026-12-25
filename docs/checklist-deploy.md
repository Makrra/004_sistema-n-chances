# Checklist de deploy

Checklist genérico, válido para qualquer mudança. Para o passo a passo de uma
funcionalidade específica, veja os planos próprios em `docs/`.

O sistema está em uso real: há bolões abertos, dinheiro em saldo e
participantes esperando rateio. Este checklist existe para que nenhuma
entrega dependa de memória.

## A regra que não se quebra

**Código é reversível; banco não.**

`wrangler rollback` devolve o Worker à versão anterior em segundos. Nenhum
comando devolve uma coluna apagada ou um dado sobrescrito. Por isso:

- Migração **nunca** apaga nem renomeia nada na mesma entrega que muda código.
- Para trocar um campo de lugar, faça em etapas separadas, com dias de
  intervalo: adiciona o novo → o código escreve nos dois → preenche o
  histórico → o código passa a ler do novo → só então, muito depois, remove o
  antigo.
- Antes de qualquer migração em produção, **faça o backup** (abaixo).

## Atenção: entrega "conjunto como aposta" (migrações 0011 a 0014)

> **Esta entrega NÃO é puramente aditiva.** A 0012 **recria**
> `conjuntos_jogos` e `bolao_estrategias`, com dados reais, para alterar um
> `CHECK` (o SQLite não altera `CHECK` no lugar), e a 0014 **apaga colunas**. É
> uma exceção consciente à regra acima. O backup deixa de ser precaução e é
> **obrigatório**, e `wrangler rollback` **não** desfaz nenhuma das duas.

| Migração | O que faz |
| --- | --- |
| `0011_conjunto_comprovante.sql` | Três colunas novas em `conjuntos_jogos` (aditiva) |
| `0012_estrategia_terceiros.sql` | **Recria** duas tabelas |
| `0013_bolao_apostas.sql` | Tabela nova `bolao_apostas` (aditiva) |
| `0014_comprovante_na_aplicacao.sql` | `DROP COLUMN` das três colunas da 0011; `ADD COLUMN conjunto_id` em `bolao_apostas`, com índice |
| `0015_desdobramento_campos.sql` | `ADD COLUMN` dos cinco campos do desdobramento em `conjuntos_jogos` — **aditiva** (só `ADD COLUMN`, não recria tabela, nada é apagado) |

**Sobre a 0014:** é só `DROP COLUMN` mais `ADD COLUMN` (e um índice). Não recria
tabela, portanto não pede o cuidado com cascata que a 0012 exigiu. As colunas
apagadas nascem na 0011, desta mesma entrega. Anotação de 2026-12-24: nenhuma
das quatro havia sido aplicada em produção, e nesse caso não há dado a perder
lá. Confirme com o `migrations list` abaixo.

**As quatro precisam estar aplicadas no D1 remoto antes de o código novo
entrar.** O `migrations apply` aplica as pendentes em ordem. Sem a 0014, aplicar
a um bolão conjuntos **com comprovante** falha (`conjunto_id` não existe). Sem
comprovante nenhum a aplicação funciona, então um teste desse tipo não prova que
a 0014 foi aplicada.

Antes de migrar cada ambiente, confira o que está pendente (de dentro de
`worker/`):

```
npx wrangler d1 migrations list n-chances-db-staging --remote --env staging
npx wrangler d1 migrations list n-chances-db-prod --remote --env production
```

### Por que a 0012 é o ponto de risco

O D1 aplica migrações com as foreign keys **ligadas**. O `DROP TABLE` de
`conjuntos_jogos` dispara `ON DELETE CASCADE` e apaga os jogos de todos os
conjuntos. Por isso a 0012 os copia para `conjunto_jogos_itens_bkp` antes do
`DROP` e os restaura depois do `RENAME`. **Não remova essas linhas.** A mesma
premissa vale para qualquer migração futura que recrie uma tabela referenciada
com cascata, `boloes` inclusive.

Essa proteção só é suficiente sozinha se `wrangler d1 migrations apply --remote`
desfizer o arquivo inteiro quando uma instrução falha no meio. **Essa garantia
não foi verificada** (não é verificável localmente nem controlável pelo código).
Sem desfazimento, uma falha no meio deixa os jogos apenas em
`conjunto_jogos_itens_bkp`: recuperáveis, mas só por quem sabe que essa tabela
existe.

### Ensaio em staging (obrigatório antes de produção)

> **Anotação de 2026-12-24** (registro do desenvolvimento, não verificação feita
> na hora de publicar): a 0012 foi ensaiada em staging, com os itens dos
> conjuntos sobrevivendo à recriação, e o staging tinha as migrações até a 0013.
> As contagens desse ensaio não estão registradas no repositório.

**Antes de seguir**, confirme o que está pendente no staging com
`wrangler d1 migrations list` (comando acima). Os passos abaixo supõem que só
falta a 0014; se a 0012 ainda estiver pendente, garanta antes que há dados de
teste (um conjunto com jogos e um bolão com estratégia e comprovante).

- [ ] `npm run db:backup:staging`
- [ ] Anotar as contagens:

```
npx wrangler d1 execute n-chances-db-staging --remote --env staging --command "SELECT (SELECT COUNT(*) FROM conjuntos_jogos) AS conjuntos, (SELECT COUNT(*) FROM conjunto_jogos_itens) AS itens, (SELECT COUNT(*) FROM bolao_estrategias) AS estrategias"
```

- [ ] Aplicar as pendentes e repetir a consulta: as três contagens têm de ser
      **iguais** às anotadas.
- [ ] Publicar o Worker em staging logo em seguida (o código anterior deste
      branch não grava conjuntos sem as colunas apagadas) e testar: criar um
      conjunto do tipo Bolão de terceiros; criar um bolão aplicando dois
      conjuntos, um com comprovante e outro sem (conferir o aviso); conferir o
      comprovante em `/jogos_e_resultado/{codigo}` numa aba anônima, sem nome
      nem id de conjunto; salvar jogos digitados e conferir o aviso (cancelar não
      grava nada); abrir um bolão antigo com comprovante e ver que ele continua
      aparecendo.
- [ ] **Ensaiar a rota nova** (`PATCH /boloes/:id/apostas/:ordem/comprovante`,
      a única rota de escrita nova deste branch). Ela corrige **só** os três
      campos `comprovante_*` da aposta daquela `ordem`; não encosta nos jogos,
      nas outras apostas nem no conjunto de origem. **Não** use "🎲 Aplicar
      conjuntos" para isso: aplicar reescreve todos os jogos e todos os
      comprovantes do bolão.
  - [ ] Anotar quantos jogos o bolão tem (a lista do modal **🎱 Jogos**, ou
        `SELECT COUNT(*) FROM jogos WHERE bolao_id='...'`).
  - [ ] Em **🎱 Jogos** → "🎲 CONJUNTOS APLICADOS E COMPROVANTES", editar o
        número do comprovante de uma aposta já gravada e clicar em
        **Salvar comprovante** (o botão só aparece em aposta que já existe no
        banco). Conferir o toast "Comprovante da aposta N salvo!".
  - [ ] Conferir que a **contagem de jogos do bolão NÃO mudou** e que o número
        novo aparece em `/jogos_e_resultado/{codigo}`.
  - [ ] Apagar o comprovante de uma aposta: limpar os três campos (número, data
        e horário) e clicar em **Salvar comprovante**; confirmar o aviso. A
        aposta tem de **sumir** das "Apostas registradas" de
        `/jogos_e_resultado/{codigo}` (a consulta pública filtra por
        `comprovante_numero IS NOT NULL`), e a contagem de jogos do bolão, de
        novo, **não pode mudar**.

### Produção

- [ ] `npm run db:backup:prod` terminou sem erro e o arquivo não está vazio.
      **Sem isso, não migre.**
- [ ] O dump tem dados reais de participantes: fica em `worker/backups/` (no
      `.gitignore`) e **nunca** é versionado nem compartilhado.
- [ ] Anotar o horário (ponto de restauração do Time Travel).
- [ ] Rodar a consulta de contagens (acima) em produção, com
      `n-chances-db-prod` e `--env production`, antes e depois.
- [ ] Migrar, conferir as contagens e **só então** publicar o Worker.

### Se a migração falhar no meio

> **As receitas desta seção nunca foram ensaiadas.** São procedimento de
> emergência não testado: confira o resultado de cada passo e não confie nelas
> mais do que no backup.

**Não rode a migração de novo, não publique o Worker e não apague nenhuma
tabela `_bkp` ou `_new`.** Antes de qualquer comando, veja quais tabelas
existem (`SELECT name FROM sqlite_master WHERE type='table'`).

**Janela em que a receita não se aplica: a parada entre o `DROP` e o `RENAME`.**
Se `conjuntos_jogos` não existe (há `conjuntos_jogos_new` no lugar), o `INSERT`
abaixo falha. O mesmo estado pode ocorrer com `bolao_estrategias`
(existe só `bolao_estrategias_new`). Nesses casos, não tente consertar à mão:
restaure o banco a partir do backup do D1 tirado logo antes de migrar (seção
"Produção" acima; opções de restauração na seção 5). O que foi gravado depois
do backup se perde e precisa ser refeito.

**Fora dessa janela**, se `conjuntos_jogos` existe e os jogos dos conjuntos
sumiram, eles estão em `conjunto_jogos_itens_bkp` e voltam com
`INSERT OR IGNORE INTO conjunto_jogos_itens SELECT * FROM conjunto_jogos_itens_bkp;`

Essa linha recupera os jogos, mas deixa a migração incompleta e não registrada.
Para voltar a um estado íntegro, restaure o backup e investigue a falha em
staging.

### Depois de publicar: cuidado com rollback

**No staging, não faça rollback para uma versão anterior deste branch:** ela
grava as colunas que a 0014 apagou, e criar ou editar conjuntos falha. Corrija
para frente e publique de novo.

Em **produção**, o Worker anterior funciona com o esquema novo, mas não conhece
`bolao_apostas`:
os comprovantes novos somem da página pública enquanto ele estiver no ar, e
**trocar jogos nele não apaga as apostas**. Ao republicar a versão nova, elas
reapareceriam sobre jogos que não são os delas. Se houve rollback, reaplique os
conjuntos nos bolões editados nesse intervalo. Os comprovantes antigos zerados
por trocas de jogos não voltam com o rollback.

## 1. Antes de publicar

- [ ] `cd worker && npm install`
- [ ] `npm test` — a suíte precisa passar inteira. Teste vermelho não vira
      "depois eu vejo": ou o código está errado, ou a regra mudou de
      propósito e o teste precisa ser atualizado **conscientemente**.
- [ ] Revisar o diff: `git status` e `git diff`.
- [ ] `npx wrangler whoami` — confirmar que é a conta certa da Cloudflare.
- [ ] Se há migração nova: `npm run db:migrate:local` e testar com
      `npx wrangler dev --local`.

## 2. Staging

- [ ] Migração: `npx wrangler d1 migrations apply n-chances-db-staging --remote --env staging`
- [ ] Deploy: `npx wrangler deploy --env staging`
- [ ] Testar em `https://staging.nchances.com.br` o caminho que a mudança
      toca, de ponta a ponta.
- [ ] Se a mudança mexe na página pública, testar `/jogos_e_resultado/{codigo}` numa aba
      anônima — ela não pode pedir login nem expor dado de participante.

## 3. Backup de produção (obrigatório antes de migrar)

```
cd worker
npm run db:backup:prod
```

Gera `worker/backups/n-chances-db-prod-AAAA-MM-DDTHH-MM-SS.sql`.

- [ ] Backup criado **e o comando terminou sem erro**. Se falhou, pare: não
      migre sem backup.
- [ ] Conferir que o arquivo não está vazio.
- [ ] A migração `0010_conjuntos_jogos.sql` é aditiva (só `CREATE TABLE` e
      `CREATE INDEX`), então um `wrangler rollback` do Worker é seguro: as
      tabelas novas ficam ociosas até o Worker voltar. Mesmo assim, backup
      antes de aplicar.

O dump tem telefones, valores e participações reais. `worker/backups/` está
no `.gitignore` e **este repositório é público** — nunca versione nem
compartilhe esse arquivo.

A Cloudflare também oferece Time Travel no D1 (restauração para um ponto no
tempo dos últimos 30 dias). É uma segunda rede, não substituta: o dump local
é seu e não depende de a conta estar acessível.

## 4. Produção

- [ ] Escolher a janela: evite publicar perto do horário do sorteio ou com
      bolão fechando, quando há gente usando e pagando.
- [ ] Migração: `npx wrangler d1 migrations apply n-chances-db-prod --remote --env production`
- [ ] Deploy: `npx wrangler deploy --env production`
- [ ] Testar em `https://nchances.com.br` o mesmo caminho testado em staging.
- [ ] Conferir o acesso alternativo `https://n-chances-production.nchancees.workers.dev`
      se a mudança afeta roteamento ou assets.

## 5. Se der errado

1. **Worker**: `npx wrangler rollback --env production` volta a versão anterior.
2. **Banco**: não há desfazer automático. Opções, nesta ordem:
   - Time Travel da Cloudflare, se a janela de 30 dias cobre;
   - restaurar do dump de `worker/backups/`;
   - corrigir com uma migração nova, para frente.
3. Depois de estabilizar, escreva um teste que reproduza o que passou
   despercebido — é assim que a suíte cresce onde dói.

## 6. Depois

- [ ] Commit e push do branch da tarefa.
- [ ] Atualizar a documentação em `docs/` se o comportamento mudou.
