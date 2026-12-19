import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { executeSmokeHotelLockMigration } from '../scripts/smokeHotelLockMigration.js';

const sql = readFileSync(path.resolve(process.cwd(), '../database/migrations/20261128_22_hotelstay_lock_pilot.sql'), 'utf8');
const role = { rolcanlogin:false, rolsuper:false, rolcreatedb:false, rolcreaterole:false, rolinherit:false, rolbypassrls:false };
const finalState = { owner:'hotel_lock_owner', security_definer:true, no_public_execute:true,
  owner_create_revoked:true, pgcrypto_schema:'hotel_lock', pilot_disabled:true };
const fake = (override: Record<number, any[]> = {}) => {
  const statements: string[] = [];
  const rows: any[][] = [[{present:false}], [], [role], [], [{member:true}], [], [], [], [], [], [finalState], [], [{member:false}]];
  return { statements, client:{ async query(statement:string) {
    const index=statements.push(statement)-1;
    return { rows: override[index] ?? rows[index] ?? [] };
  } } };
};

test('migration22 runner executes the original statements with temporary membership only', async () => {
  const {statements,client}=fake();
  await executeSmokeHotelLockMigration(client,sql);
  assert.equal(statements.length,13);
  assert.match(statements[1], /CREATE ROLE hotel_lock_owner NOLOGIN/);
  assert.equal(statements[3], 'GRANT hotel_lock_owner TO hugo_2142a_migrator');
  assert.match(statements[5], /ALTER FUNCTION hotel_lock\.authorize/);
  assert.equal(statements[6], 'SET ROLE hotel_lock_owner');
  assert.match(statements[7], /^REVOKE ALL ON FUNCTION/);
  assert.equal(statements[8], 'RESET ROLE');
  assert.equal(statements[11], 'REVOKE hotel_lock_owner FROM hugo_2142a_migrator');
  assert.equal(statements[1]+statements[5]+statements[7]+statements[9],sql.replace(/^\s*BEGIN;\s*$/im,'').replace(/^\s*COMMIT;\s*$/im,''));
});
test('migration22 rejects changed SQL and preexisting role before mutation', async () => {
  const a=fake();
  await assert.rejects(executeSmokeHotelLockMigration(a.client,sql+'\n-- changed'),/DIGEST_MISMATCH/);
  assert.equal(a.statements.length,0);
  const b=fake({0:[{present:true}]});
  await assert.rejects(executeSmokeHotelLockMigration(b.client,sql),/ROLE_ALREADY_EXISTS/);
  assert.equal(b.statements.length,1);
});
test('migration22 rejects elevated role, missing membership, invalid final ACL and failed revoke', async () => {
  const cases:[number,any[],RegExp][] = [
    [2,[{...role,rolcanlogin:true}],/ROLE_ATTRIBUTES_REJECTED/],
    [4,[{member:false}],/MEMBERSHIP_REQUIRED/],
    [10,[{...finalState,no_public_execute:false}],/FINAL_STATE_REJECTED/],
    [12,[{member:true}],/MEMBERSHIP_REVOKE_FAILED/],
  ];
  for(const [index,rows,message] of cases){
    const {client}=fake({[index]:rows});
    await assert.rejects(executeSmokeHotelLockMigration(client,sql),message);
  }
});
