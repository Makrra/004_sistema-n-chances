# Link pessoal "Meus bolões" — o participante consulta sozinho

Data: 2026-12-29
Branch: `001_implementacoes/link-pessoal-meus-boloes`
Status: especificação aprovada em conversa, implementação não iniciada

## 1. Problema

Os participantes têm dificuldade de saber em qual bolão estão e quanto têm de
saldo, e perguntam ao organizador. A página pública (`/jogos_e_resultado`) lista
os bolões, mas é anônima: por regra de `src/routes/public.js`, **nunca** devolve
telefone, nome ou dado de participação. A relação participante ↔ bolão
(`participacoes`, por telefone) só existe do lado do organizador.

## 2. Solução em uma frase

Cada participante recebe, **uma vez**, um **link pessoal** e secreto. Aberto, ele
mostra os bolões ativos do participante e o saldo (escondido até ele tocar em
"Mostrar"). O organizador envia o link pelo WhatsApp, um a um.

## 3. Decisões tomadas

| Decisão | Escolha | Motivo |
| --- | --- | --- |
| Como o participante se identifica | Token longo e aleatório na URL (link pessoal) | Menor custo operacional: sem serviço pago, sem senha, link enviado uma vez. Com dezenas de participantes, basta |
| Saldo | Aparece na página, **escondido por padrão** | Resolve a dor do saldo; esconder protege contra quem olha por cima do ombro, sem criar senha |
| Quais bolões aparecem | Os que ainda não foram sorteados **e** os sorteados há até 3 dias | Mesma janela que a home pública já usa; deixa conferir o resultado |
| Geração dos links | Todos de uma vez, na migração; novos usuários recebem no cadastro | O organizador envia um a um depois |
| Envio | Manual, pelo WhatsApp, com texto pronto (seção 9) | Sem integração paga |
| Status de pagamento no cartão | Mostrar ("Pago" / "Pagamento pendente") | Sem ele o participante voltaria a perguntar ao organizador |

**Fora de escopo (de propósito):** pedir saque pela tela (mexe em dinheiro,
precisa de desenho próprio); PIN ou senha; OTP por WhatsApp; lembretes
automáticos; histórico de bolões antigos.

## 4. Quais bolões aparecem

Uma participação aparece quando **todas** as condições valem:

- `participacoes.status_pagamento` é diferente de `cancelado`;
- `boloes.status` está em `ABERTO`, `FECHADO` ou `SORTEADO`;
- `date(boloes.data_sorteio, '+3 days') >= hoje`, onde **`hoje` é calculado em
  `America/Sao_Paulo`** no Worker e passado como parâmetro. Não usar
  `date('now')` do SQLite: ele é UTC e, à noite, "hoje" vira o dia seguinte
  (mesmo tipo de erro registrado em `docs/fix-data-sorteio-fuso.md`).

Ordem: `data_sorteio` crescente (o mais próximo primeiro).

Cada cartão tem dois estados:

| Estado | Condição | Etiqueta | Ação do cartão |
| --- | --- | --- | --- |
| Aguardando sorteio | `data_sorteio >= hoje` e status ≠ `SORTEADO` | nenhuma | "Ver jogos" |
| Sorteado | status `SORTEADO` ou `data_sorteio < hoje` | "Sorteado" | "Ver resultado" |

A ação leva a `/jogos_e_resultado/:codigo`, que já existe. Bolão sem `codigo`
aparece **sem a ação** (não há página para onde ir), com o restante igual.

Depois de 3 dias o cartão some sozinho. O saldo e o extrato não dependem disso:
o prêmio entra neles.

## 5. Modelo de dados

Migração `0016_token_acesso_usuario.sql`:

```sql
ALTER TABLE usuarios ADD COLUMN token_acesso TEXT;

UPDATE usuarios
SET token_acesso = lower(hex(randomblob(24)))
WHERE token_acesso IS NULL;

CREATE UNIQUE INDEX idx_usuarios_token_acesso ON usuarios(token_acesso);
```

- `randomblob(24)` dá 192 bits, 48 caracteres hexadecimais. Impossível de
  adivinhar.
- O `ALTER TABLE` do SQLite/D1 não aceita `UNIQUE` em coluna adicionada, por isso
  o índice único vem depois do `UPDATE`.
- A coluna fica **anulável** no esquema (D1 não permite `NOT NULL` sem default em
  `ADD COLUMN`). A garantia de preenchimento é do cadastro (seção 6) e de um
  teste.
- O token é separado do telefone, que é a chave primária e pode mudar
  (`ON UPDATE CASCADE`). Trocar o telefone **não** troca o token.
- **Antes de aplicar em produção:** `npm run db:backup:prod` (já existe).

## 6. Rotas

### 6.1 Pública — `GET /api/public/meus-boloes/:token`

Entra na lista de rotas públicas de `src/index.js`, ao lado das duas existentes,
e é coberta pelo bypass do Access que `/api/public/*` já tem.

Resposta, quando o token existe:

```json
{
  "usuario": { "primeiro_nome": "Maria" },
  "saldo_centavos": 5800,
  "movimentacoes": [
    { "data": "2026-12-28", "tipo": "premio", "descricao": "Prêmio Quina 7050", "valor_centavos": 3800 }
  ],
  "saque_pendente": false,
  "boloes": [
    {
      "codigo": "abc123",
      "titulo": "Mega-Sena",
      "loteria": "mega-sena",
      "concurso": 2850,
      "data_sorteio": "2027-01-03",
      "sorteado": false,
      "cotas_meias": 2,
      "status_pagamento": "pago"
    }
  ]
}
```

- `movimentacoes`: as **5 últimas** do `extrato` do usuário, mais recentes
  primeiro. `valor_centavos` com sinal: positivo para `credito` e `premio`,
  negativo para `debito` e `saque`.
- `saque_pendente`: `true` se houver linha em `saques` com status `pendente` ou
  `aprovado`.
- `primeiro_nome`: só a primeira palavra de `apelido` ou de `nome_completo`.
- **Token inexistente:** `404` com mensagem genérica ("Link inválido."), sem
  distinguir "nunca existiu" de "foi trocado".
- **Nunca devolve:** telefone, e-mail, nome completo, `chave_pix`, `token_acesso`,
  dados de outros participantes, nem o `id` interno do bolão ou do usuário.
- Cabeçalho `Cache-Control: no-store` e `X-Robots-Tag: noindex` em toda
  resposta, para o conteúdo de uma pessoa nunca ir para o cache de outra nem
  para um buscador.

### 6.2 Organizador

Atrás do Cloudflare Access, como as demais rotas de `/api/usuarios`:

- `GET /api/usuarios` passa a incluir `token_acesso` no serializador do
  organizador (e **só nele**, nunca no público).
- `POST /api/usuarios/:telefone/token` — gera um token novo e invalida o antigo.
  Resposta: `{ "token_acesso": "..." }`.
- `POST /api/usuarios` (cadastro) passa a gravar `token_acesso` com 24 bytes de
  `crypto.getRandomValues`, em hexadecimal minúsculo.

## 7. A tela

Arquivo estático novo `worker/public/meus-boloes.html`, no mesmo molde de
`jogos-e-resultado.html` (mesma paleta: `--bg #0c1712`, `--card #16251e`,
`--accent #A4C73E`, etc.). O Worker serve a página em `/meus-boloes/:token` e ela
lê o token de `location.pathname`.

Estrutura, de cima para baixo:

1. Saudação: "Olá, {primeiro_nome}".
2. **Cartão de saldo**, escondido: `R$ ••••` e o botão **Mostrar**. Ao tocar, o
   saldo aparece com as últimas movimentações, e o botão vira **Ocultar**. O
   estado é só em memória: ao recarregar a página, volta escondido. Se
   `saque_pendente`, uma linha "Você tem um saque em processamento".
3. **"Bolões ativos (N)"** com um cartão por bolão (seção 4).
4. Texto final: "Salve esta página na tela inicial para abrir com um toque."

Estados alternativos:

| Situação | O que mostra |
| --- | --- |
| Sem bolões ativos | "Quando você entrar num bolão, ele aparece aqui." O saldo continua visível (escondido) |
| Token inválido (404) | "Link inválido. Peça um novo link ao organizador." Nada mais |
| Falha de rede | Mensagem de erro com botão "Tentar de novo" |

Requisitos:

- Valores sempre formatados em reais (`pt-BR`), nunca centavos crus.
- Datas `AAAA-MM-DD` formatadas **sem** passar por `new Date(string)`, que
  retrocede um dia no fuso do Brasil (ver `docs/fix-data-sorteio-fuso.md`). Usar
  a mesma função da página pública.
- Todo texto vindo da API entra no DOM por `textContent`, nunca por
  `innerHTML`.
- `<meta name="robots" content="noindex">` e `<meta name="referrer"
  content="no-referrer">`, para o token não vazar em links externos.
- Instalável: reaproveita `manifest.json` e `sw.js`. O `sw.js` já não guarda
  chamadas de API em cache (os dados vêm sempre da rede), então saldo e bolões
  não ficam no aparelho. Ele guarda a página (network-first, com cache só como
  reserva offline): isso é aceitável porque o HTML não contém dado pessoal, mas
  `/meus-boloes/*` **não pode entrar na lista `ASSETS` de pré-cache**, para o
  token de uma pessoa não ser gravado no cache de instalação.

## 8. Lado do organizador (painel)

Na ficha do participante, em `public/index.html`:

- **Copiar link pessoal** — copia `https://<domínio>/meus-boloes/<token>`.
- **Enviar pelo WhatsApp** — abre `wa.me` com o texto da seção 9 já preenchido.
- **Gerar novo link** — pede confirmação ("o link atual deixará de funcionar"),
  chama `POST /api/usuarios/:telefone/token` e mostra o novo.

O texto de envio vira o template `link_pessoal`, editável como o de oferta:
`CHAVES_TEMPLATE` em `src/lib/templates.js` passa a ser
`['oferta_bolao', 'link_pessoal']`, com o padrão abaixo. Placeholders:
`{{nome}}` e `{{link}}`.

## 9. Texto de envio (padrão do template `link_pessoal`)

```text
Olá, {{nome}}! 👋

Criei um link só seu para você acompanhar tudo sem precisar me perguntar:

🔗 {{link}}

Ali você vê:
• os bolões em que você está participando
• a data do sorteio e se o seu pagamento foi confirmado
• os jogos e o resultado
• o seu saldo (fica escondido até você tocar em "Mostrar")

⚠️ Este link é *exclusivo seu*: ninguém mais tem um igual. Por isso, não encaminhe nem compartilhe com outras pessoas, porque quem abrir o link enxerga as suas informações.

Dica: abra o link e use a opção "Adicionar à tela inicial" do navegador. Assim ele vira um ícone no seu celular e abre com um toque.

Se perder o link ou achar que alguém teve acesso a ele, é só me avisar que eu gero outro e o antigo deixa de funcionar.
```

## 10. Segurança

O link é uma credencial: quem o tem vê o saldo e as participações da pessoa.

- Token de 192 bits, gerado por `randomblob` / `crypto.getRandomValues`, nunca por
  `Math.random`.
- Resposta `404` idêntica para qualquer token inexistente; nunca `403`, nunca
  mensagem que diferencie casos.
- Limite de tentativas por IP na rota pública (regra de Rate Limiting do
  Cloudflare, no painel, para `/api/public/meus-boloes/*`).
- `Cache-Control: no-store`, `noindex` e `no-referrer` (seções 6.1 e 7).
- O token **não aparece** em logs de aplicação (`console.error` não imprime a
  URL) nem em nenhuma resposta pública, a não ser quando o próprio organizador
  o consulta.
- O organizador pode invalidar o link a qualquer momento (seção 8).
- **A regra de ouro de `public.js` ("nunca devolver dados de participação") deixa
  de valer para esta rota**, e só para ela. O comentário no topo de `public.js`
  precisa ser atualizado para dizer isso, e o teste-sentinela da seção 11 passa a
  ser a proteção das demais rotas públicas.

## 11. Testes

Seguem o padrão de `worker/test` (`vitest` com `cloudflare:test`).

- **Pré-cache:** `sw.js` não lista nenhum caminho de `/meus-boloes/` em `ASSETS`.
- **Token:** a migração preenche todos os usuários; dois usuários nunca têm o
  mesmo token; o token tem 48 caracteres hexadecimais.
- **Cadastro:** `POST /api/usuarios` grava um token; trocar o telefone não troca
  o token.
- **Rota:** token inexistente dá 404 com a mesma mensagem; o 200 traz saldo,
  5 movimentações no máximo, e `Cache-Control: no-store`.
- **Janela de bolões:** aparece o bolão futuro; aparece o sorteado há 3 dias;
  **não** aparece o sorteado há 4 dias; não aparece participação `cancelado`;
  não aparece bolão de outro usuário. Fixar "hoje" para o teste não depender do
  relógio.
- **Fuso:** às 22h de Brasília (já "amanhã" em UTC), o bolão do dia ainda conta
  como "hoje".
- **Vazamento (sentinela):** a resposta da rota nunca contém telefone, e-mail,
  nome completo, `chave_pix`, nem `token_acesso`. As demais rotas `/api/public/*`
  continuam sem nenhum dado de participação.
- **Renovação:** `POST /api/usuarios/:telefone/token` troca o token e o antigo
  passa a dar 404.
- **Template:** `link_pessoal` é uma chave válida e o padrão tem `{{nome}}` e
  `{{link}}`.

## 12. Implantação

1. Backup do banco de produção (`npm run db:backup:prod`).
2. Aplicar a migração `0016` em staging, conferir que todos os usuários têm
   token, e só então em produção.
3. `wrangler.toml`: incluir `/meus-boloes/*` em `run_worker_first` nos **três**
   ambientes (padrão, `env.staging` e `env.production`), junto de `/api/*`.
   Sem isso a requisição cai no fallback de SPA e serve a tela do organizador.
4. `src/index.js`: servir `meus-boloes.html` em `/meus-boloes/*`, como já é feito
   para `/jogos_e_resultado/*`.
5. **Cloudflare Access:** criar a política de **bypass** para o caminho
   `/meus-boloes/*` (a de `/api/public/*` já existe e cobre a rota da API).
   Conferir depois que `/api/usuarios` e `/api/boloes/*` **continuam protegidas**:
   o roteiro de `docs/plano-deploy-jogos-resultado.md` serve de guia, inclusive
   para desfazer o bypass se algo for exposto sem querer.
6. Regra de Rate Limiting para `/api/public/meus-boloes/*`.
7. Só depois, o organizador envia os links, um a um.

## 13. Riscos conhecidos

| Risco | Efeito | Mitigação |
| --- | --- | --- |
| Participante encaminha o link | Outra pessoa vê o saldo dele | Aviso no texto de envio; saldo escondido por padrão; "Gerar novo link" |
| Celular perdido ou compartilhado | Mesmo efeito | Mesma mitigação; PIN fica como evolução futura |
| Bypass do Access mal configurado | Rotas do organizador expostas | Conferência explícita no passo 5 da implantação |
| Token aparece em histórico, print ou compartilhamento de tela | Vazamento acidental | `no-referrer`, `noindex`; renovação rápida pelo organizador |
| Bolão sem `codigo` | Cartão sem ação | Cartão aparece mesmo assim, sem o botão |

## 14. Evoluções possíveis (não fazem parte desta entrega)

- PIN de 4 dígitos só para revelar o saldo.
- Pedido de saque pela tela, com aprovação do organizador.
- Lembrete na véspera do sorteio.
- Seção recolhida "Já sorteados" com os últimos bolões.
- Login por código no WhatsApp (OTP), se o número de participantes crescer a
  ponto de valer o custo do envio.
