import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MUTABLE_VPS_IDENTITY, mutableVpsManifest, assertMutableVpsRow, assertMutableVpsMigrationApproval } from '../config/mutableVpsIdentity.js';
import { ADMIN_PERMISSIONS, OPERATIVE_ADMIN_PERMISSIONS, DEFERRED_ADMIN_PERMISSIONS } from '../services/adminTeamService.js';

test('delegated Admin permissions separate 8 operative grants from 2 deferred grants', () => {
  assert.equal(ADMIN_PERMISSIONS.length, 10);
  assert.equal(OPERATIVE_ADMIN_PERMISSIONS.length, 8);
  assert.deepEqual([...DEFERRED_ADMIN_PERMISSIONS], ['MANAGE_TRAVEL_KNOWLEDGE', 'VIEW_AUDIT_LOGS']);
  for (const p of DEFERRED_ADMIN_PERMISSIONS) {
    assert.equal((OPERATIVE_ADMIN_PERMISSIONS as readonly string[]).includes(p), false);
    assert.equal((ADMIN_PERMISSIONS as readonly string[]).includes(p), true);
  }
});

test('mutable VPS identity is separate, exact and fails closed',()=>{
  const dir=mkdtempSync(path.join(tmpdir(),'hugo-mutable-id-'));
  try {
    const file=path.join(dir,'identity.json');writeFileSync(file,JSON.stringify(MUTABLE_VPS_IDENTITY));
    const env:NodeJS.ProcessEnv={NODE_ENV:'production',TRAVELGO_DEPLOYMENT_MODE:MUTABLE_VPS_IDENTITY.mode,
      TRAVELGO_COMPOSE_PROJECT:MUTABLE_VPS_IDENTITY.composeProject,TRAVELGO_DEPLOYMENT_IDENTITY_FILE:file,
      TRAVELGO_PRIVATE_PROXY_ENABLED:'true',DB_HOST:'postgres',DB_PORT:'5432',
      DB_NAME:MUTABLE_VPS_IDENTITY.database,DB_USER:MUTABLE_VPS_IDENTITY.appRole,
      AUTH_EMAIL_OTP_ENABLED:'false',ADMIN_TEAM_ENABLED:'false'};
    assert.deepEqual(mutableVpsManifest(env),MUTABLE_VPS_IDENTITY);
    assert.throws(()=>mutableVpsManifest({...env,DB_NAME:'hugo_2142_local_demo'}));
    assert.throws(()=>mutableVpsManifest({...env,TRAVELGO_PRIVATE_PROXY_ENABLED:'false'}));
    assert.throws(()=>mutableVpsManifest({...env,ADMIN_TEAM_ENABLED:'true'}));
    assert.throws(()=>mutableVpsManifest({...env,REVIEW_PERSISTENT_WORKER_ENABLED:'true'}));
    assert.equal(mutableVpsManifest({...env,TRAVELGO_DEPLOYMENT_MODE:'gpu-stage-2144'}),null);
    const row={db:MUTABLE_VPS_IDENTITY.database,role:MUTABLE_VPS_IDENTITY.appRole,
      sentinel:MUTABLE_VPS_IDENTITY.sentinel,rolsuper:false,rolcreatedb:false,rolcreaterole:false,
      rolbypassrls:false,public_create:false,database_create:false};
    assert.doesNotThrow(()=>assertMutableVpsRow(row,MUTABLE_VPS_IDENTITY.appRole));
    assert.throws(()=>assertMutableVpsRow({...row,rolsuper:true},MUTABLE_VPS_IDENTITY.appRole));
    assert.throws(()=>assertMutableVpsRow({...row,sentinel:'hugotravel-2142-local-demo-v1'},MUTABLE_VPS_IDENTITY.appRole));
    assert.throws(()=>assertMutableVpsRow({...row,public_create:true},MUTABLE_VPS_IDENTITY.appRole));
    const migrator={...row,role:MUTABLE_VPS_IDENTITY.migratorRole,rolcreaterole:true,
      public_create:true,database_create:true};
    assert.doesNotThrow(()=>assertMutableVpsRow(migrator,MUTABLE_VPS_IDENTITY.migratorRole,true));
    assert.throws(()=>assertMutableVpsRow({...migrator,rolsuper:true},MUTABLE_VPS_IDENTITY.migratorRole,true));
    const approval=path.join(dir,'approval.json');
    writeFileSync(approval,JSON.stringify({id:'TASK21.49-A-MIGRATIONS_01_25',
      project:MUTABLE_VPS_IDENTITY.composeProject,database:MUTABLE_VPS_IDENTITY.database,
      sentinel:MUTABLE_VPS_IDENTITY.sentinel,ledger:MUTABLE_VPS_IDENTITY.migrationLedgerSha256,
      expiresAt:new Date(Date.now()+60_000).toISOString()}));
    assert.doesNotThrow(()=>assertMutableVpsMigrationApproval({MUTABLE_VPS_MIGRATION_APPROVAL_FILE:approval}));
    assert.throws(()=>assertMutableVpsMigrationApproval({}));
  } finally {rmSync(dir,{recursive:true,force:true});}
});
