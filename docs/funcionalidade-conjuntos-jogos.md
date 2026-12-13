# Funcionalidade: Conjuntos de Jogos

Guia para o organizador do Sistema N Chances. Explica o que são os conjuntos de
jogos, como criá-los e como usá-los ao montar um bolão.

---

## 1. Para que serve

Antes, os jogos só existiam dentro de um bolão. Quem repete uma estratégia
(por exemplo, um fechamento que já funcionou para a Quina) precisava colar tudo
de novo a cada bolão.

Um **conjunto** é uma lista de jogos com um nome, guardada para ser reaproveitada.
Você monta uma vez e escolhe quando for criar um bolão novo.

## 2. O que um conjunto contém

- **Nome**, único dentro de cada loteria.
- **Loteria** à qual pertence. Um conjunto de Quina só aparece para bolões de Quina.
- **Jogos**: uma ou mais combinações de dezenas, validadas pelas regras da loteria.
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

Na tela de Bolões, toque em **🎲 Conjuntos** (no topo) e use o botão de novo conjunto. Informe nome,
loteria, estratégia e cole os jogos, um por linha. O sistema avisa linha por
linha se algum jogo não respeita as regras da loteria. Na mesma tela você pode
editar, duplicar e arquivar conjuntos.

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
- Se os tipos são diferentes, o bolão fica como jogos avulsos.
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
avisa claramente. Basta abrir **🎱 Jogos** no cartão do bolão e colar ou
salvar os jogos por lá.

## 5. Arquivar não é apagar

**Arquivar** tira o conjunto das listas e do seletor do novo bolão, mas ele
continua guardado. Não existe exclusão definitiva de conjunto no sistema.
Bolões que usaram o conjunto não são afetados.

## 6. Limites e o que ficou de fora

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
