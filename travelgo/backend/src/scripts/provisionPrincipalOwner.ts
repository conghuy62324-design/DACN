import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { MUTABLE_VPS_IDENTITY, mutableVpsManifest } from '../config/mutableVpsIdentity.js';

/** Operator-only, private manifest plus verified mailbox. Never runs at API startup. */
async function run() {
  if (!process.argv.includes('--apply') || !mutableVpsManifest(process.env,'migrator'))
    throw Error('OWNER_BOOTSTRAP_IDENTITY_REQUIRED');
  const file=process.env.TRAVELGO_OWNER_BOOTSTRAP_APPROVAL_FILE;
  if (!file || !path.isAbsolute(file)) throw Error('OWNER_BOOTSTRAP_APPROVAL_REQUIRED');
  let a:Record<string,unknown>;
  try { a=JSON.parse(readFileSync(file,'utf8')); } catch { throw Error('OWNER_BOOTSTRAP_APPROVAL_INVALID'); }
  const keys=['id','project','database','sentinel','userId','email','approvalReference','expiresAt'];
  const remaining=typeof a?.expiresAt==='string'?Date.parse(a.expiresAt)-Date.now():NaN;
  if (!a || Array.isArray(a) || JSON.stringify(Object.keys(a).sort())!==JSON.stringify(keys.sort()) ||
      a.id!=='TASK21.48-AUTH-C-OWNER-BOOTSTRAP' || a.project!==MUTABLE_VPS_IDENTITY.composeProject ||
      a.database!==MUTABLE_VPS_IDENTITY.database || a.sentinel!==MUTABLE_VPS_IDENTITY.sentinel ||
      typeof a.userId!=='string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(a.userId) ||
      typeof a.email!=='string' || a.email!==process.env.TRAVELGO_OWNER_EMAIL?.trim().toLowerCase() ||
      typeof a.approvalReference!=='string' || !/^[A-Za-z0-9_-]{8,120}$/.test(a.approvalReference) ||
      !Number.isFinite(remaining) || remaining<=0 || remaining>30*60_000)
    throw Error('OWNER_BOOTSTRAP_APPROVAL_INVALID');
  const db=new Client({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),database:process.env.DB_NAME,
    user:process.env.DB_USER,password:process.env.DB_PASSWORD});
  await db.connect();
  try {
    await db.query('BEGIN');
    await db.query("SELECT pg_advisory_xact_lock(hashtext('travelgo_principal_owner'))");
    const i=(await db.query(`SELECT current_database() db,current_user role,
      shobj_description(oid,'pg_database') sentinel FROM pg_database WHERE datname=current_database()`)).rows[0];
    if (i?.db!==MUTABLE_VPS_IDENTITY.database || i.role!==MUTABLE_VPS_IDENTITY.migratorRole ||
        i.sentinel!==MUTABLE_VPS_IDENTITY.sentinel) throw Error('OWNER_BOOTSTRAP_TARGET_REJECTED');
    const ledger=await db.query("SELECT filename,checksum FROM schema_migrations WHERE filename IN ('20261202_23_auth_email_otp.sql','20261202_24_admin_team.sql') ORDER BY filename");
    const ledgerCount=await db.query('SELECT count(*)::int n FROM schema_migrations');
    if (ledgerCount.rows[0]?.n!==MUTABLE_VPS_IDENTITY.migrationCount ||
        ledger.rows.length!==2 || ledger.rows[0].checksum.trim()!==MUTABLE_VPS_IDENTITY.migration23Sha256 ||
        ledger.rows[1].checksum.trim()!==MUTABLE_VPS_IDENTITY.migration24Sha256) throw Error('OWNER_BOOTSTRAP_LEDGER_REJECTED');
    const owners=await db.query('SELECT user_id FROM platform_owner WHERE singleton=true FOR UPDATE');
    if (owners.rowCount && owners.rows[0].user_id!==a.userId) throw Error('OWNER_ALREADY_PROVISIONED');
    const users=await db.query(`SELECT u.id,u.email,u.email_verified_at,COALESCE(s.status,'ACTIVE') status
      FROM users u LEFT JOIN web_account_security s ON s.user_id=u.id WHERE u.id=$1 FOR UPDATE OF u`,[a.userId]);
    const user=users.rows[0];
    if (!user || user.email.toLowerCase()!==a.email || !user.email_verified_at || user.status!=='ACTIVE')
      throw Error('OWNER_MAILBOX_NOT_VERIFIED');
    const customer=await db.query("SELECT 1 FROM user_roles WHERE user_id=$1 AND role='CUSTOMER'",[a.userId]);
    if (!customer.rowCount) throw Error('OWNER_BASE_ROLE_MISSING');
    if (owners.rowCount) {
      const superRole=await db.query("SELECT 1 FROM user_roles WHERE user_id=$1 AND role='SUPER_ADMIN'",[a.userId]);
      if (!superRole.rowCount) throw Error('OWNER_PROVISIONING_STATE_REJECTED');
    }
    if (!owners.rowCount) {
      await db.query('INSERT INTO platform_owner(singleton,user_id,approved_reference) VALUES(true,$1,$2)',
        [a.userId,a.approvalReference]);
      await db.query("INSERT INTO user_roles(id,user_id,role,granted_by) VALUES($1,$2,'SUPER_ADMIN',NULL) ON CONFLICT(user_id,role) DO NOTHING",
        [randomUUID(),a.userId]);
      await db.query(`INSERT INTO web_account_security(user_id,token_version) VALUES($1,1)
        ON CONFLICT(user_id) DO UPDATE SET token_version=web_account_security.token_version+1,updated_at=now()`,[a.userId]);
      await db.query(`INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,reason,new_data)
        VALUES($1,NULL,'OWNER_BOOTSTRAP','PlatformOwner',$2,'Operator approved',$3::jsonb)`,
        [randomUUID(),a.userId,JSON.stringify({approvalReference:a.approvalReference})]);
    }
    await db.query('COMMIT');
    process.stdout.write(owners.rowCount?'OWNER_ALREADY_MATCHED\n':'OWNER_PROVISIONED\n');
  } catch(e) { await db.query('ROLLBACK'); throw e; }
  finally { await db.end(); }
}
run().catch(e=>{process.stderr.write(`${e instanceof Error && /^[A-Z0-9_]+$/.test(e.message)?e.message:'OWNER_BOOTSTRAP_FAILED'}\n`);process.exitCode=1;});
