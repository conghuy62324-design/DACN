import { sequelize } from '../src/config/database.js';
import { readFile } from 'node:fs/promises';
import { QueryTypes } from 'sequelize';
try {
  const [r] = await sequelize.query<any>("SELECT current_database() as db, inet_server_addr()::text AS host, has_schema_privilege('hugo_ai','CREATE') as can_create, pg_has_role((SELECT relowner FROM pg_class WHERE oid='hugo_ai.hotel_promotions'::regclass),'USAGE') as can_change", {type: QueryTypes.SELECT});
  if (r.db !== 'travelgo_dev' || !['127.0.0.1/32','::1/128','127.0.0.1','::1'].includes(r.host)) throw Error('Only local travelgo_dev is supported');
  console.log('Local travelgo_dev, create view:', r.can_create, 'change view:', r.can_change);
  const cols = await sequelize.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='places' AND column_name IN ('id','business_id','city','category','status')", {type: QueryTypes.SELECT});
  console.log(cols);
  if (process.argv.includes('--apply')) {
    if (!r.can_create || !r.can_change) throw Error('Migration needs view owner privileges');
    const sql = await readFile(new URL('../../database/hugo_ai_local/20261218_36_hugo_restaurant_promotions.sql', import.meta.url),'utf8');
    await sequelize.query(sql);
    console.log('T023 migration 36 OK');
  }
} catch (error: any) {
  console.error(error.original?.code || error.name, error.original?.message || (error.name === 'Error' ? error.message : 'Check database access'));
  process.exitCode = 1;
} finally { await sequelize.close(); }
