-- O conjunto volta a ser modelo reutilizavel: o mesmo conjunto e apostado em
-- concursos diferentes, cada aposta com seu comprovante. Guardar o comprovante
-- no conjunto obrigava a duplica-lo a cada aposta.
--
-- DROP COLUMN basta aqui: nenhuma das tres participa de indice ou CHECK, entao
-- nao ha recriacao de tabela e nenhum risco da cascata que a 0012 enfrentou.
ALTER TABLE conjuntos_jogos DROP COLUMN comprovante_numero;
ALTER TABLE conjuntos_jogos DROP COLUMN comprovante_data;
ALTER TABLE conjuntos_jogos DROP COLUMN comprovante_horario;

-- SET NULL, nao CASCADE: apagar um conjunto nao pode apagar a prova de uma
-- aposta que foi mesmo feita na loterica.
--
-- Esta coluna reverte de proposito a primeira metade da decisao comentada na
-- 0013 (bolao_apostas sem conjunto_id): o vinculo passa a existir, para o
-- admin poder corrigir um comprovante digitado errado. A segunda metade
-- continua valendo: nome e id de conjunto seguem proibidos na pagina publica,
-- agora garantidos pelo serializador e por um teste-sentinela, nao pela
-- ausencia da coluna.
ALTER TABLE bolao_apostas ADD COLUMN conjunto_id TEXT REFERENCES conjuntos_jogos(id) ON DELETE SET NULL;

-- Este indice nao serve a nenhuma consulta do Worker: nao ha WHERE conjunto_id
-- em worker/src. Ele existe pelo ON DELETE SET NULL acima: ao apagar um
-- conjunto, o SQLite precisa achar as linhas filhas de bolao_apostas para
-- zerar, e sem indice isso e varredura da tabela inteira. Nao remova por
-- parecer indice morto.
CREATE INDEX idx_bolao_apostas_conjunto ON bolao_apostas(conjunto_id);
