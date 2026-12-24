-- O conjunto de jogos passa a representar uma aposta real feita na lotérica:
-- jogos, estratégia e comprovante juntos (ver
-- docs/superpowers/specs/2026-12-23-conjuntos-como-aposta-design.md, seção 3.1).
--
-- Mesmos nomes, tipos e formatos das colunas de bolao_estrategias (migrações
-- 0006 e 0007), para o serializador e a tela reaproveitarem o que já existe.
-- Os três são opcionais: um conjunto sem comprovante continua válido.
--
-- Migração aditiva: só ADD COLUMN. Precisa vir ANTES da 0012, que recria a
-- tabela com um INSERT ... SELECT — na ordem inversa, as colunas novas se
-- perderiam.
ALTER TABLE conjuntos_jogos ADD COLUMN comprovante_numero  TEXT;
ALTER TABLE conjuntos_jogos ADD COLUMN comprovante_data    TEXT;  -- 'YYYY-MM-DD'
ALTER TABLE conjuntos_jogos ADD COLUMN comprovante_horario TEXT;  -- 'HH:MM'
