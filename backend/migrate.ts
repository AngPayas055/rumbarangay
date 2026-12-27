import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { pool } from "./database";

async function migrate() {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '3s'");
    await client.query("SELECT pg_advisory_xact_lock(571181)");
    if (process.env.NODE_ENV === "production") {
      const {
        rows: [role],
      } = await client.query(
        "SELECT current_user='rum_migrate' AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AS ok FROM pg_roles WHERE rolname=current_user",
      );
      if (!role?.ok) throw Error("Refusing unapproved migration role");
    }
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_versions (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const files = readdirSync("migrations")
      .filter((f) => /^\d+_.*\.sql$/.test(f))
      .sort();
    const { rows: applied } = await client.query(
      "SELECT name FROM schema_versions ORDER BY name",
    );
    if (applied.some((row, i) => row.name !== files[i]))
      throw Error("Migration history must be append-only");
    for (const file of files) {
      const sql = readFileSync("migrations/" + file, "utf8").replaceAll(
        "\r\n",
        "\n",
      );
      const checksum = createHash("sha256").update(sql).digest("hex");
      const prior = await client.query(
        "SELECT checksum FROM schema_versions WHERE name=$1",
        [file],
      );
      if (prior.rowCount) {
        if (prior.rows[0].checksum !== checksum)
          throw Error("Changed migration " + file);
        continue;
      }
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_versions(name, checksum) VALUES ($1,$2)",
        [file, checksum],
      );
      console.log("Applying", file);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
migrate()
  .catch((e) => {
    console.error("Migration failed", e.code ?? e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
