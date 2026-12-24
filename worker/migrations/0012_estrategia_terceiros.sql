-- Acrescenta TERCEIROS ("Bolão de terceiros") como tipo de estratégia válido:
-- o organizador entra num bolão de outra pessoa, não há estratégia a declarar
-- nem dezenas-base a informar (ver spec de 2026-12-23, seção 3.2).
--
-- O SQLite não altera um CHECK no lugar — recria cada tabela pelo padrão já
-- usado na migração 0005 (tabela _new, copia, dropa, renomeia).
--
-- ATENÇÃO: conjunto_jogos_itens referencia conjuntos_jogos com
-- ON DELETE CASCADE, e o D1 aplica migrações com as foreign keys LIGADAS:
-- o DROP TABLE abaixo apaga os itens de todos os conjuntos. PRAGMA
-- defer_foreign_keys não evita isso (adia a checagem, não a cascata). Por
-- isso os itens são copiados para uma tabela auxiliar, sem foreign key, antes
-- do DROP e devolvidos depois do RENAME. O OR IGNORE cobre o caso de a
-- cascata não ter rodado. O teste "a recriação das tabelas não perde
-- conjuntos nem seus jogos" (test/conjuntos-aposta-schema.test.js) existe
-- exatamente para provar isso a cada execução da suíte.

CREATE TABLE conjuntos_jogos_new (
  id            TEXT PRIMARY KEY,
  nome          TEXT NOT NULL,
  loteria       TEXT NOT NULL,
  estrategia_tipo         TEXT NOT NULL DEFAULT 'SIMPLES'
                            CHECK (estrategia_tipo IN ('SIMPLES','DESDOBRAMENTO','FECHAMENTO','SURPRESINHA','TERCEIROS')),
  estrategia_dezenas_base TEXT,
  estrategia_descricao    TEXT,
  observacao    TEXT,
  arquivado_em  TEXT,
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT,
  comprovante_numero  TEXT,
  comprovante_data    TEXT,
  comprovante_horario TEXT
);
INSERT INTO conjuntos_jogos_new SELECT * FROM conjuntos_jogos;
CREATE TABLE conjunto_jogos_itens_bkp AS SELECT * FROM conjunto_jogos_itens;
DROP TABLE conjuntos_jogos;
ALTER TABLE conjuntos_jogos_new RENAME TO conjuntos_jogos;
CREATE UNIQUE INDEX idx_conjuntos_nome ON conjuntos_jogos(loteria, nome);
INSERT OR IGNORE INTO conjunto_jogos_itens SELECT * FROM conjunto_jogos_itens_bkp;
DROP TABLE conjunto_jogos_itens_bkp;

CREATE TABLE bolao_estrategias_new (
  bolao_id      TEXT PRIMARY KEY REFERENCES boloes(id) ON DELETE CASCADE,
  tipo          TEXT NOT NULL DEFAULT 'SIMPLES'
                   CHECK (tipo IN ('SIMPLES','DESDOBRAMENTO','FECHAMENTO','SURPRESINHA','TERCEIROS')),
  dezenas_base  TEXT,
  descricao     TEXT,
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT,
  comprovante_numero  TEXT,
  comprovante_horario TEXT,
  comprovante_data    TEXT
);
INSERT INTO bolao_estrategias_new SELECT * FROM bolao_estrategias;
DROP TABLE bolao_estrategias;
ALTER TABLE bolao_estrategias_new RENAME TO bolao_estrategias;
