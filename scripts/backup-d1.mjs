#!/usr/bin/env node
// Faz o dump completo de um banco D1 remoto para um arquivo .sql local,
// com data e hora no nome. Rode SEMPRE antes de aplicar migração em
// produção: `wrangler rollback` desfaz o Worker, mas não desfaz o banco.
//
// Uso (de dentro de worker/):
//   npm run db:backup:prod        -> n-chances-db-prod
//   npm run db:backup:staging     -> n-chances-db-staging
//
// Ou direto:
//   node ../scripts/backup-d1.mjs n-chances-db-prod
//
// ATENÇÃO: o arquivo gerado contém dados reais de clientes (telefones,
// valores, participações). Ele cai em worker/backups/, que está no
// .gitignore — este repositório é público. Nunca commite o dump.

import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const BANCOS_CONHECIDOS = ['n-chances-db-prod', 'n-chances-db-staging', 'n-chances-db'];

const banco = process.argv[2];
if (!banco) {
  console.error('Erro: informe o banco. Ex: node scripts/backup-d1.mjs n-chances-db-prod');
  console.error(`Bancos conhecidos: ${BANCOS_CONHECIDOS.join(', ')}`);
  process.exit(1);
}
if (!BANCOS_CONHECIDOS.includes(banco)) {
  console.error(`Erro: "${banco}" não é um banco conhecido deste projeto.`);
  console.error(`Esperado um de: ${BANCOS_CONHECIDOS.join(', ')}`);
  process.exit(1);
}

const raizRepo = join(dirname(fileURLToPath(import.meta.url)), '..');
const destinoDir = join(raizRepo, 'worker', 'backups');
mkdirSync(destinoDir, { recursive: true });

// 2026-12-11T15-42-08 — sem ':' porque o Windows não aceita no nome do arquivo.
const carimbo = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
const destino = join(destinoDir, `${banco}-${carimbo}.sql`);

console.log(`Exportando ${banco} para ${destino} ...`);

const r = spawnSync(
  'npx',
  ['wrangler', 'd1', 'export', banco, '--remote', '--output', destino],
  { cwd: join(raizRepo, 'worker'), stdio: 'inherit', shell: process.platform === 'win32' },
);

if (r.status !== 0) {
  console.error('\nFalhou. O backup NÃO foi criado — não siga com a migração.');
  process.exit(r.status ?? 1);
}

console.log(`\nBackup pronto: ${destino}`);
console.log('Lembrete: o arquivo tem dados reais de clientes. Não versione nem compartilhe.');
