/**
 * Backup lógico de la BD (Fase 10): vuelca todas las tablas públicas en orden
 * topológico (padres antes que hijos) a NDJSON, con manifiesto de conteos.
 * Sin pg_dump: los binarios portables no lo traen; NDJSON es restaurable en
 * cualquier PostgreSQL y portable entre entornos.
 *
 *   bun scripts/backup-db.mjs [carpeta_salida]
 *
 * Programación sugerida (crontab, backups programados F10):
 *   15 3 * * * cd /ruta/web-compra-contenedores && bun scripts/backup-db.mjs >> backups/backup.log 2>&1
 */
import { Client } from "pg";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL no definido");
const outDir = process.argv[2] ?? path.join(process.cwd(), "backups");
mkdirSync(outDir, { recursive: true });

const client = new Client({ connectionString: url });
await client.connect();

// Tablas públicas ordenadas por dependencias FK (padres primero)
const dep = await client.query(`
  WITH RECURSIVE t AS (
    SELECT c.oid, c.relname, 0 AS depth
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND NOT EXISTS (
        SELECT 1 FROM pg_constraint k
        WHERE k.contype = 'f' AND k.conrelid = c.oid
          AND k.confrelid <> c.oid
          AND (SELECT relname FROM pg_class WHERE oid = k.confrelid) <> c.relname
      )
    UNION ALL
    SELECT child.oid, child.relname, t.depth + 1
    FROM t
    JOIN pg_constraint k ON k.confrelid = t.oid AND k.contype = 'f'
    JOIN pg_class child ON child.oid = k.conrelid
    JOIN pg_namespace n2 ON n2.oid = child.relnamespace AND n2.nspname = 'public'
    WHERE child.relkind = 'r' AND child.relname <> t.relname AND t.depth < 12
  )
  SELECT relname, MAX(depth) AS depth FROM t GROUP BY relname ORDER BY depth, relname
`);
const tables = dep.rows.map((r) => r.relname);
if (tables.length === 0) throw new Error("No se detectaron tablas");

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const manifest = { stamp, tables: {}, source: url.replace(/:[^:@/]+@/, ":***@") };
let totalRows = 0;
const lines = [];
for (const t of tables) {
  const res = await client.query(`SELECT row_to_json(x) AS j FROM (SELECT * FROM "${t}") x`);
  manifest.tables[t] = res.rows.length;
  totalRows += res.rows.length;
  for (const r of res.rows) lines.push(JSON.stringify({ t, d: r.j }));
}
const file = path.join(outDir, `backup-${stamp}.ndjson`);
writeFileSync(file, lines.join("\n") + "\n");
writeFileSync(path.join(outDir, `backup-${stamp}.manifest.json`), JSON.stringify(manifest, null, 2) + "\n");
console.log(`✓ backup ${file} — ${tables.length} tablas, ${totalRows} filas`);
await client.end();
