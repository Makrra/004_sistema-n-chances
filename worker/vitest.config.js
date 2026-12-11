import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { fileURLToPath } from 'node:url';

// Os testes rodam dentro do runtime real do Workers (workerd), com um D1
// local em memória — nada toca staging nem produção. As migrações de
// worker/migrations/ são aplicadas antes de cada arquivo de teste
// (ver test/apply-migrations.js), então o schema de teste é exatamente o
// mesmo que vai para o banco real.
//
// Nota: o pacote @cloudflare/vitest-pool-workers foi descontinuado e
// renomeado para @cloudflare/vitest-plugin, que expõe cloudflareTest() como
// plugin do Vite em vez do antigo defineWorkersConfig.
const migrationsDir = fileURLToPath(new URL('./migrations', import.meta.url));

export default defineConfig(async () => {
  const migrations = await readD1Migrations(migrationsDir);

  return {
    plugins: [
      cloudflareTest({
        singleWorker: true,
        miniflare: {
          compatibilityDate: '2026-07-26',
          d1Databases: { DB: 'n-chances-db-test' },
          // As migrações viram um binding para o setup conseguir aplicá-las
          // de dentro do worker de teste.
          bindings: { TEST_MIGRATIONS: migrations },
        },
      }),
    ],
    test: {
      setupFiles: ['./test/apply-migrations.js'],
    },
  };
});
