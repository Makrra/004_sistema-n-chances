-- Link pessoal "Meus bolões" (docs/superpowers/specs/2026-12-29-link-pessoal-meus-boloes-design.md).
--
-- Cada usuário ganha um token secreto e aleatório, que vai na URL do link
-- pessoal. Quem tem o token vê os bolões ativos e o saldo daquela pessoa — é uma
-- CREDENCIAL, tratada como tal: 192 bits, nunca devolvida por rota pública.
--
-- O token é separado do telefone (a chave primária, que pode mudar com
-- ON UPDATE CASCADE): trocar o telefone não troca o link.
--
-- ADD COLUMN do SQLite não aceita UNIQUE nem NOT NULL sem default, então a
-- coluna nasce anulável e a unicidade vem por índice, depois do preenchimento.
-- Quem se cadastra depois recebe o token no INSERT (routes/usuarios.js).
ALTER TABLE usuarios ADD COLUMN token_acesso TEXT;

UPDATE usuarios
SET token_acesso = lower(hex(randomblob(24)))
WHERE token_acesso IS NULL;

CREATE UNIQUE INDEX idx_usuarios_token_acesso ON usuarios(token_acesso);
