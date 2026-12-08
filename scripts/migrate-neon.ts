import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createNeonDatabase } from "../src/neon-database";
import { applyNeonMigrations } from "../src/neon-migrations";

export function isPostgresDatabaseUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return ["postgres:", "postgresql:"].includes(url.protocol) && Boolean(url.hostname && url.pathname.length > 1);
  } catch {
    return false;
  }
}

export async function migrateNeon(databaseUrl: string | undefined, migrationDirectory = join(process.cwd(), "migrations", "neon")) {
  if (!isPostgresDatabaseUrl(databaseUrl)) throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
  const database = createNeonDatabase(databaseUrl);
  const names = (await readdir(migrationDirectory)).filter((name) => name.endsWith(".sql")).sort();
  const files = await Promise.all(names.map(async (name) => ({ name, sql: await readFile(join(migrationDirectory, name), "utf8") })));
  return applyNeonMigrations(files, async (statement) => { await database.execute(statement); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  migrateNeon(process.env.DATABASE_URL)
    .then((files) => process.stdout.write(`Applied idempotent Neon migrations: ${files.join(", ")}\n`))
    .catch(() => {
      process.stderr.write("Neon migration failed. Check DATABASE_URL and database connectivity; connection details were not logged.\n");
      process.exitCode = 1;
    });
}
