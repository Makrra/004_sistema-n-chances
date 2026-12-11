import { applyD1Migrations, env, reset } from 'cloudflare:test';
import { beforeEach } from 'vitest';

// Cada teste começa com um banco limpo: reset() apaga os dados de todos os
// bindings e as migrações recriam o schema — as mesmas que vão para
// staging/produção. Tudo em memória; nada toca os bancos reais.
beforeEach(async () => {
  await reset();
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});
