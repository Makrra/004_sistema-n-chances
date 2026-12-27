-- Um bolão pode reunir apostas feitas em momentos diferentes, cada uma com seu
-- comprovante (ver spec de 2026-12-23, seção 3.3). bolao_estrategias é uma
-- linha por bolão e guarda um comprovante só; esta tabela guarda vários.
--
-- Forma deliberadamente paralela à de `jogos` (id, bolao_id, ordem, criado_em):
-- aplicar conjuntos vira um mapeamento linha a linha.
--
-- SEM conjunto_id e SEM nome do conjunto, de propósito: é cópia, como os jogos
-- (o bolão é registro histórico), e o nome do conjunto é texto livre do
-- organizador que NUNCA pode chegar à página pública — não guardá-lo aqui é o
-- que torna o vazamento impossível, em vez de apenas improvável.
CREATE TABLE bolao_apostas (
  id                   TEXT PRIMARY KEY,
  bolao_id             TEXT NOT NULL REFERENCES boloes(id) ON DELETE CASCADE,
  ordem                INTEGER NOT NULL,
  comprovante_numero   TEXT,
  comprovante_data     TEXT,
  comprovante_horario  TEXT,
  criado_em            TEXT NOT NULL
);
CREATE INDEX idx_bolao_apostas_bolao ON bolao_apostas(bolao_id);
CREATE UNIQUE INDEX idx_bolao_apostas_ordem ON bolao_apostas(bolao_id, ordem);
