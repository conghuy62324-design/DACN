// Read-only inspection. Loads the same backend .env as the API; prints no credentials.
require('dotenv').config();
const { Client } = require('pg');

(async () => {
  const client = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME, user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, connectionTimeoutMillis: 3000,
  });
  await client.connect();
  try {
    const { rows: [row] } = await client.query(`
      SELECT current_database() AS database, current_setting('server_version') AS postgres,
        (SELECT extversion FROM pg_extension WHERE extname='postgis') AS postgis,
        (SELECT extversion FROM pg_extension WHERE extname='vector') AS pgvector,
        EXISTS(SELECT 1 FROM pg_available_extensions WHERE name='vector') AS pgvector_available,
        (SELECT count(*)::integer FROM public.schema_migrations) AS migration_count`);
    let aiRole = null;
    if (process.env.AI_CATALOG_DATABASE_URL) {
      const reader = new Client({ connectionString: process.env.AI_CATALOG_DATABASE_URL, connectionTimeoutMillis: 3000 });
      await reader.connect();
      try {
        const { rows:[rights] } = await reader.query(`SELECT session_user AS role,
          has_table_privilege(session_user,'public.places','UPDATE') AS can_write_places,
          has_table_privilege(session_user,'public.users','SELECT') AS can_read_users,
          has_table_privilege(session_user,'public.auth_otp_challenges','SELECT') AS can_read_otp`);
        aiRole = rights;
      } finally { await reader.end(); }
    }
    console.log(JSON.stringify({ ...row, aiRole }));
  } finally { await client.end(); }
})().catch(error => { console.error(error.code || error.message); process.exitCode = 1; });
