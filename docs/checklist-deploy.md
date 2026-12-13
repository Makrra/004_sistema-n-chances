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
- [ ] Se a mudança mexe na página pública, testar `/c/{codigo}` numa aba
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
