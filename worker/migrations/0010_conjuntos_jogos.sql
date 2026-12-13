-- Biblioteca de conjuntos de jogos reutilizáveis (ver
-- docs/superpowers/specs/2026-12-11-conjuntos-de-jogos-design.md).
--
-- Migração puramente aditiva: só CREATE TABLE/INDEX, nenhuma tabela
-- existente é tocada. Por isso um `wrangler rollback` do Worker é seguro —
-- as tabelas novas ficam ociosas até o Worker voltar.
--
-- Convenções seguidas (mesmas de 0001_init.sql e 0004): IDs TEXT via
-- crypto.randomUUID() gerado no Worker; timestamps TEXT ISO 8601 escritos
-- explicitamente pelo Worker; sem tipo JSON nativo no D1/SQLite — arrays de
-- dezenas guardados como TEXT contendo JSON.
--
-- conjunto_jogos_itens é cópia deliberada da forma de `jogos`
-- (id, ordem, dezenas, criado_em): deixa a validação reaproveitar
-- validarJogo(loteria, dezenas) sem adaptação e torna a aplicação ao bolão
-- um mapeamento linha a linha.

CREATE TABLE conjuntos_jogos (
  id            TEXT PRIMARY KEY,
  nome          TEXT NOT NULL,
  loteria       TEXT NOT NULL,
  estrategia_tipo         TEXT NOT NULL DEFAULT 'SIMPLES'
                            CHECK (estrategia_tipo IN ('SIMPLES','DESDOBRAMENTO','FECHAMENTO','SURPRESINHA')),
  estrategia_dezenas_base TEXT,            -- JSON: ex. "[1,4,7,12]"
  estrategia_descricao    TEXT,
  observacao    TEXT,
  arquivado_em  TEXT,                      -- preenchido = fora do seletor, nada apagado
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT
);
CREATE UNIQUE INDEX idx_conjuntos_nome ON conjuntos_jogos(loteria, nome);

CREATE TABLE conjunto_jogos_itens (
  id          TEXT PRIMARY KEY,
  conjunto_id TEXT NOT NULL REFERENCES conjuntos_jogos(id) ON DELETE CASCADE,
  ordem       INTEGER NOT NULL,
  dezenas     TEXT NOT NULL,               -- JSON: ex. "[3,7,15,22,41]"
  criado_em   TEXT NOT NULL
);
CREATE INDEX idx_conjunto_itens_conjunto ON conjunto_jogos_itens(conjunto_id);
CREATE UNIQUE INDEX idx_conjunto_itens_ordem ON conjunto_jogos_itens(conjunto_id, ordem);
