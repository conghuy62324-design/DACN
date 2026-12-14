import { createHash } from 'node:crypto';
import { SMOKE_IDENTITY } from '../config/deploymentIdentity.js';
import { LOCAL_GEMINI_IDENTITY } from '../config/localGeminiIdentity.js';

type Queryable = { query(sql: string): Promise<{ rows: any[] }> };
const createRole = 'CREATE ROLE hotel_lock_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;';
const revokePublic = 'REVOKE ALL ON FUNCTION hotel_lock.authorize(text,uuid,uuid,integer,bigint,bytea) FROM PUBLIC;';

/** Execute every original statement, adding only a scoped membership grant/revoke. Caller owns the transaction. */
export async function executeSmokeHotelLockMigration(client: Queryable, sql: string, migratorRole: string = SMOKE_IDENTITY.migratorRole): Promise<void> {
  if (![SMOKE_IDENTITY.migratorRole, 'local_demo_migrator', 'stage_2144_migrator', 'vps_demo_migrator', LOCAL_GEMINI_IDENTITY.migratorRole].includes(migratorRole)) throw Error('HOTEL_LOCK_MIGRATOR_REJECTED');
  const digest = createHash('sha256').update(sql).digest('hex');
  if (digest !== SMOKE_IDENTITY.migration22Sha256) throw Error('HOTEL_LOCK_SOURCE_DIGEST_MISMATCH');
  const body = sql.replace(/^\s*BEGIN;\s*$/im, '').replace(/^\s*COMMIT;\s*$/im, '');
  const start = body.indexOf(createRole);
  const publicRevokeAt = body.indexOf(revokePublic, start + createRole.length);
  if (start < 0 || body.indexOf(createRole, start + createRole.length) >= 0 ||
      body.slice(0, start).replace(/--[^\n]*/g, '').trim() ||
      publicRevokeAt < start + createRole.length || body.indexOf(revokePublic, publicRevokeAt + revokePublic.length) >= 0 ||
      !body.slice(publicRevokeAt + revokePublic.length).trim()) {
    throw Error('HOTEL_LOCK_ROLE_STEP_MISMATCH');
  }
  const existing = await client.query("SELECT to_regrole('hotel_lock_owner') IS NOT NULL AS present");
  if (existing.rows[0]?.present !== false) throw Error('HOTEL_LOCK_ROLE_ALREADY_EXISTS');

  await client.query(body.slice(0, start + createRole.length));
  const role = await client.query("SELECT rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolinherit,rolbypassrls FROM pg_roles WHERE rolname='hotel_lock_owner'");
  const r = role.rows[0];
  if (role.rows.length !== 1 || !r || Object.values(r).some(value => value !== false)) {
    throw Error('HOTEL_LOCK_ROLE_ATTRIBUTES_REJECTED');
  }
  await client.query(`GRANT hotel_lock_owner TO ${migratorRole}`);
  const granted = await client.query(`SELECT pg_has_role(current_user, 'hotel_lock_owner', 'MEMBER') AS member`);
  if (granted.rows[0]?.member !== true) throw Error('HOTEL_LOCK_MEMBERSHIP_REQUIRED');

  await client.query(body.slice(start + createRole.length, publicRevokeAt));
  await client.query('SET ROLE hotel_lock_owner');
  await client.query(revokePublic);
  await client.query('RESET ROLE');
  await client.query(body.slice(publicRevokeAt + revokePublic.length));
  const result = await client.query(`SELECT
    p.proowner::regrole::text AS owner, p.prosecdef AS security_definer,
    NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS no_public_execute,
    p.proacl::text AS acl,
    NOT has_schema_privilege('hotel_lock_owner','hotel_lock','CREATE') AS owner_create_revoked,
    (SELECT e.extnamespace::regnamespace::text FROM pg_extension e WHERE e.extname='pgcrypto') AS pgcrypto_schema,
    (SELECT signing_key IS NULL AND expires_at IS NULL FROM hotel_lock.pilot WHERE singleton) AS pilot_disabled
    FROM pg_proc p WHERE p.oid='hotel_lock.authorize(text,uuid,uuid,integer,bigint,bytea)'::regprocedure`);
  const functionState = result.rows[0];
  const failures = [
    [result.rows.length === 1, 'count'],
    [functionState?.owner === 'hotel_lock_owner', 'owner'],
    [functionState?.security_definer === true, 'security_definer'],
    [functionState?.no_public_execute === true, 'public_execute'],
    [functionState?.owner_create_revoked === true, 'owner_create'],
    [functionState?.pgcrypto_schema === 'hotel_lock', 'pgcrypto_schema'],
    [functionState?.pilot_disabled === true, 'pilot_disabled'],
  ].filter(([ok]) => !ok).map(([, name]) => name);
  if (failures.length) throw Error(`HOTEL_LOCK_FINAL_STATE_REJECTED:${failures.join(',')}${failures.includes('public_execute') ? `:acl=${functionState?.acl ?? 'null'}` : ''}`);

  await client.query(`REVOKE hotel_lock_owner FROM ${migratorRole}`);
  const revoked = await client.query(`SELECT pg_has_role(current_user, 'hotel_lock_owner', 'MEMBER') AS member`);
  if (revoked.rows[0]?.member !== false) throw Error('HOTEL_LOCK_MEMBERSHIP_REVOKE_FAILED');
}
