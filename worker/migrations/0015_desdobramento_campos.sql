-- Desdobramento descrito por números, não por texto livre: "garante uma
-- quadra acertando 5 números de um universo de 22, em 101 jogos" é o que o
-- organizador precisa registrar, e `estrategia_descricao` não deixa a tela
-- nem o nome automático lerem esses valores de volta.
--
-- Migração ADITIVA: só ALTER TABLE ... ADD COLUMN. Nada é apagado nem
-- renomeado — `estrategia_dezenas_base` e `estrategia_descricao` continuam
-- valendo para os outros tipos. Um `wrangler rollback` do Worker é seguro:
-- as colunas novas ficam ociosas.
--
-- ATENÇÃO: o D1 aplica migrações com as foreign keys LIGADAS, e
-- conjunto_jogos_itens referencia conjuntos_jogos com ON DELETE CASCADE.
-- ADD COLUMN não recria a tabela, então não há a cascata que a 0012 teve de
-- contornar. NÃO troque isto por uma recriação de tabela.
--
-- Todas as colunas são opcionais (NULL): só fazem sentido quando
-- estrategia_tipo = 'DESDOBRAMENTO', e nenhum conjunto já gravado as tem.
-- Não há CHECK aqui — a coerência (universo dentro da faixa da loteria,
-- dezenas por jogo dentro do mínimo/máximo, acertos ≤ universo, garantia ≤
-- acertos) depende da loteria e é validada no Worker (routes/conjuntos.js),
-- onde a mensagem de erro consegue explicar o que está errado.

-- Quantos números a estratégia usa ao todo (ex.: 22).
ALTER TABLE conjuntos_jogos ADD COLUMN estrategia_universo INTEGER;
-- Quantas dezenas tem cada jogo do desdobramento (ex.: 6 na Mega-Sena).
ALTER TABLE conjuntos_jogos ADD COLUMN estrategia_dezenas_por_jogo INTEGER;
-- Quantos jogos o desdobramento gera (ex.: 101).
ALTER TABLE conjuntos_jogos ADD COLUMN estrategia_jogos_totais INTEGER;
-- A promessa, em dois números: quantos acertos ela garante (ex.: 4, uma
-- quadra)...
ALTER TABLE conjuntos_jogos ADD COLUMN estrategia_garante_acertos INTEGER;
-- ...e com quantos números do universo é preciso acertar para isso (ex.: 5).
ALTER TABLE conjuntos_jogos ADD COLUMN estrategia_acertos_necessarios INTEGER;
