# Decisões do painel — ajustes de 30/12/2026

Registro das decisões tomadas ao ajustar os botões do link pessoal, a tela de
conjuntos e a tela do bolão (PR #7). Código em `worker/public/index.html`.
O link pessoal em si está na spec
`docs/superpowers/specs/2026-12-29-link-pessoal-meus-boloes-design.md`.

## 1. Link pessoal no painel

- **Editar Cliente** só tem **Gerar novo link**. Gerar novo invalida o anterior.
- **Copiar link** e **Enviar link no WhatsApp** ficam no **extrato** do cliente
  (ao lado de "+ Lançamento" e "Solicitar Saque"), porque é a tela onde o
  organizador já olha o saldo.
- O texto do WhatsApp (template `link_pessoal`) é carregado ao abrir o extrato,
  não no clique: o `window.open` precisa acontecer direto no clique.
- Cliente sem link: o botão avisa para gerar em "Editar Cliente".

## 2. Tela de conjuntos

- **Filtros** por loteria e por estratégia, em **menus suspensos no mesmo padrão
  da tela Bolões** (mesmas classes `filtro-*`, mesmo `toggleFiltroMenu`). A
  primeira versão, com pastilhas soltas, foi recusada pelo visual.
- Os menus mostram as **iniciais do nome automático** (MS, LF... e SIM, DES,
  FEC, SUR, TER) e um contador. Os dois filtros valem juntos e cada contador
  respeita o outro filtro.
- Só aparecem as loterias e estratégias que existem entre os conjuntos ativos.
  Filtro que fica sem nenhum conjunto (ex.: arquivaram o último) volta para
  "Todas" sozinho.
- **Criar/editar conjunto** tem **Copiar jogos**, no mesmo formato do bolão:
  uma linha por jogo, dezenas com 2 algarismos, entre aspas, vírgula no fim
  (`"06,26,35,42,52,59",`), em ordem crescente.

## 3. Tela do bolão

- Botão do card do bolão: antes era "Link" e abria o WhatsApp com uma frase
  curta. Agora é **📋 Mensagem** e **copia** o texto de divulgação para o grupo
  (o mesmo texto que o modal Jogos tinha como "Copiar mensagem para o grupo").
- No modal **🎱 Jogos**, o botão que copiava a mensagem virou **🔗 Copiar link
  público**, só com o endereço `/jogos_e_resultado/<código>`.
- Interpretação adotada: o "no lugar dele" do pedido refere-se ao botão dentro
  do modal Jogos. Se a intenção era outra, é só ajustar.

## 4. Cópia para a área de transferência (todos os botões)

`navigator.clipboard` falha em alguns contextos (webview, foco). Todos os
botões de copiar usam `copiarParaAreaDeTransferencia`: tenta o clipboard, cai
em textarea + `execCommand('copy')` e, se ainda falhar, mostra o texto numa
caixa (`window.prompt`) para copiar à mão. Botão novo de copiar deve usar essa
função, não `navigator.clipboard` direto.

## 5. Observações de operação

- O painel registra um service worker: depois de um deploy o navegador pode
  mostrar a versão antiga. Recarregar com Ctrl+F5 ou fechar e abrir o app.
- Conjuntos de estratégia **TERCEIROS** são arquivados sozinhos na primeira
  gravação do resultado do bolão (ver `funcionalidade-conjuntos-jogos.md`).
