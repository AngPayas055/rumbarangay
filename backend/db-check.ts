import { pool } from "./database";

// Exercise the runtime credentials without leaving test users in production.
async function check() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [role],
    } = await client.query(`
      SELECT current_user='rum_runtime'
        AND current_setting('server_version_num')::integer BETWEEN 170000 AND 179999
        AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
        AND NOT has_schema_privilege('public','CREATE')
        AND NOT has_table_privilege('schema_versions','SELECT')
        AND NOT has_table_privilege('race_results','UPDATE')
        AND NOT has_table_privilege('race_results','DELETE')
        AND has_column_privilege('players','password_hash','UPDATE')
        AND has_table_privilege('sessions','DELETE')
        AND has_table_privilege('account_tokens','UPDATE')
        AS ok FROM pg_roles WHERE rolname=current_user`);
    if (!role?.ok) throw Error("Database role verification failed");
    const {
      rows: [player],
    } = await client.query(`
      INSERT INTO players(username,email,password_hash)
      VALUES ('probe_' || left(md5(random()::text),12), gen_random_uuid()::text || '@example.invalid','disabled')
      RETURNING id`);
    const {
      rows: [race],
    } = await client.query(
      "INSERT INTO races(id,circuit,competitors,started_at) VALUES(gen_random_uuid(),'juanico',2,now()) RETURNING id",
    );
    await client.query(
      "INSERT INTO race_results(race_id, player_id, position,time_ms,status) VALUES($1,$2,1,1000,'finished')",
      [race.id, player.id],
    );
    console.log(
      "PostgreSQL 17 runtime permissions and test transaction passed",
    );
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}
check()
  .catch((e) => {
    console.error("Runtime check failed", e.code ?? "configuration");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
