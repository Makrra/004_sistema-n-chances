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
import { mkdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Cada banco só existe dentro do seu ambiente no wrangler.toml, então o
// export precisa do --env correspondente. Sem ele o wrangler não resolve o
// banco e devolve o help do comando — foi assim que este script falhou em
// silêncio até 2026-12-24.
const BANCOS_CONHECIDOS = {
  'n-chances-db-prod': 'production',
  'n-chances-db-staging': 'staging',
  'n-chances-db': null, // env default (dev local)
};

const banco = process.argv[2];
if (!banco) {
  console.error('Erro: informe o banco. Ex: node scripts/backup-d1.mjs n-chances-db-prod');
  console.error(`Bancos conhecidos: ${Object.keys(BANCOS_CONHECIDOS).join(', ')}`);
  process.exit(1);
}
if (!(banco in BANCOS_CONHECIDOS)) {
  console.error(`Erro: "${banco}" não é um banco conhecido deste projeto.`);
  console.error(`Esperado um de: ${Object.keys(BANCOS_CONHECIDOS).join(', ')}`);
  process.exit(1);
}
const env = BANCOS_CONHECIDOS[banco];

const raizRepo = join(dirname(fileURLToPath(import.meta.url)), '..');
const destinoDir = join(raizRepo, 'worker', 'backups');
mkdirSync(destinoDir, { recursive: true });

// 2026-12-11T15-42-08 — sem ':' porque o Windows não aceita no nome do arquivo.
const carimbo = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
const destino = join(destinoDir, `${banco}-${carimbo}.sql`);
// Caminho relativo a worker/: no Windows, o wrangler engasga com o caminho
// absoluto que o Git Bash passa adiante.
const destinoRelativo = `backups/${banco}-${carimbo}.sql`;

console.log(`Exportando ${banco} para ${destino} ...`);

const r = spawnSync(
  'npx',
  [
    'wrangler', 'd1', 'export', banco, '--remote',
    ...(env ? ['--env', env] : []),
    '--output', destinoRelativo,
  ],
  { cwd: join(raizRepo, 'worker'), stdio: 'inherit', shell: process.platform === 'win32' },
);

if (r.status !== 0) {
  console.error('\nFalhou. O backup NÃO foi criado — não siga com a migração.');
  process.exit(r.status ?? 1);
}

// Exit code 0 não é prova de backup. O caso do comentário lá em cima (wrangler
// devolvendo o help em vez de erro) saía com 0 e sem gerar arquivo nenhum, e o
// script dizia "Backup pronto". O --env fechou aquela causa; esta conferência
// fecha a classe: só há backup se existe arquivo com conteúdo.
let tamanho = -1;
try {
  tamanho = statSync(destino).size;
} catch {
  console.error(`\nFalhou: o wrangler terminou sem erro, mas o arquivo ${destino} não existe.`);
  console.error('O backup NÃO foi criado — não siga com a migração.');
  process.exit(1);
}
if (tamanho === 0) {
  console.error(`\nFalhou: o arquivo ${destino} foi criado vazio (0 byte).`);
  console.error('O backup NÃO vale como backup — não siga com a migração.');
  process.exit(1);
}

console.log(`\nBackup pronto: ${destino} (${tamanho} bytes)`);
console.log('Lembrete: o arquivo tem dados reais de clientes. Não versione nem compartilhe.');
