/**
 * Restauración de un backup NDJSON (Fase 10) en una base de datos de prueba.
 * Crea la BD destino, aplica migraciones, desactiva FK (session_replication_role),
 * trunca e inserta en el mismo orden del dump, y verifica conteos vs manifiesto.
 *
 *   bun scripts/restore-db.mjs backups/backup-XXXX.ndjson [--keep]
 */
import { Client } from "pg";
import { readFileSync } from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const srcFile = process.argv[2];
if (!srcFile) throw new Error("Uso: bun scripts/restore-db.mjs <backup.ndjson> [--keep]");
const keep = process.argv.includes("--keep");
const srcUrl = new URL(process.env.DATABASE_URL);
const dbName = srcUrl.pathname.replace(/^\//, "");
const restoreDb = process.env.RESTORE_DB ?? `${dbName}_restore`;
srcUrl.pathname = "/postgres";
const adminUrl = srcUrl.toString();

// 1) crear BD de prueba (idempotente)
const admin = new Client({ connectionString: adminUrl });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS "${restoreDb}"`);
await admin.query(`CREATE DATABASE "${restoreDb}"`);
await admin.end();

// 2) migraciones sobre la BD de prueba (estructura idéntica al original)
const restoreUrl = process.env.DATABASE_URL.replace(`/${dbName}?`, `/${restoreDb}?`);
execSync(`bunx prisma migrate deploy`, { env: { ...process.env, DATABASE_URL: restoreUrl }, stdio: "inherit" });

// 3) restaurar filas
const manifest = JSON.parse(readFileSync(srcFile.replace(/\.ndjson$/, ".manifest.json"), "utf8"));
const client = new Client({ connectionString: restoreUrl });
await client.connect();
await client.query(`SET session_replication_role = replica`);
const lines = readFileSync(srcFile, "utf8").split("\n").filter(Boolean);
const byTable = {};
for (const line of lines) {
  const { t, d } = JSON.parse(line);
  (byTable[t] ??= []).push(d);
}
let inserted = 0;
const jsonColsCache = {};
async function jsonCols(t) {
  if (!(t in jsonColsCache)) {
    const r = await client.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND data_type IN ('json','jsonb')`,
      [t],
    );
    jsonColsCache[t] = new Set(r.rows.map((x) => x.column_name));
  }
  return jsonColsCache[t];
}
for (const [t, rows] of Object.entries(byTable)) {
  await client.query(`TRUNCATE "${t}" CASCADE`);
  if (rows.length === 0) continue;
  const cols = Object.keys(rows[0]);
  const jcols = await jsonCols(t);
  const colSql = cols.map((c) => `"${c}"`).join(", ");
  for (const row of rows) {
    const params = cols.map((_, i) => `$${i + 1}`);
    const vals = cols.map((c) => {
      const v = row[c];
      if (v === null) return null;
      if (jcols.has(c)) return JSON.stringify(v); // jsonb: primitivos y objetos siempre re-serializados
      return v;
    });
    await client.query(`INSERT INTO "${t}" (${colSql}) VALUES (${params.join(", ")})`, vals);
    inserted++;
  }
}
await client.query(`RESET session_replication_role`);

// 4) verificación de conteos vs manifiesto
let mismatches = 0;
for (const [t, expected] of Object.entries(manifest.tables)) {
  const r = await client.query(`SELECT COUNT(*)::int AS n FROM "${t}"`);
  const got = r.rows[0].n;
  if (got !== expected) {
    console.error(`✗ ${t}: ${got} != ${expected}`);
    mismatches++;
  }
}
await client.end();
if (mismatches > 0) {
  console.error(`✗ restauración con ${mismatches} discrepancia(s)`);
  process.exit(1);
}
console.log(`✓ restaurado en ${restoreDb}: ${inserted} filas, conteos exactos vs manifiesto`);
if (!keep) {
  const drop = new Client({ connectionString: adminUrl });
  await drop.connect();
  await drop.query(`DROP DATABASE "${restoreDb}"`);
  await drop.end();
  console.log(`✓ BD de prueba ${restoreDb} eliminada`);
}
