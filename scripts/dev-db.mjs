/**
 * BD PostgreSQL embebida para desarrollo local SIN Docker.
 *  - bun scripts/dev-db.mjs start   → arranca postgres en :5432 (queda corriendo)
 *  - bun scripts/dev-db.mjs stop    → lo detiene
 * Los datos viven en .devdb/ (gitignore). Requiere: bunx prisma migrate deploy && bun prisma/seed.ts
 */
import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import path from "node:path";

const dataDir = path.resolve(process.cwd(), ".devdb");
const command = process.argv[2] ?? "start";

if (command === "stop") {
  try {
    fs.rmSync(path.join(dataDir, ".s.PGSQL.5432.lock"), { force: true });
    const { execSync } = await import("node:child_process");
    const out = execSync('pgrep -f "postgres.*devdb" || true').toString().trim();
    if (out) execSync(`pkill -f "postgres.*devdb"`);
    console.log("PostgreSQL embebido detenido.");
  } catch (e) {
    console.log("No había un postgres embebido corriendo.");
  }
  process.exit(0);
}

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "andinex",
  password: "andinex",
  port: 5432,
  persistent: true,
});

await pg.initialise();
try {
  await pg.start();
  await pg.createDatabase("andinex");
} catch (e) {
  if (!String(e).includes("already exists")) {
    console.error(e);
  }
}
console.log("✓ PostgreSQL embebido en :5432 (db=andinex user=andinex pass=andinex, datos en .devdb/)");
console.log("  Siguiente: bunx prisma migrate deploy && bun prisma/seed.ts && bun run dev");
