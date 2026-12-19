#!/usr/bin/env node
/**
 * Portable Linux/POSIX-compatible Native Acceptance Suite for TASK21.48 (AUTH + Owner + Admin RBAC + Mutable ACL).
 *
 * Security & portability guarantees:
 * - Zero hardcoded credentials, zero private account data, zero real owner provisioning.
 * - Zero Windows absolute paths and zero assumptions about protected local containers.
 * - Enforces exact isolated database identity (`hugo_2148_mutable_vps_demo` / `hugotravel-2148-mutable-vps-demo-v1`).
 * - Uses in-memory controlled mail doubles for both Auth OTP and Admin Team invitations (`SMTP_HOST=127.0.0.1`).
 * - Excluded from Docker runtime images by `travelgo/.dockerignore` and from `tsc` build by `tsconfig.json`.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';

const { Client } = pg;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(scriptDir, '..');
const migrationsDir = path.resolve(backendDir, '../database/migrations');

const host = process.env.AUTHC_TEST_PG_HOST || '127.0.0.1';
const port = Number(process.env.AUTHC_TEST_PG_PORT || '0');
const migratorPass = process.env.AUTHC_TEST_MIGRATOR_PASS || '';
const runtimePass = process.env.AUTHC_TEST_RUNTIME_PASS || '';

if (!Number.isInteger(port) || port <= 0 || !migratorPass || !runtimePass) {
  console.error('Usage: set ephemeral AUTHC_TEST_PG_HOST, AUTHC_TEST_PG_PORT, AUTHC_TEST_MIGRATOR_PASS, AUTHC_TEST_RUNTIME_PASS');
  process.exit(2);
}
if ([5432, 15452].includes(port) && (host === '127.0.0.1' || host === 'localhost')) {
  console.error('Refusing standard local/staging DB ports on loopback; bind an isolated ephemeral port or internal container host.');
  process.exit(2);
}

const tmp = mkdtempSync(path.join(os.tmpdir(), 'hugo-mutable-vps-accept-'));
const mediaDir = path.join(tmp, 'media');
mkdirSync(mediaDir, { recursive: true });

const tag = randomBytes(4).toString('hex');
const ownerEmail = `owner.syn.${tag}@travelgo.test`;
const adminEmail = `admin.syn.${tag}@travelgo.test`;
const partnerAdminEmail = `partneradmin.syn.${tag}@travelgo.test`;
const wrongEmail = `wrong.syn.${tag}@travelgo.test`;
const unverifiedEmail = `unverified.syn.${tag}@travelgo.test`;
const pass = `SynPass_${randomBytes(9).toString('base64url')}9A`;

const identityObj = {
  id: 'TASK21.48-AUTH-C-MUTABLE-VPS',
  mode: 'mutable-vps-demo-2148',
  composeProject: 'hugo_2148_mutable_vps_demo',
  database: 'hugo_2148_mutable_vps_demo',
  sentinel: 'hugotravel-2148-mutable-vps-demo-v1',
  host,
  port,
  migratorRole: 'vps_demo_migrator',
  appRole: 'vps_demo_runtime',
  authRole: 'vps_demo_auth',
  teamRole: 'vps_demo_team',
  recoveryWorkerRole: 'vps_demo_auth_worker',
  migrationCount: 25,
  migrationLedgerSha256: '77cacc15831ab2e9d6b379409a8c51f599ea025b566cdc9ec0a2bf1219ecc864',
  migration23Sha256: '93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4',
  migration24Sha256: 'c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6',
  migration25Sha256: '7197f6af4d58e52bcfada66d17bd24c4ce0e9af9d9999bb084b0c68c00ac86b9',
};

// Note: mutableVpsIdentity.ts pins MUTABLE_VPS_IDENTITY.host='postgres' and port=5432!
// Therefore this runner expects `host === 'postgres'` and `port === 5432` (run inside a disposable Node container
// on the isolated Docker network alongside `postgres`, or with `/etc/hosts` alias `postgres` -> isolated container IP).
if (host !== 'postgres' || port !== 5432) {
  console.error('mutableVpsManifest enforces DB_HOST=postgres and DB_PORT=5432. Run inside the isolated Docker network (see runIsolatedMutableVpsAcceptance.sh).');
  rmSync(tmp, { recursive: true, force: true });
  process.exit(2);
}

const identityFile = path.join(tmp, 'mutable-identity.json');
writeFileSync(identityFile, JSON.stringify(identityObj));

Object.assign(process.env, {
  NODE_ENV: 'production',
  TRAVELGO_DEPLOYMENT_MODE: 'mutable-vps-demo-2148',
  TRAVELGO_COMPOSE_PROJECT: 'hugo_2148_mutable_vps_demo',
  TRAVELGO_DEPLOYMENT_IDENTITY_FILE: identityFile,
  TRAVELGO_PRIVATE_PROXY_ENABLED: 'true',
  DB_HOST: 'postgres',
  DB_PORT: '5432',
  DB_NAME: 'hugo_2148_mutable_vps_demo',
  DB_USER: 'vps_demo_runtime',
  DB_PASSWORD: runtimePass,
  DB_SSL: 'false',
  JWT_SECRET: randomBytes(48).toString('hex'),
  AUTH_OTP_HMAC_KEY_HEX: process.env.AUTHC_TEST_HMAC_KEY || randomBytes(32).toString('hex'),
  ADMIN_INVITE_HMAC_KEY_HEX: randomBytes(32).toString('hex'),
  TRAVELGO_OWNER_EMAIL: ownerEmail,
  ADMIN_INVITE_BASE_URL: 'https://demo.travelgo.test/admin-invite',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '587',
  SMTP_REQUIRE_TLS: 'true',
  SMTP_USER: 'noreply@travelgo.test',
  SMTP_APP_PASSWORD: randomBytes(16).toString('hex'),
  MAIL_FROM: 'TravelGo <noreply@travelgo.test>',
  WEB_FOUNDATION_ENABLED: 'true',
  WEB_ACCOUNT_SECURITY_ENABLED: 'true',
  AUTH_EMAIL_OTP_ENABLED: 'true',
  ADMIN_TEAM_ENABLED: 'true',
  HOTEL_DOMAIN_ENABLED: 'true',
  HOTEL_STAY_BOOKING_ENABLED: 'false',
  AGENT_SHARED_STATE_MODE: 'postgres',
  AGENT_CORE_LLM_ENABLED: 'false',
  AI_NATIVE_CONSULTATION_MODEL_ENABLED: 'false',
  LLM_LIVE_ENABLED: 'false',
  REVIEW_PERSISTENT_WORKER_ENABLED: 'false',
  REVIEW_INSIGHTS_ENABLED: 'true',
  TRAVEL_WEB_WORKER_ENABLED: 'false',
  ALLOW_TEST_DB_WRITES: 'false',
  WEB_MEDIA_DIR: mediaDir,
  HOTEL_MEDIA_DIR: mediaDir,
});

const otpInbox = new Map();
const inviteInbox = new Map();
const browserHold = process.env.AUTHC_BROWSER_HOLD === 'true';
if (browserHold) process.env.APP_ORIGINS = 'http://127.0.0.1:18550';
const acceptanceOutbox = process.env.AUTHC_TEST_OUTBOX;
let failNextInviteMail = false;
let failNextOtpMail = false;

async function main() {
  const summary = { passedGroups: [] };
  const passGroup = name => { summary.passedGroups.push(name); console.log(`NATIVE_GROUP_PASS=${name}`); };

  // Group 1: Startup identity, ledger, role attributes, NOINHERIT, transaction-local roles & negative ACL/RLS
  const {
    MUTABLE_VPS_IDENTITY,
    mutableVpsManifest,
    assertMutableVpsRow,
    assertMutableVpsLedger,
  } = await import(pathToFileURL(path.join(backendDir, 'dist/config/mutableVpsIdentity.js')).href);
  const { gpuStageManifest, GPU_STAGE_IDENTITY } = await import(
    pathToFileURL(path.join(backendDir, 'dist/config/gpuStageIdentity.js')).href
  );

  assert.deepEqual(mutableVpsManifest(process.env), MUTABLE_VPS_IDENTITY);
  const stageFile = path.join(tmp, 'gpu-stage.json');
  writeFileSync(stageFile, JSON.stringify(GPU_STAGE_IDENTITY));
  assert.throws(() =>
    gpuStageManifest({
      ...process.env,
      TRAVELGO_DEPLOYMENT_MODE: GPU_STAGE_IDENTITY.mode,
      TRAVELGO_COMPOSE_PROJECT: GPU_STAGE_IDENTITY.composeProject,
      TRAVELGO_DEPLOYMENT_IDENTITY_FILE: stageFile,
      DB_NAME: GPU_STAGE_IDENTITY.database,
      DB_USER: GPU_STAGE_IDENTITY.appRole,
      HOTEL_STAGE_READ_ENABLED: 'true',
      AI_NATIVE_HOTELS_ENABLED: 'true',
      HOTEL_STAY_BOOKING_ENABLED: 'true',
    })
  );

  const rt = new Client({
    host: 'postgres',
    port: 5432,
    database: 'hugo_2148_mutable_vps_demo',
    user: 'vps_demo_runtime',
    password: runtimePass,
  });
  await rt.connect();
  try {
    const { rows: [row] } = await rt.query(`SELECT current_database() db, session_user role,
      shobj_description(d.oid,'pg_database') sentinel, r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolbypassrls,
      r.rolinherit,
      (SELECT rolcreaterole FROM pg_roles WHERE rolname='vps_demo_migrator') migrator_createrole,
      pg_has_role(session_user,'vps_demo_auth','MEMBER') auth_member,
      pg_has_role(session_user,'vps_demo_team','MEMBER') team_member,
      has_database_privilege(session_user,current_database(),'CREATE') database_create,
      has_schema_privilege(session_user,'public','CREATE') public_create
      FROM pg_database d JOIN pg_roles r ON r.rolname=session_user WHERE d.datname=current_database()`);
    assertMutableVpsRow(row, MUTABLE_VPS_IDENTITY.appRole);
    assert.equal(row.rolinherit, false);
    assert.equal(row.migrator_createrole, false);
    assert.equal(row.auth_member, true);
    assert.equal(row.team_member, true);
    await assertMutableVpsLedger(sql => rt.query(sql), migrationsDir);

    // Negative direct runtime checks (NOINHERIT prevents implicit auth/team rights)
    await assert.rejects(rt.query('SELECT code_hmac FROM public.auth_otp_challenges LIMIT 1'), /permission denied/i);
    await assert.rejects(rt.query('SELECT token_hmac FROM public.admin_invitations LIMIT 1'), /permission denied/i);
    await assert.rejects(rt.query('SELECT * FROM public.auth_otp_rate_limits LIMIT 1'), /permission denied/i);
    await assert.rejects(rt.query('SELECT * FROM public.auth_password_reset_grants LIMIT 1'), /permission denied/i);
    await assert.rejects(
      rt.query("INSERT INTO public.platform_owner(singleton,user_id,approved_reference) VALUES(true,$1,'unauth_ref_123')", [randomUUID()]),
      /permission denied/i
    );
    await assert.rejects(
      rt.query("INSERT INTO public.admin_permissions(user_id,permission,granted_by) VALUES($1,'VIEW_ANALYTICS',$2)", [randomUUID(), randomUUID()]),
      /permission denied/i
    );

    // Transaction-local SET LOCAL ROLE mechanics + RLS negative checks
    const probeUserId = randomUUID();
    await rt.query('BEGIN');
    await rt.query('SET LOCAL ROLE vps_demo_auth');
    assert.equal((await rt.query('SELECT current_user AS u')).rows[0].u, 'vps_demo_auth');
    await rt.query(
      "INSERT INTO public.users(id,full_name,email,password_hash,role) VALUES($1,'ACL Probe',$2,'scrypt$probe','user')",
      [probeUserId, `probe.${tag}@travelgo.test`]
    );
    await rt.query('SAVEPOINT denied_role');
    await assert.rejects(
      rt.query("INSERT INTO public.user_roles(id,user_id,role) VALUES($1,$2,'SUPER_ADMIN')", [randomUUID(), probeUserId]),
      /row-level security|permission denied/i
    );
    await rt.query('ROLLBACK TO SAVEPOINT denied_role');
    await assert.rejects(
      rt.query("UPDATE public.users SET role='admin' WHERE id=$1", [probeUserId]),
      /row-level security|permission denied/i
    );
    await rt.query('ROLLBACK TO SAVEPOINT denied_role');
    await assert.rejects(rt.query('DELETE FROM public.bookings WHERE 1=0'), /permission denied/i);
    await rt.query('ROLLBACK');
    assert.equal((await rt.query('SELECT current_user AS u')).rows[0].u, 'vps_demo_runtime');
    await rt.query('BEGIN');
    await rt.query('SET LOCAL ROLE vps_demo_team');
    await rt.query('SELECT id FROM public.users WHERE false FOR UPDATE');
    await rt.query('SAVEPOINT denied_team');
    await assert.rejects(rt.query("UPDATE public.users SET role='admin' WHERE false"), /permission denied/i);
    await rt.query('ROLLBACK TO SAVEPOINT denied_team');
    await assert.rejects(rt.query("UPDATE public.users SET password_hash='forbidden' WHERE false"), /permission denied/i);
    await rt.query('ROLLBACK');
  } finally {
    await rt.end();
  }
  passGroup('1_MUTABLE_IDENTITY_LEDGER_AND_ACL_RLS');

  // Mount compiled Express app + mail doubles
  const appModule = await import(pathToFileURL(path.join(backendDir, 'dist/app.js')).href);
  const app = appModule.default?.default ?? appModule.default;
  assert.equal(typeof app, 'function', 'Compiled Express app must be a request handler');
  const { stopReviewInsightWorker } = await import(pathToFileURL(path.join(backendDir, 'dist/services/reviewInsightService.js')).href);
  stopReviewInsightWorker();
  const { AuthOtpService, assertOtpDatabaseReady } = await import(
    pathToFileURL(path.join(backendDir, 'dist/services/authOtpService.js')).href
  );
  const { setAdminInviteTransport } = await import(
    pathToFileURL(path.join(backendDir, 'dist/services/adminTeamMail.js')).href
  );
  const { sequelize } = await import(pathToFileURL(path.join(backendDir, 'dist/config/database.js')).href);

  await assertOtpDatabaseReady();
  AuthOtpService.transport = async (address, purpose, code) => {
    if (failNextOtpMail) {
      failNextOtpMail = false;
      throw new Error('SIMULATED_OTP_MAIL_TIMEOUT');
    }
    otpInbox.set(`${address}:${purpose}`, code);
    if (browserHold) writeFileSync(path.join(acceptanceOutbox,
      createHash('sha256').update(`${address}:${purpose}`).digest('hex') + '.txt'), code, { mode: 0o600 });
  };
  setAdminInviteTransport(async (address, token, inviteUrl) => {
    if (failNextInviteMail) {
      failNextInviteMail = false;
      throw new Error('SIMULATED_SMTP_TIMEOUT');
    }
    assert.match(inviteUrl, /^https:\/\/demo\.travelgo\.test\/admin-invite#invite=/);
    inviteInbox.set(address, token);
    if (browserHold) writeFileSync(path.join(acceptanceOutbox,
      createHash('sha256').update(`${address}:invite`).digest('hex') + '.txt'), token, { mode: 0o600 });
  });

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(browserHold ? 5000 : 0, browserHold ? '0.0.0.0' : '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  // Distinct real loopback clients, not trusted spoofed forwarding headers or disabled rate limits.
  const req = (method, urlPath, body, token, ip = '10.20.0.1', extraHeaders = {}) => new Promise((resolve,reject) => {
    const data=body === undefined ? undefined : JSON.stringify(body);
    const request=http.request(baseUrl+urlPath,{method,localAddress:ip.replace(/^10\./,'127.'),headers:{
      ...(data === undefined ? {} : {'content-type':'application/json','content-length':Buffer.byteLength(data)}),
      ...(token ? {authorization:`Bearer ${token}`} : {}),...extraHeaders,
    }},response=>{let content='';response.on('data',chunk=>content+=chunk);response.on('end',()=>{
      let parsed={};try{parsed=JSON.parse(content);}catch{}
      resolve({status:response.statusCode,body:parsed});
    });});
    request.setTimeout(20000,()=>request.destroy(new Error('ACCEPTANCE_HTTP_TIMEOUT')));
    request.on('error',reject);request.end(data);
  });
  const waitForRecoveryCode = async address => {
    const outbox = process.env.AUTHC_TEST_OUTBOX;
    assert.equal(outbox, '/run/identity/outbox');
    const file = path.join(outbox, createHash('sha256').update(address).digest('hex') + '.txt');
    for (let i = 0; i < 60; i++) {
      if (existsSync(file)) {
        const value = readFileSync(file, 'utf8');
        assert.match(value, /^\d{6}$/);
        return value;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('AUTH_RECOVERY_TEST_MAIL_TIMEOUT');
  };

  const registerVerifyLogin = async (email, fullName, ip) => {
    const reg = await req('POST', '/api/auth/register', { fullName, email, password: pass }, undefined, ip);
    assert.equal(reg.status, 201);
    const regCode = otpInbox.get(`${email}:registration`);
    assert.match(regCode, /^\d{6}$/);
    const ver = await req('POST', '/api/auth/register/verify', { challengeId: reg.body.data.challengeId, code: regCode }, undefined, ip);
    assert.equal(ver.status, 200);
    return loginWithOtp(email, ip);
  };
  const loginWithOtp = async (email, ip) => {
    const log = await req('POST', '/api/auth/login', { email, password: pass }, undefined, ip);
    assert.equal(log.status, 200);
    const logCode = otpInbox.get(`${email}:login`);
    const fin = await req('POST', '/api/auth/login/verify', { challengeId: log.body.data.challengeId, code: logCode }, undefined, ip);
    assert.equal(fin.status, 200);
    return fin.body.data;
  };

  try {
    if (process.env.AUTHC_BROWSER_FIXTURE_ONLY === 'true') {
      assert.equal(browserHold, true);
      assert.equal((await req('GET', '/api/health')).status, 200);
      const browserOwner = await registerVerifyLogin(ownerEmail, 'Synthetic Browser Owner', '10.60.0.1');
      await registerVerifyLogin(adminEmail, 'Synthetic Browser Admin Candidate', '10.60.0.2');
      await registerVerifyLogin(wrongEmail, 'Synthetic Browser Wrong Recipient', '10.60.0.3');
      const approval = path.join(tmp, 'browser-owner-approval.json');
      writeFileSync(approval, JSON.stringify({
        id: 'TASK21.48-AUTH-C-OWNER-BOOTSTRAP', project: 'hugo_2148_mutable_vps_demo',
        database: 'hugo_2148_mutable_vps_demo', sentinel: 'hugotravel-2148-mutable-vps-demo-v1',
        userId: browserOwner.user.id, email: ownerEmail,
        approvalReference: 'SYNTHETIC_BROWSER_OWNER_APPROVAL',
        expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      }), { mode: 0o600 });
      const provision = await new Promise(resolve => {
        const child = spawn(process.execPath, [path.join(backendDir, 'dist/scripts/provisionPrincipalOwner.js'), '--apply'], {
          env: { ...process.env, DB_USER: 'vps_demo_migrator', DB_PASSWORD: migratorPass,
            TRAVELGO_OWNER_BOOTSTRAP_APPROVAL_FILE: approval },
        });
        let output = '';
        child.stdout.on('data', data => { output += data; });
        child.on('close', code => resolve({ code, output: output.trim() }));
      });
      assert.equal(provision.code, 0, 'SYNTHETIC_BROWSER_OWNER_PROVISION_FAILED');
      assert.equal(provision.output, 'OWNER_PROVISIONED');
      const fixture = path.join(acceptanceOutbox, 'browser-fixture.json');
      writeFileSync(fixture, JSON.stringify({ ownerEmail, adminEmail, wrongEmail, password: pass }), { mode: 0o600 });
      console.log('AUTHC_BROWSER_FIXTURE_READY');
      const done = path.join(acceptanceOutbox, 'browser.done');
      for (let i = 0; i < 1800 && !existsSync(done); i++) await new Promise(resolve => setTimeout(resolve, 500));
      if (!existsSync(done)) throw Error('AUTHC_BROWSER_FIXTURE_TIMEOUT');
      return;
    }
    // Group 2: Auth OTP & unverified rejection + Principal Owner Provisioning (synthetic)
    const unverifiedReg = await req('POST', '/api/auth/register', { fullName: 'Unverified User', email: unverifiedEmail, password: pass }, undefined, '10.20.0.2');
    assert.equal(unverifiedReg.status, 201);
    const unverifiedRow = (await sequelize.query('SELECT id FROM users WHERE email=$1', { bind: [unverifiedEmail] }))[0][0];

    const ownerPre = await registerVerifyLogin(ownerEmail, 'Synthetic Principal Owner', '10.20.0.3');
    const ownerPwBefore = (await sequelize.query('SELECT password_hash FROM users WHERE id=$1', { bind: [ownerPre.user.id] }))[0][0].password_hash;
    const adminCand = await registerVerifyLogin(adminEmail, 'Delegated Admin Candidate', '10.20.0.4');
    const partnerAdminCand = await registerVerifyLogin(partnerAdminEmail, 'Partner + Admin Candidate', '10.20.0.5');
    const wrongUser = await registerVerifyLogin(wrongEmail, 'Wrong Recipient Customer', '10.20.0.6');

    const writeApproval = (overrides = {}) => {
      const f = path.join(tmp, `owner-approval-${randomUUID()}.json`);
      writeFileSync(
        f,
        JSON.stringify({
          id: 'TASK21.48-AUTH-C-OWNER-BOOTSTRAP',
          project: 'hugo_2148_mutable_vps_demo',
          database: 'hugo_2148_mutable_vps_demo',
          sentinel: 'hugotravel-2148-mutable-vps-demo-v1',
          userId: ownerPre.user.id,
          email: ownerEmail,
          approvalReference: 'SYNTHETIC_OWNER_APPROVAL_20261203',
          expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
          ...overrides,
        })
      );
      return f;
    };
    const runProvision = (args = ['--apply'], envPatch = {}) =>
      new Promise(resolve => {
        const child = spawn(process.execPath, [path.join(backendDir, 'dist/scripts/provisionPrincipalOwner.js'), ...args], {
          env: {
            ...process.env,
            DB_USER: 'vps_demo_migrator',
            DB_PASSWORD: migratorPass,
            ...envPatch,
          },
        });
        let out = '', err = '';
        child.stdout.on('data', d => { out += d; });
        child.stderr.on('data', d => { err += d; });
        child.on('close', code => resolve({ code, out: out.trim(), err: err.trim() }));
      });

    // Unauthorized / missing --apply / expired / unverified must all fail
    assert.notEqual((await runProvision([], { TRAVELGO_OWNER_BOOTSTRAP_APPROVAL_FILE: writeApproval() })).code, 0);
    assert.notEqual(
      (await runProvision(['--apply'], {
        TRAVELGO_OWNER_BOOTSTRAP_APPROVAL_FILE: writeApproval({ expiresAt: new Date(Date.now() - 5000).toISOString() }),
      })).code,
      0
    );
    assert.match(
      (await runProvision(['--apply'], {
        TRAVELGO_OWNER_EMAIL: unverifiedEmail,
        TRAVELGO_OWNER_BOOTSTRAP_APPROVAL_FILE: writeApproval({ userId: unverifiedRow.id, email: unverifiedEmail }),
      })).err,
      /OWNER_MAILBOX_NOT_VERIFIED/
    );

    // Concurrent bootstrap -> singleton granted once; idempotent rerun -> OWNER_ALREADY_MATCHED; password preserved; old token revoked
    const validApproval = writeApproval();
    const [b1, b2] = await Promise.all([
      runProvision(['--apply'], { TRAVELGO_OWNER_BOOTSTRAP_APPROVAL_FILE: validApproval }),
      runProvision(['--apply'], { TRAVELGO_OWNER_BOOTSTRAP_APPROVAL_FILE: validApproval }),
    ]);
    assert.equal(b1.code, 0, b1.err);
    assert.equal(b2.code, 0, b2.err);
    assert.ok([b1.out, b2.out].includes('OWNER_PROVISIONED'));
    const b3 = await runProvision(['--apply'], { TRAVELGO_OWNER_BOOTSTRAP_APPROVAL_FILE: validApproval });
    assert.equal(b3.out, 'OWNER_ALREADY_MATCHED');

    // Second user rejected by singleton guard
    const secondOwnerAttempt = await runProvision(['--apply'], {
      TRAVELGO_OWNER_EMAIL: wrongEmail,
      TRAVELGO_OWNER_BOOTSTRAP_APPROVAL_FILE: writeApproval({ userId: wrongUser.user.id, email: wrongEmail }),
    });
    assert.match(secondOwnerAttempt.err, /OWNER_ALREADY_PROVISIONED/);

    const ownerPwAfter = (await sequelize.query('SELECT password_hash FROM users WHERE id=$1', { bind: [ownerPre.user.id] }))[0][0].password_hash;
    assert.equal(ownerPwAfter, ownerPwBefore);
    assert.equal((await req('GET', '/api/auth/me', undefined, ownerPre.token)).status, 401);

    const ownerAuth = await loginWithOtp(ownerEmail, '10.20.0.7');
    assert.ok(ownerAuth.user.roles.includes('SUPER_ADMIN'));
    assert.equal((await req('GET', '/api/admin-team/owner-status', undefined, ownerAuth.token)).body.data.isOwner, true);
    passGroup('2_PRINCIPAL_OWNER_PROVISIONING');

    if (process.env.AUTHC_TARGET_REMAINING_ONLY === 'true') {
      const db = new Client({ host: 'postgres', port: 5432, database: 'hugo_2148_mutable_vps_demo',
        user: 'vps_demo_migrator', password: migratorPass });
      await db.connect();
      const pauseFile = path.join(acceptanceOutbox, '.pause');
      const restartRequest = path.join(acceptanceOutbox, '.restart-request');
      const restartDone = path.join(acceptanceOutbox, '.restart-done');
      const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
      const percentile = (values, p) => {
        const sorted = [...values].sort((a, b) => a - b);
        return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
      };
      const describe = values => ({ count: values.length,
        medianMs: Number(percentile(values, 0.5).toFixed(1)), p95Ms: Number(percentile(values, 0.95).toFixed(1)) });
      const bootstrap = values => {
        const medians = [];
        for (let b = 0; b < 500; b++) medians.push(percentile(
          Array.from({ length: values.length }, () => values[randomInt(values.length)]), 0.5));
        return [Number(percentile(medians, 0.025).toFixed(1)), Number(percentile(medians, 0.975).toFixed(1))];
      };
      const measure = async (mode, known, unknown, expectedStatus, ipGroup) => {
        const knownTimes = [], unknownTimes = [], paired = [];
        for (let i = 0; i < 30; i++) {
          const ip = `10.${ipGroup}.0.${i + 1}`;
          const order = randomInt(2) ? ['known', 'unknown'] : ['unknown', 'known'];
          const samples = {};
          for (const kind of order) {
            const start = performance.now();
            const response = await req('POST', '/api/auth/password/forgot',
              { email: kind === 'known' ? known : unknown }, undefined, ip);
            samples[kind] = { duration: performance.now() - start, response };
          }
          assert.equal(samples.known.response.status, expectedStatus);
          assert.equal(samples.unknown.response.status, expectedStatus);
          assert.deepEqual(Object.keys(samples.known.response.body).sort(), Object.keys(samples.unknown.response.body).sort());
          if (expectedStatus === 200) assert.deepEqual(Object.keys(samples.known.response.body.data).sort(),
            Object.keys(samples.unknown.response.body.data).sort());
          knownTimes.push(samples.known.duration);
          unknownTimes.push(samples.unknown.duration);
          paired.push(samples.known.duration - samples.unknown.duration);
        }
        const result = { status: 'AUTH_REMAINING_TIMING', mode, expectedStatus,
          known: describe(knownTimes), unknown: describe(unknownTimes),
          pairedMedianDifferenceMs: Number(percentile(paired, 0.5).toFixed(1)),
          pairedMedian95PctBootstrapIntervalMs: bootstrap(paired) };
        console.log(JSON.stringify(result));
        assert.ok(Math.abs(result.pairedMedianDifferenceMs) <= 8, 'ORIGINAL_TIMING_MEDIAN_CRITERION');
        passGroup(`AUTH_TIMING_${mode.toUpperCase()}`);
      };
      const waitRow = async (id, predicate) => {
        for (let i = 0; i < 150; i++) {
          const row = (await db.query('SELECT state,attempts,code_ciphertext FROM auth_recovery_jobs WHERE id=$1', [id])).rows[0];
          if (predicate(row)) return row;
          await sleep(100);
        }
        throw Error('AUTHC_RESTART_JOB_TIMEOUT');
      };
      try {
        const suspendedEmail = `remaining.suspended.${tag}@travelgo.test`;
        const suspended = await registerVerifyLogin(suspendedEmail, 'Synthetic Suspended Timing User', '10.70.0.1');
        await db.query("UPDATE web_account_security SET status='SUSPENDED' WHERE user_id=$1", [suspended.user.id]);
        await measure('suspended', suspendedEmail, `remaining.missing.${tag}@travelgo.test`, 200, 71);

        writeFileSync(pauseFile, 'paused');
        await sleep(400);
        await db.query("UPDATE auth_recovery_worker_state SET heartbeat_at=now()-interval '2 minutes'");
        await measure('worker_unavailable', suspendedEmail, `remaining.down.${tag}@travelgo.test`, 503, 72);
        unlinkSync(pauseFile);
        for (let i = 0; i < 50; i++) {
          const fresh = (await db.query("SELECT heartbeat_at>now()-interval '10 seconds' fresh FROM auth_recovery_worker_state")).rows[0]?.fresh;
          if (fresh) break;
          await sleep(100);
        }

        writeFileSync(pauseFile, 'paused');
        await sleep(400);
        await db.query('UPDATE auth_recovery_worker_state SET heartbeat_at=now()');
        await db.query(`INSERT INTO auth_recovery_jobs(id,email,email_hmac)
          SELECT gen_random_uuid(),'remaining.pressure.'||g||'@travelgo.test',decode(repeat('00',32),'hex')
          FROM generate_series(1,1000) g`);
        await measure('queue_pressure', suspendedEmail, `remaining.pressure.missing.${tag}@travelgo.test`, 503, 73);
        await db.query("DELETE FROM auth_recovery_jobs WHERE email LIKE 'remaining.pressure.%@travelgo.test'");

        unlinkSync(pauseFile);
        const sameEmail = `timing.1.restart.same.${tag}@travelgo.test`;
        await registerVerifyLogin(sameEmail, 'Synthetic Restart Retry User', '10.74.0.6');
        const versionEmail = `timing.1.restart.version.${tag}@travelgo.test`;
        const versionUser = await registerVerifyLogin(versionEmail, 'Synthetic Restart Version User', '10.74.0.7');
        const sameJob = await req('POST', '/api/auth/password/forgot', { email: sameEmail }, undefined, '10.74.0.8');
        const versionJob = await req('POST', '/api/auth/password/forgot', { email: versionEmail }, undefined, '10.74.0.9');
        assert.equal(sameJob.status, 200);
        assert.equal(versionJob.status, 200);
        await waitRow(sameJob.body.data.challengeId, row => row?.state === 'PENDING' && Number(row.attempts) === 1);
        await waitRow(versionJob.body.data.challengeId, row => row?.state === 'PENDING' && Number(row.attempts) === 1);
        const originalHmac = (await db.query('SELECT code_hmac FROM auth_otp_challenges WHERE id=$1',
          [sameJob.body.data.challengeId])).rows[0].code_hmac.toString('hex');
        writeFileSync(pauseFile, 'paused');
        await sleep(400);
        await db.query('UPDATE web_account_security SET token_version=token_version+1 WHERE user_id=$1',
          [versionUser.user.id]);
        await db.query('UPDATE auth_recovery_jobs SET next_attempt_at=now() WHERE id=ANY($1::uuid[])',
          [[sameJob.body.data.challengeId, versionJob.body.data.challengeId]]);

        const validEmail = `remaining.restart.valid.${tag}@travelgo.test`;
        await registerVerifyLogin(validEmail, 'Synthetic Restart Valid User', '10.74.0.1');
        const ineligibleEmail = `remaining.restart.suspend.${tag}@travelgo.test`;
        const ineligible = await registerVerifyLogin(ineligibleEmail, 'Synthetic Restart Suspended User', '10.74.0.2');
        await db.query('UPDATE auth_recovery_worker_state SET heartbeat_at=now()');
        const validJob = await req('POST', '/api/auth/password/forgot', { email: validEmail }, undefined, '10.74.0.3');
        const ineligibleJob = await req('POST', '/api/auth/password/forgot', { email: ineligibleEmail }, undefined, '10.74.0.4');
        assert.equal(validJob.status, 200);
        assert.equal(ineligibleJob.status, 200);
        await db.query("UPDATE web_account_security SET status='SUSPENDED' WHERE user_id=$1", [ineligible.user.id]);
        const priorWorker = (await db.query('SELECT worker_id FROM auth_recovery_worker_state')).rows[0]?.worker_id;
        writeFileSync(restartRequest, 'restart');
        for (let i = 0; i < 150 && !existsSync(restartDone); i++) await sleep(100);
        assert.ok(existsSync(restartDone), 'AUTHC_WORKER_PROCESS_RESTART_TIMEOUT');
        await db.query("UPDATE auth_recovery_worker_state SET heartbeat_at=now()-interval '2 minutes'");
        assert.equal((await req('POST', '/api/auth/password/forgot',
          { email: `remaining.restart.down.${tag}@travelgo.test` }, undefined, '10.74.0.5')).status, 503);
        unlinkSync(pauseFile);
        for (let i = 0; i < 150; i++) {
          const row = (await db.query('SELECT worker_id,heartbeat_at>now()-interval \'10 seconds\' fresh FROM auth_recovery_worker_state')).rows[0];
          if (row?.fresh && row.worker_id !== priorWorker) break;
          await sleep(100);
        }
        const validDone = await waitRow(validJob.body.data.challengeId, row => row?.state === 'DONE');
        const ineligibleDone = await waitRow(ineligibleJob.body.data.challengeId, row => row?.state === 'DONE');
        assert.equal(validDone.code_ciphertext, null);
        assert.equal(ineligibleDone.code_ciphertext, null);
        const validCode = await waitForRecoveryCode(validEmail);
        assert.match(validCode, /^\d{6}$/);
        const sameSecond = await waitRow(sameJob.body.data.challengeId,
          row => row?.state === 'PENDING' && Number(row.attempts) === 2);
        assert.ok(sameSecond.code_ciphertext);
        assert.equal((await db.query('SELECT code_hmac FROM auth_otp_challenges WHERE id=$1',
          [sameJob.body.data.challengeId])).rows[0].code_hmac.toString('hex'), originalHmac);
        const versionDone = await waitRow(versionJob.body.data.challengeId, row => row?.state === 'DONE');
        assert.equal(versionDone.code_ciphertext, null);
        assert.equal(Number((await db.query('SELECT count(*)::int n FROM auth_otp_challenges WHERE id=$1 AND revoked_at IS NOT NULL',
          [versionJob.body.data.challengeId])).rows[0].n), 1);
        await db.query('UPDATE auth_recovery_jobs SET next_attempt_at=now() WHERE id=$1', [sameJob.body.data.challengeId]);
        const bounded = await waitRow(sameJob.body.data.challengeId, row => row?.state === 'FAILED');
        assert.equal(Number(bounded.attempts), 3);
        assert.equal(bounded.code_ciphertext, null);
        assert.equal(Number((await db.query('SELECT count(*)::int n FROM auth_otp_challenges WHERE id=$1',
          [ineligibleJob.body.data.challengeId])).rows[0].n), 0);
        passGroup('AUTH_WORKER_REAL_PROCESS_RESTART_PENDING_AND_ELIGIBILITY');
        console.log(JSON.stringify({ status: 'REMAINING_ALL_PASS', groups: summary.passedGroups }));
      } finally {
        if (existsSync(pauseFile)) unlinkSync(pauseFile);
        await db.end();
      }
      return;
    }

    if (process.env.AUTHC_TARGET_AUTH_TIMING_ONLY === 'true') {
      const modes = ['success', 'failure', 'timeout'];
      // Fixed before measuring: randomized pairs, >=30 per class/mode, common HTTP shape/status,
      // |paired median| <=8ms, |known timeout-success median shift| <=12ms.
      const criteria = { samplesPerClassAndMode: 30, maxPairedMedianDifferenceMs: 8,
        maxKnownTimeoutShiftMs: 12 };
      console.log(JSON.stringify({ status: 'AUTH_TIMING_PREDECLARED_CRITERIA', criteria }));
      const samplesPerMode = criteria.samplesPerClassAndMode;
      const samples = {};
      const cooldownKnown = [], cooldownUnknown = [], cooldownDifferences = [];
      const percentile = (values, fraction) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1];
      const stats = values => ({ count: values.length, medianMs: Number(percentile(values, 0.5).toFixed(1)),
        p95Ms: Number(percentile(values, 0.95).toFixed(1)) });
      const intervals = values => {
        const medians = [];
        for (let b = 0; b < 500; b++) {
          const draw = Array.from({ length: values.length }, () => values[randomInt(values.length)]);
          medians.push(percentile(draw, 0.5));
        }
        return [Number(percentile(medians, 0.025).toFixed(1)), Number(percentile(medians, 0.975).toFixed(1))];
      };
      for (let modeIndex = 0; modeIndex < modes.length; modeIndex++) {
        const mode = modes[modeIndex];
        const known = [], unknown = [], pairedDifferences = [];
        for (let i = 0; i < samplesPerMode; i++) {
          const address = `timing.${modeIndex}.${i}.${tag}@travelgo.test`;
          const ip = `10.30.${modeIndex}.${i + 1}`;
          await registerVerifyLogin(address, 'Synthetic Timing Account', ip);
          const run = async (kind, emailAddress) => {
            const start = performance.now();
            const response = await req('POST', '/api/auth/password/forgot', { email: emailAddress }, undefined, ip);
            return { duration: performance.now() - start, response };
          };
          const missing = `missing.${modeIndex}.${i}.${tag}@travelgo.test`;
          const order = randomInt(2) === 0 ? ['known', 'unknown'] : ['unknown', 'known'];
          const result = {};
          for (const kind of order) result[kind] = await run(kind, kind === 'known' ? address : missing);
          known.push(result.known.duration);
          unknown.push(result.unknown.duration);
          pairedDifferences.push(result.known.duration - result.unknown.duration);
          assert.equal(result.unknown.response.status, 200);
          assert.equal(result.known.response.status, 200);
          assert.deepEqual(Object.keys(result.unknown.response.body.data).sort(),
            Object.keys(result.known.response.body.data).sort());
          assert.equal(result.unknown.response.body.data.accepted, true);
          assert.equal(result.known.response.body.data.accepted, true);
          const repeatOrder = randomInt(2) === 0 ? ['known', 'unknown'] : ['unknown', 'known'];
          const repeat = {};
          for (const kind of repeatOrder) repeat[kind] = await run(kind, kind === 'known' ? address : missing);
          assert.equal(repeat.known.response.status, 200);
          assert.equal(repeat.unknown.response.status, 200);
          assert.equal(repeat.known.response.body.data.challengeId, result.known.response.body.data.challengeId);
          assert.equal(repeat.unknown.response.body.data.challengeId, result.unknown.response.body.data.challengeId);
          cooldownKnown.push(repeat.known.duration);
          cooldownUnknown.push(repeat.unknown.duration);
          cooldownDifferences.push(repeat.known.duration - repeat.unknown.duration);
        }
        samples[mode] = { unknown: stats(unknown), known: stats(known),
          pairedMedianDifferenceMs: Number(percentile(pairedDifferences, 0.5).toFixed(1)),
          pairedMedian95PctBootstrapIntervalMs: intervals(pairedDifferences) };
      }
      samples.cooldown = { known: stats(cooldownKnown), unknown: stats(cooldownUnknown),
        pairedMedianDifferenceMs: Number(percentile(cooldownDifferences, 0.5).toFixed(1)),
        pairedMedian95PctBootstrapIntervalMs: intervals(cooldownDifferences) };
      const timeoutShiftMs = Number((samples.timeout.known.medianMs - samples.success.known.medianMs).toFixed(1));
      console.log(JSON.stringify({ status: 'AUTH_TIMING_MEASURED', samplesPerMode, samples, timeoutShiftMs }));
      assert.ok(modes.every(mode => Math.abs(samples[mode].pairedMedianDifferenceMs) <= criteria.maxPairedMedianDifferenceMs));
      assert.ok(Math.abs(samples.cooldown.pairedMedianDifferenceMs) <= criteria.maxPairedMedianDifferenceMs);
      assert.ok(Math.abs(timeoutShiftMs) <= criteria.maxKnownTimeoutShiftMs);
      passGroup('AUTH_RECOVERY_HTTP_TIMING_CRITERIA');
      const ip = '10.40.0.1';
      for (let i = 0; i < 20; i++) {
        const response = await req('POST', '/api/auth/password/forgot',
          { email: `rate.missing.${i}.${tag}@travelgo.test` }, undefined, ip);
        assert.equal(response.status, 200);
      }
      const overLimit = await req('POST', '/api/auth/password/forgot',
        { email: `rate.missing.over.${tag}@travelgo.test` }, undefined, ip);
      assert.equal(overLimit.status, 429);
      assert.equal(overLimit.body.error?.code || overLimit.body.code, 'AUTH_OTP_RATE_LIMIT');
      const rateInspector = new Client({ host: 'postgres', port: 5432, database: 'hugo_2148_mutable_vps_demo',
        user: 'vps_demo_migrator', password: migratorPass });
      await rateInspector.connect();
      try {
        const ratePeak = await rateInspector.query('SELECT max(event_count) AS maximum FROM auth_otp_rate_limits');
        assert.equal(Number(ratePeak.rows[0].maximum), 20);
        let challengeId = unverifiedReg.body.data.challengeId;
        for (let issued = 2; issued <= 5; issued++) {
          await rateInspector.query("UPDATE auth_otp_challenges SET last_sent_at=now()-interval '61 seconds' WHERE id=$1", [challengeId]);
          const next = await req('POST', '/api/auth/otp/resend',
            { challengeId, purpose: 'registration' }, undefined, `10.41.0.${issued}`);
          assert.equal(next.status, 200);
          challengeId = next.body.data.challengeId;
        }
        await rateInspector.query("UPDATE auth_otp_challenges SET last_sent_at=now()-interval '61 seconds' WHERE id=$1", [challengeId]);
        const exhausted = await req('POST', '/api/auth/otp/resend',
          { challengeId, purpose: 'registration' }, undefined, '10.41.0.6');
        assert.equal(exhausted.status, 429);
        assert.equal(exhausted.body.error?.code || exhausted.body.code, 'AUTH_OTP_RATE_LIMIT');
        const emailPeak = await rateInspector.query('SELECT count(*)::int AS count FROM auth_otp_rate_limits WHERE event_count=5');
        assert.ok(Number(emailPeak.rows[0].count) >= 1);
        const other = await req('POST', '/api/auth/register',
          { fullName: 'Independent Synthetic User', email: `separate.${tag}@travelgo.test`, password: pass },
          undefined, '10.41.1.1');
        assert.equal(other.status, 201);
      } finally {
        await rateInspector.end();
      }
      passGroup('AUTH_RESET_IP_RATE_20_DURABLE');
      passGroup('AUTH_EMAIL_ISSUE_RATE_5_ACCOUNT_ISOLATION');
      const queueDb = new Client({ host: 'postgres', port: 5432, database: 'hugo_2148_mutable_vps_demo',
        user: 'vps_demo_migrator', password: migratorPass });
      await queueDb.connect();
      const pauseFile = path.join(process.env.AUTHC_TEST_OUTBOX, '.pause');
      const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
      const state = async id => (await queueDb.query(
        'SELECT state,attempts,code_ciphertext FROM auth_recovery_jobs WHERE id=$1', [id])).rows[0];
      const waitState = async (id, match) => {
        for (let n = 0; n < 120; n++) {
          const row = await state(id);
          if (match(row)) return row;
          await sleep(100);
        }
        throw Error('AUTH_QUEUE_TEST_STATE_TIMEOUT');
      };
      const pause = async () => { writeFileSync(pauseFile, 'paused'); await sleep(400); };
      const resume = () => { if (existsSync(pauseFile)) unlinkSync(pauseFile); };
      try {
        await pause();
        await queueDb.query("UPDATE auth_recovery_worker_state SET heartbeat_at=now()-interval '2 minutes'");
        const downKnown = await req('POST', '/api/auth/password/forgot', { email: wrongEmail }, undefined, '10.42.0.1');
        const downUnknown = await req('POST', '/api/auth/password/forgot',
          { email: `down.missing.${tag}@travelgo.test` }, undefined, '10.42.0.2');
        assert.equal(downKnown.status, 503);
        assert.equal(downUnknown.status, 503);
        assert.deepEqual(Object.keys(downKnown.body).sort(), Object.keys(downUnknown.body).sort());
        resume();
        for (let n = 0; n < 40; n++) {
          if (Number((await queueDb.query("SELECT count(*)::int n FROM auth_recovery_worker_state WHERE heartbeat_at>now()-interval '10 seconds'")).rows[0].n) === 1) break;
          await sleep(100);
        }
        passGroup('AUTH_WORKER_UNAVAILABLE_GENERIC_FAIL_CLOSED');

        await pause();
        await queueDb.query('UPDATE auth_recovery_worker_state SET heartbeat_at=now()');
        await queueDb.query(`INSERT INTO auth_recovery_jobs(id,email,email_hmac)
          SELECT gen_random_uuid(),'pressure.'||g||'@travelgo.test',decode(repeat('00',32),'hex')
          FROM generate_series(1,1000) g`);
        const pressureKnown = await req('POST', '/api/auth/password/forgot', { email: wrongEmail }, undefined, '10.42.0.3');
        const pressureUnknown = await req('POST', '/api/auth/password/forgot',
          { email: `pressure.missing.${tag}@travelgo.test` }, undefined, '10.42.0.4');
        assert.equal(pressureKnown.status, 503);
        assert.equal(pressureUnknown.status, 503);
        assert.deepEqual(Object.keys(pressureKnown.body).sort(), Object.keys(pressureUnknown.body).sort());
        await queueDb.query("DELETE FROM auth_recovery_jobs WHERE email LIKE 'pressure.%@travelgo.test'");
        passGroup('AUTH_QUEUE_BOUNDED_PRESSURE_GENERIC');

        const [duplicateA, duplicateB] = await Promise.all([
          req('POST', '/api/auth/password/forgot', { email: wrongEmail }, undefined, '10.42.0.5'),
          req('POST', '/api/auth/password/forgot', { email: wrongEmail }, undefined, '10.42.0.6'),
        ]);
        assert.equal(duplicateA.status, 200);
        assert.equal(duplicateB.status, 200);
        assert.equal(duplicateA.body.data.challengeId, duplicateB.body.data.challengeId);
        assert.equal(Number((await queueDb.query('SELECT count(*)::int n FROM auth_recovery_jobs WHERE id=$1',
          [duplicateA.body.data.challengeId])).rows[0].n), 1);
        const unknownJob = await req('POST', '/api/auth/password/forgot',
          { email: `duplicate.missing.${tag}@travelgo.test` }, undefined, '10.42.0.7');
        assert.equal(unknownJob.status, 200);
        const realResend = await req('POST', '/api/auth/otp/resend',
          { challengeId: duplicateA.body.data.challengeId, purpose: 'password_reset' }, undefined, '10.42.0.8');
        const fakeResend = await req('POST', '/api/auth/otp/resend',
          { challengeId: unknownJob.body.data.challengeId, purpose: 'password_reset' }, undefined, '10.42.0.9');
        assert.equal(realResend.status, 400);
        assert.equal(fakeResend.status, 400);
        assert.deepEqual(realResend.body, fakeResend.body);
        resume();
        const duplicateCode = await waitForRecoveryCode(wrongEmail);
        assert.equal((await req('POST', '/api/auth/password/reset/verify',
          { challengeId: duplicateA.body.data.challengeId, code: duplicateCode }, undefined, '10.42.0.5')).status, 200);
        await waitState(unknownJob.body.data.challengeId, row => row?.state === 'DONE');
        assert.equal(Number((await queueDb.query('SELECT count(*)::int n FROM auth_otp_challenges WHERE id=$1',
          [unknownJob.body.data.challengeId])).rows[0].n), 0);
        passGroup('AUTH_QUEUE_CONCURRENT_DUPLICATE_SINGLE_CHALLENGE');

        const suspendedEmail = `suspended.queue.${tag}@travelgo.test`;
        const suspended = await registerVerifyLogin(suspendedEmail, 'Synthetic Suspended User', '10.42.1.1');
        await pause();
        await queueDb.query('UPDATE auth_recovery_worker_state SET heartbeat_at=now()');
        const suspendedJob = await req('POST', '/api/auth/password/forgot', { email: suspendedEmail }, undefined, '10.42.1.2');
        assert.equal(suspendedJob.status, 200);
        await queueDb.query("UPDATE web_account_security SET status='SUSPENDED' WHERE user_id=$1", [suspended.user.id]);
        resume();
        await waitState(suspendedJob.body.data.challengeId, row => row?.state === 'DONE');
        assert.equal(Number((await queueDb.query('SELECT count(*)::int n FROM auth_otp_challenges WHERE id=$1',
          [suspendedJob.body.data.challengeId])).rows[0].n), 0);
        passGroup('AUTH_QUEUE_SUSPENSION_RECHECK_NO_MAIL');

        const expiredEmail = `expired.queue.${tag}@travelgo.test`;
        await registerVerifyLogin(expiredEmail, 'Synthetic Expired Queue User', '10.42.2.1');
        await pause();
        await queueDb.query('UPDATE auth_recovery_worker_state SET heartbeat_at=now()');
        const expiredJob = await req('POST', '/api/auth/password/forgot', { email: expiredEmail }, undefined, '10.42.2.2');
        assert.equal(expiredJob.status, 200);
        await queueDb.query("UPDATE auth_recovery_jobs SET expires_at=now()-interval '1 second' WHERE id=$1",
          [expiredJob.body.data.challengeId]);
        resume();
        await waitState(expiredJob.body.data.challengeId, row => row?.state === 'EXPIRED');
        assert.equal(Number((await queueDb.query('SELECT count(*)::int n FROM auth_otp_challenges WHERE id=$1',
          [expiredJob.body.data.challengeId])).rows[0].n), 0);
        passGroup('AUTH_QUEUE_JOB_EXPIRY_NO_MAIL');

        const leaseEmail = `lease.queue.${tag}@travelgo.test`;
        await registerVerifyLogin(leaseEmail, 'Synthetic Lease User', '10.42.3.1');
        await pause();
        await queueDb.query('UPDATE auth_recovery_worker_state SET heartbeat_at=now()');
        const leaseJob = await req('POST', '/api/auth/password/forgot', { email: leaseEmail }, undefined, '10.42.3.2');
        assert.equal(leaseJob.status, 200);
        await queueDb.query(`UPDATE auth_recovery_jobs SET state='LEASED',attempts=1,
          lease_token=gen_random_uuid(),lease_until=now()-interval '1 second' WHERE id=$1`, [leaseJob.body.data.challengeId]);
        resume();
        await waitForRecoveryCode(leaseEmail);
        const recoveredLease = await waitState(leaseJob.body.data.challengeId, row => row?.state === 'DONE');
        assert.equal(Number(recoveredLease.attempts), 2);
        assert.equal(Number((await queueDb.query('SELECT count(*)::int n FROM auth_otp_challenges WHERE id=$1',
          [leaseJob.body.data.challengeId])).rows[0].n), 1);
        passGroup('AUTH_QUEUE_EXPIRED_LEASE_RECOVERY');

        const retrySuspendedEmail = `timing.1.suspended.retry.${tag}@travelgo.test`;
        const retrySuspended = await registerVerifyLogin(retrySuspendedEmail, 'Synthetic Retry Suspended User', '10.42.3.3');
        const retrySuspendedJob = await req('POST', '/api/auth/password/forgot',
          { email: retrySuspendedEmail }, undefined, '10.42.3.4');
        assert.equal(retrySuspendedJob.status, 200);
        await waitState(retrySuspendedJob.body.data.challengeId, row => row?.state === 'PENDING' && Number(row.attempts) === 1);
        await pause();
        await queueDb.query("UPDATE web_account_security SET status='SUSPENDED' WHERE user_id=$1", [retrySuspended.user.id]);
        await queueDb.query('UPDATE auth_recovery_jobs SET next_attempt_at=now() WHERE id=$1',
          [retrySuspendedJob.body.data.challengeId]);
        resume();
        const retiredRetry = await waitState(retrySuspendedJob.body.data.challengeId, row => row?.state === 'DONE');
        assert.equal(retiredRetry.code_ciphertext, null);
        assert.equal(Number((await queueDb.query('SELECT count(*)::int n FROM auth_otp_challenges WHERE id=$1 AND revoked_at IS NOT NULL',
          [retrySuspendedJob.body.data.challengeId])).rows[0].n), 1);
        passGroup('AUTH_QUEUE_RETRY_SUSPENSION_RECHECK');

        const failedEmail = `timing.1.retry.${tag}@travelgo.test`;
        await registerVerifyLogin(failedEmail, 'Synthetic Retry User', '10.42.4.1');
        const failedJob = await req('POST', '/api/auth/password/forgot', { email: failedEmail }, undefined, '10.42.4.2');
        assert.equal(failedJob.status, 200);
        for (let attempt = 1; attempt <= 3; attempt++) {
          await waitState(failedJob.body.data.challengeId, row => Number(row?.attempts) === attempt &&
            row.state === (attempt === 3 ? 'FAILED' : 'PENDING'));
          if (attempt < 3) await queueDb.query('UPDATE auth_recovery_jobs SET next_attempt_at=now() WHERE id=$1',
            [failedJob.body.data.challengeId]);
        }
        const failedRow = await state(failedJob.body.data.challengeId);
        assert.equal(failedRow.code_ciphertext, null);
        assert.equal(Number((await queueDb.query('SELECT count(*)::int n FROM auth_otp_challenges WHERE id=$1',
          [failedJob.body.data.challengeId])).rows[0].n), 1);
        passGroup('AUTH_QUEUE_BOUNDED_RETRY_SAME_OTP');

        const retentionJob = await req('POST', '/api/auth/password/forgot',
          { email: `retention.missing.${tag}@travelgo.test` }, undefined, '10.42.5.1');
        assert.equal(retentionJob.status, 200);
        await waitState(retentionJob.body.data.challengeId, row => row?.state === 'DONE');
        await queueDb.query("UPDATE auth_recovery_jobs SET finished_at=now()-interval '25 hours' WHERE id=$1",
          [retentionJob.body.data.challengeId]);
        await waitState(retentionJob.body.data.challengeId, row => row === undefined);
        passGroup('AUTH_QUEUE_TERMINAL_RETENTION');

        await pause();
        await queueDb.query('UPDATE auth_recovery_worker_state SET heartbeat_at=now()');
        await queueDb.query('ALTER TABLE auth_recovery_jobs RENAME TO auth_recovery_jobs_unavailable');
        const dbDownKnown = await req('POST', '/api/auth/password/forgot', { email: wrongEmail }, undefined, '10.42.6.1');
        const dbDownUnknown = await req('POST', '/api/auth/password/forgot',
          { email: `db.missing.${tag}@travelgo.test` }, undefined, '10.42.6.2');
        assert.equal(dbDownKnown.status, 503);
        assert.equal(dbDownUnknown.status, 503);
        assert.deepEqual(Object.keys(dbDownKnown.body).sort(), Object.keys(dbDownUnknown.body).sort());
        passGroup('AUTH_QUEUE_DATABASE_UNAVAILABLE_GENERIC_FAIL_CLOSED');
      } finally {
        resume();
        await queueDb.end();
      }
      return;
    }

    // Group 3: Deferred permission rejection, SMTP failure rollback, revoke/expire, wrong-email, concurrent accept & invited_by verification
    for (const defPerm of ['MANAGE_TRAVEL_KNOWLEDGE', 'VIEW_AUDIT_LOGS']) {
      const defRes = await req('POST', '/api/admin-team/invitations', { email: adminEmail, permissions: [defPerm] }, ownerAuth.token);
      assert.equal(defRes.status, 400);
      assert.equal(defRes.body.error?.code || defRes.body.code, 'ADMIN_PERMISSION_DEFERRED');
    }

    // Mail delivery failure revokes pending invitation automatically
    failNextInviteMail = true;
    const mailFailRes = await req('POST', '/api/admin-team/invitations', { email: adminEmail, permissions: ['VIEW_ANALYTICS'] }, ownerAuth.token);
    assert.equal(mailFailRes.status, 503);

    // Owner creates then revokes invitation -> revoked token rejected
    const revCreate = await req('POST', '/api/admin-team/invitations', { email: adminEmail, permissions: ['VIEW_ANALYTICS'] }, ownerAuth.token);
    assert.equal(revCreate.status, 200);
    const revokedToken = inviteInbox.get(adminEmail);
    assert.equal((await req('POST', `/api/admin-team/invitations/${revCreate.body.data.id}/revoke`, {}, ownerAuth.token)).status, 200);
    assert.equal((await req('POST', '/api/admin-team/invitations/accept', { token: revokedToken }, adminCand.token)).status, 400);

    // Expired invitation rejected
    const expCreate = await req('POST', '/api/admin-team/invitations', { email: adminEmail, permissions: ['VIEW_ANALYTICS'] }, ownerAuth.token);
    assert.equal(expCreate.status, 200);
    const expiredToken = inviteInbox.get(adminEmail);
    const migClient = new Client({ host: 'postgres', port: 5432, database: 'hugo_2148_mutable_vps_demo', user: 'vps_demo_migrator', password: migratorPass });
    await migClient.connect();
    await migClient.query("UPDATE public.admin_invitations SET expires_at=now()-interval '1 minute' WHERE id=$1 AND revoked_at IS NULL", [expCreate.body.data.id]);
    const expiredRow = (await migClient.query('SELECT expires_at < now() expired, revoked_at FROM public.admin_invitations WHERE id=$1', [expCreate.body.data.id])).rows[0];
    assert.equal(expiredRow.expired, true);
    assert.equal(expiredRow.revoked_at, null);
    await migClient.end();
    assert.equal((await req('POST', '/api/admin-team/invitations/accept', { token: expiredToken }, adminCand.token)).status, 400);
    // Expiry was tested while unrevoked; retire it via the owner API before issuing another.
    assert.equal((await req('POST', `/api/admin-team/invitations/${expCreate.body.data.id}/revoke`, {}, ownerAuth.token)).status, 200);

    // Active invitation -> wrong email rejected, concurrent 2x accept grants ADMIN once + sets granted_by, replay rejected
    const invActive = await req('POST', '/api/admin-team/invitations', { email: adminEmail, permissions: ['VIEW_ANALYTICS'] }, ownerAuth.token);
    assert.equal(invActive.status, 200);
    const activeInviteToken = inviteInbox.get(adminEmail);
    assert.equal((await req('POST', '/api/admin-team/invitations/accept', { token: activeInviteToken }, wrongUser.token)).status, 403);

    const [acc1, acc2] = await Promise.all([
      req('POST', '/api/admin-team/invitations/accept', { token: activeInviteToken }, adminCand.token),
      req('POST', '/api/admin-team/invitations/accept', { token: activeInviteToken }, adminCand.token),
    ]);
    assert.equal([acc1.status, acc2.status].filter(s => s === 200).length, 1);
    assert.equal([acc1.status, acc2.status].filter(s => s === 400).length, 1);
    assert.equal((await req('POST', '/api/admin-team/invitations/accept', { token: activeInviteToken }, adminCand.token)).status, 401);
    assert.equal((await req('GET', '/api/auth/me', undefined, adminCand.token)).status, 401);

    const [permRows] = await sequelize.query('SELECT permission, granted_by FROM admin_permissions WHERE user_id=$1', { bind: [adminCand.user.id] });
    assert.equal(permRows.length, 1);
    assert.equal(permRows[0].granted_by, ownerAuth.user.id);
    passGroup('3_INVITATION_LIFECYCLE_CONCURRENCY_AND_GRANTED_BY');

    // Group 4: Positive & Negative HTTP Enforcement Across ALL 8 Operative Permissions + 2 Deferred / Owner / Role Boundaries
    let admSession = await loginWithOtp(adminEmail, '10.20.0.8');
    assert.ok(admSession.user.roles.includes('ADMIN'));
    assert.equal((await req('POST', '/api/admin-team/invitations/accept', { token: activeInviteToken }, admSession.token)).status, 400);

    // With only VIEW_ANALYTICS: dashboard 200, all other 7 operative surfaces 403
    assert.equal((await req('GET', '/api/admin/dashboard', undefined, admSession.token)).status, 200);
    assert.equal((await req('GET', '/api/stats/dashboard', undefined, admSession.token)).status, 200);
    for (const deniedPath of [
      '/api/admin/users',
      '/api/admin/partner-applications',
      '/api/admin/promotions',
      '/api/admin/hotels',
      '/api/admin/bookings',
      '/api/reviews/moderation-queue',
      '/api/admin/places',
      '/api/admin/cms/sections',
    ]) {
      assert.equal((await req('GET', deniedPath, undefined, admSession.token)).status, 403, `Expected 403 on ${deniedPath}`);
    }

    // Grant all 8 operative permissions -> old session immediately 401, new session passes all 8 operative surfaces!
    const all8 = [
      'MANAGE_CUSTOMERS',
      'MANAGE_PARTNERS',
      'MANAGE_HOTELS',
      'APPROVE_HOTELS',
      'MANAGE_BOOKINGS',
      'MANAGE_REVIEWS',
      'MANAGE_WEBSITE_CONTENT',
      'VIEW_ANALYTICS',
    ];
    const updAll8 = await req('PATCH', `/api/admin-team/members/${adminCand.user.id}/permissions`, { permissions: all8 }, ownerAuth.token);
    assert.equal(updAll8.status, 200);
    const persistedPermissions = async () => {
      const [rows] = await sequelize.query('SELECT permission FROM admin_permissions WHERE user_id=$1 ORDER BY permission', { bind: [adminCand.user.id] });
      return rows.map(row => row.permission);
    };
    assert.deepEqual(await persistedPermissions(), [...all8].sort());
    assert.equal((await req('PATCH', `/api/admin-team/members/${adminCand.user.id}/permissions`,
      { permissions: ['VIEW_ANALYTICS', 'MANAGE_TRAVEL_KNOWLEDGE'] }, ownerAuth.token)).status, 400);
    assert.deepEqual(await persistedPermissions(), [...all8].sort());
    assert.equal((await req('PATCH', `/api/admin-team/members/${ownerAuth.user.id}/permissions`,
      { permissions: all8 }, ownerAuth.token)).status, 403);
    assert.equal((await req('GET', '/api/admin/dashboard', undefined, admSession.token)).status, 401);

    admSession = await loginWithOtp(adminEmail, '10.20.0.9');
    for (const okPath of [
      '/api/admin/dashboard',
      '/api/stats/dashboard',
      '/api/admin/users',
      '/api/admin/partner-applications',
      '/api/admin/businesses',
      '/api/admin/promotions',
      '/api/admin/hotels',
      '/api/admin/bookings',
      '/api/bookings',
      '/api/admin/places',
      '/api/admin/tours',
      '/api/admin/blogs',
      '/api/admin/cms/sections',
    ]) {
      assert.equal((await req('GET', okPath, undefined, admSession.token)).status, 200, `Expected 200 on ${okPath}`);
    }
    // An enabled review workflow must succeed, not merely avoid a forbidden response.
    const revQueue = await req('GET', '/api/reviews/moderation-queue', undefined, admSession.token);
    assert.equal(revQueue.status, 200);

    // Deferred / SUPER_ADMIN / Owner boundaries still strictly 403/400 even with all 8 operative permissions!
    for (const superOnly of [
      '/api/admin/travel-knowledge',
      '/api/admin/travel-web',
      '/api/admin/language-lexicon',
      '/api/admin-team',
      '/api/admin-team/audit',
    ]) {
      assert.equal((await req('GET', superOnly, undefined, admSession.token)).status, 403, `Expected 403 on ${superOnly}`);
    }
    assert.equal((await req('POST', '/api/admin-team/invitations', { email: wrongEmail, permissions: ['VIEW_ANALYTICS'] }, admSession.token)).status, 403);
    assert.equal((await req('PATCH', `/api/admin/users/${ownerAuth.user.id}/status`, { status: 'SUSPENDED', reason: 'Try suspend owner', version: 1 }, admSession.token)).status, 403);
    assert.equal((await req('PATCH', `/api/admin/users/${wrongUser.user.id}/roles`, { roles: ['CUSTOMER', 'SUPER_ADMIN'], reason: 'Try grant super', version: 1 }, admSession.token)).status, 400);
    assert.equal((await req('GET', '/api/admin/users', undefined, wrongUser.token)).status, 403);
    passGroup('4_ALL_8_OPERATIVE_VS_DEFERRED_AND_OWNER_GUARDS');
    if (process.env.AUTHC_TARGET_GROUP4_ONLY === 'true') {
      console.log(JSON.stringify({ status: 'GROUP4_PASS', passedCount: summary.passedGroups.length, groups: summary.passedGroups }));
      return;
    }

    // Group 5: Partner + Hotel + Trip + Booking (`booking_status_history`) runtime operations & ADMIN revocation preserving PARTNER/CUSTOMER
    const appSub = await req(
      'POST',
      '/api/partner-applications',
      {
        representativeName: 'Partner Rep',
        businessName: 'HuGo Synthetic Hotel Group',
        businessType: 'HOTEL',
        email: partnerAdminEmail,
        phone: '0901234567',
        address: '12 Trần Phú, Hải Châu',
        city: 'Đà Nẵng',
        latitude: 16.0678,
        longitude: 108.2208,
      },
      partnerAdminCand.token
    );
    assert.equal(appSub.status, 201);
    const appDecide = await req(
      'PATCH',
      `/api/admin/partners/${appSub.body.data.id}/approval`,
      { status: 'APPROVED', reason: 'Verified synthetic partner' },
      admSession.token
    );
    assert.equal(appDecide.status, 200);
    const businessId = appDecide.body.data.business.id;

    // Invite this PARTNER to also become ADMIN, accept, then revoke ADMIN -> must preserve ['CUSTOMER', 'PARTNER']!
    const pInv = await req('POST', '/api/admin-team/invitations', { email: partnerAdminEmail, permissions: ['VIEW_ANALYTICS'] }, ownerAuth.token);
    assert.equal(pInv.status, 200);
    let pSession = await loginWithOtp(partnerAdminEmail, '10.20.0.10');
    assert.ok(pSession.user.roles.includes('PARTNER'));
    assert.equal((await req('POST', '/api/admin-team/invitations/accept', { token: inviteInbox.get(partnerAdminEmail) }, pSession.token)).status, 200);
    pSession = await loginWithOtp(partnerAdminEmail, '10.20.0.11');
    assert.ok(pSession.user.roles.includes('ADMIN') && pSession.user.roles.includes('PARTNER'));

    // Partner creates a Hotel draft (`places`, `hotel_profiles`, `hotel_addresses`)
    const hotelCreate = await req(
      'POST',
      '/api/partner/hotels',
      {
        businessId,
        profile: {
          name: 'Synthetic Riverside Hotel',
          summary: 'Khách sạn thử nghiệm cô lập.',
          description: 'Mô tả chi tiết khách sạn thử nghiệm cô lập trên hồ sơ mutable VPS.',
          accommodationType: 'hotel',
          amenities: ['wifi'],
          checkInTime: '14:00',
          checkOutTime: '12:00',
          services: ['Lễ tân 24h'],
          policies: { children: 'Nhận trẻ em', pets: 'Không thú cưng', smoking: 'Không hút thuốc', general: 'Giữ yên tĩnh' },
        },
        address: {
          houseNumber: '12',
          streetName: 'Trần Phú',
          wardOrCommune: 'Hải Châu 1',
          provinceOrCity: 'Đà Nẵng',
          source: 'Synthetic partner fixture',
          latitude: 16.0678,
          longitude: 108.2208,
        },
      },
      pSession.token
    );
    assert.equal(hotelCreate.status, 200);
    const placeId = hotelCreate.body.data.identity.id;

    const hotelPath = `/api/partner/hotels/${placeId}`;
    let hotel = hotelCreate.body.data;
    const mutateHotel = async (method, route, body, token = pSession.token) => {
      const revision = hotel.authority.contentVersion + hotel.authority.commercialVersion;
      const result = await req(method, route, body, token, '10.20.0.11', { 'if-match': String(revision) });
      assert.equal(result.status, 200, `Hotel operation ${method} ${route}: ${result.status} ${result.body.code ?? ''}`);
      hotel = result.body.data;
      return hotel;
    };
    const profile = { ...hotel.identity, ...hotel.profile, name: 'Synthetic Riverside Edited', accommodationType: 'hotel' };
    const editProfile = Object.fromEntries(['name','summary','description','accommodationType','amenities','checkInTime','checkOutTime','services','policies'].map(k => [k, profile[k]]));
    editProfile.checkInTime = String(profile.checkInTime).slice(0, 5);
    editProfile.checkOutTime = String(profile.checkOutTime).slice(0, 5);
    await mutateHotel('PUT', `${hotelPath}/profile`, editProfile);
    const assertUnpublished = async () => {
      const result = await req('GET', `/api/hotels/${placeId}`);
      assert.equal(result.status, 409);
      assert.equal(result.body.code, 'HOTEL_NOT_PUBLISHED');
    };
    await assertUnpublished();
    await mutateHotel('POST', `${hotelPath}/rooms`, {
      name:'Synthetic Double',description:'Isolated room fixture',areaM2:32,bedrooms:1,bathrooms:1,
      beds:[{type:'DOUBLE',quantity:1}],extraBedAvailable:false,maxOccupancy:3,maxAdults:2,maxChildren:1,
      view:'UNKNOWN',balcony:false,hasWindow:true,kitchen:false,privateBathroom:true,amenities:['WIFI'],status:'ACTIVE',
    });
    const sharpModule = await import('sharp');
    const png = await sharpModule.default({create:{width:64,height:48,channels:3,background:'#173451'}}).png().toBuffer();
    const upload = await fetch(baseUrl + hotelPath + '/media?rights=OWNED&altText=Synthetic', {
      method:'POST',signal:AbortSignal.timeout(20000),headers:{authorization:`Bearer ${pSession.token}`,
        'content-type':'application/octet-stream','if-match':String(hotel.authority.contentVersion+hotel.authority.commercialVersion)},body:png,
    });
    assert.equal(upload.status,200);
    hotel=(await upload.json()).data;
    await mutateHotel('POST',`/api/admin/hotels/${placeId}/media/${hotel.media[0].id}/review`,{decision:'APPROVED',reason:'Synthetic image rights verified'},admSession.token);
    await mutateHotel('POST',`${hotelPath}/submit`,{});
    await assertUnpublished();
    await mutateHotel('POST',`/api/admin/hotels/${placeId}/moderate`,{decision:'REJECTED',reason:'Synthetic rejection boundary'},admSession.token);
    await assertUnpublished();
    await mutateHotel('POST',`${hotelPath}/submit`,{});
    await mutateHotel('POST',`/api/admin/hotels/${placeId}/moderate`,{decision:'APPROVED',reason:'Synthetic complete publication'},admSession.token);
    assert.equal((await req('GET',`/api/hotels/${placeId}`)).status,200);
    await mutateHotel('POST',`/api/admin/hotels/${placeId}/moderate`,{decision:'SUSPENDED',reason:'Synthetic unpublication'},admSession.token);
    await assertUnpublished();
    await mutateHotel('POST',`/api/admin/hotels/${placeId}/moderate`,{decision:'APPROVED',reason:'Synthetic republish'},admSession.token);
    passGroup('HOTEL_HTTP_EDIT_SUBMIT_REJECT_APPROVE_PUBLICATION');

    // Customer saves a Trip (`trip_sessions`)
    const tripCreate = await req(
      'POST',
      '/api/trips',
      { itinerary: {
        id:'synthetic-local',title:'Synthetic trip',departureCity:'Ha Noi',destinationCity:'Da Nang',
        startDate:'2028-02-28',endDate:'2028-02-28',daysCount:1,nightsCount:0,
        costBasis:'GROUP_VND_V1',costAssumptions:['Synthetic group estimate'],transportation:'motorbike',pacing:'balanced',
        adults:2,children:0,preferences:[],totalBudgetUserVND:1000,totalEstimatedCostVND:100,
        selectedPlaceIds:[],costDifferenceVND:900,budgetStatus:'within_budget',budgetAdvice:'Estimate only',summary:'Synthetic trip',
        days:[{dayNumber:1,date:'2028-02-28',themeTitle:'Day one',centroid:{latitude:16,longitude:108},
          lodgingNights:0,lodgingEstimatedCostVND:0,dayEstimatedCostVND:100,
          activities:[{id:'custom-1',timeSlot:'morning',title:'Walk',description:'Personal estimate',category:'sightseeing',
            durationMinutes:60,estimatedCostVND:100,latitude:16,longitude:108}]}],
      } },
      wrongUser.token
    );
    assert.ok([200, 201].includes(tripCreate.status), `Trip status=${tripCreate.status}`);
    const tripId=tripCreate.body.data.id;
    assert.equal((await req('PUT',`/api/trips/${tripId}`,{name:'Synthetic updated'},wrongUser.token)).status,200);
    assert.equal((await req('GET',`/api/trips/${tripId}`,undefined,wrongUser.token)).body.data.title,'Synthetic updated');
    assert.equal((await req('PUT',`/api/trips/${tripId}`,{name:'Wrong owner'},pSession.token)).status,404);
    passGroup('TRIP_HTTP_CREATE_UPDATE_REOPEN_OWNERSHIP');

    const banner=await req('POST','/api/admin/cms/banners',{title:'Synthetic draft'},admSession.token);
    assert.equal(banner.status,200);
    const bannerId=banner.body.data.id;
    assert.equal((await req('PUT',`/api/admin/cms/banners/${bannerId}`,{version:1,title:'Unauthorized'},wrongUser.token)).status,403);
    assert.equal((await req('PUT',`/api/admin/cms/banners/${bannerId}`,{version:1,title:'Synthetic updated'},admSession.token)).status,200);
    assert.equal((await req('GET',`/api/admin/cms/banners/${bannerId}`,undefined,admSession.token)).body.data.title,'Synthetic updated');
    passGroup('CMS_HTTP_MUTATION_AND_DENIAL');

    // Approve place via MANAGE_WEBSITE_CONTENT + create & transition a classic Booking (`bookings` + `booking_status_history`)
    const migApprove = new Client({ host: 'postgres', port: 5432, database: 'hugo_2148_mutable_vps_demo', user: 'vps_demo_migrator', password: migratorPass });
    await migApprove.connect();
    const classicPlaceId = randomUUID();
    await migApprove.query(
      "INSERT INTO public.places(id,business_id,name,slug,category,summary,description,city,province,address,latitude,longitude,price_from,status,hero_image) VALUES($1,$2,'Nhà hàng Sông Hàn',$3,'restaurant','Tóm tắt','Mô tả nhà hàng','Đà Nẵng','Đà Nẵng','Bạch Đằng',16.06,108.22,250000,'APPROVED','')",
      [classicPlaceId, businessId, `nha-hang-song-han-${classicPlaceId}`]
    );
    await migApprove.end();

    const bkCreate = await req(
      'POST',
      '/api/bookings',
      {
        serviceType: 'restaurant',
        serviceId: classicPlaceId,
        bookingDate: '2026-12-20',
        adultsCount: 2,
        childrenCount: 0,
        customerPhone: '0909123456',
      },
      wrongUser.token
    );
    assert.equal(bkCreate.status, 201);
    const bookingId = bkCreate.body.data.id;
    const bookingCode = bkCreate.body.data.bookingCode;
    assert.equal((await req('GET', `/api/bookings/${bookingCode}`, undefined, admSession.token)).status, 200);
    const bkConfirm = await req('PATCH', `/api/bookings/${bookingId}/status`, { status: 'CONFIRMED', reason: 'Delegated admin confirm' }, admSession.token);
    assert.equal(bkConfirm.status, 200);
    const bkComplete = await req('PATCH', `/api/bookings/${bookingId}/status`, { status: 'COMPLETED', reason: 'Synthetic completed service' }, admSession.token);
    assert.equal(bkComplete.status, 200);
    const reviewCreate = await req('POST', `/api/places/${classicPlaceId}/reviews`,
      { bookingId, rating: 5, comment: 'Synthetic verified visit', analysisConsent: 'DECLINED' }, wrongUser.token);
    assert.equal(reviewCreate.status, 201);
    assert.equal(reviewCreate.body.data.verificationStatus, 'VERIFIED');
    const reviewId = reviewCreate.body.data.id;
    assert.equal((await req('PATCH', `/api/reviews/${reviewId}/moderation`,
      { status: 'HIDDEN', reason: 'Synthetic moderation' }, wrongUser.token)).status, 403);
    const reviewHide = await req('PATCH', `/api/reviews/${reviewId}/moderation`,
      { status: 'HIDDEN', reason: 'Synthetic moderation' }, admSession.token);
    assert.equal(reviewHide.status, 200);
    assert.equal(reviewHide.body.data.moderationStatus, 'HIDDEN');
    const reviewPublish = await req('PATCH', `/api/reviews/${reviewId}/moderation`,
      { status: 'PUBLISHED' }, admSession.token);
    assert.equal(reviewPublish.status, 200);
    assert.equal(reviewPublish.body.data.moderationStatus, 'PUBLISHED');
    const [reviewRow] = await sequelize.query('SELECT verification_status,moderation_status FROM reviews WHERE id=$1', { bind: [reviewId] });
    assert.equal(reviewRow[0].verification_status, 'VERIFIED');
    assert.equal(reviewRow[0].moderation_status, 'PUBLISHED');
    passGroup('REVIEW_VERIFIED_CREATE_HIDE_REPUBLISH_DENIAL');

    // Revoke ADMIN from partnerAdminCand -> ADMIN removed, session invalidated, CUSTOMER + PARTNER preserved!
    assert.equal((await req('POST', `/api/admin-team/members/${partnerAdminCand.user.id}/revoke`, {}, ownerAuth.token)).status, 200);
    assert.equal((await req('GET', '/api/auth/me', undefined, pSession.token)).status, 401);
    const pAfterRevoke = await loginWithOtp(partnerAdminEmail, '10.20.0.12');
    assert.deepEqual([...pAfterRevoke.user.roles].sort(), ['CUSTOMER', 'PARTNER']);
    assert.equal((await req('GET', `/api/partner/hotels/${placeId}`, undefined, pAfterRevoke.token)).status, 200);
    assert.equal((await req('GET', '/api/admin/dashboard', undefined, pAfterRevoke.token)).status, 403);

    // Verify audit logs omit OTPs, invite tokens, and passwords
    const auditRes = await req('GET', '/api/admin-team/audit', undefined, ownerAuth.token);
    assert.equal(auditRes.status, 200);
    const auditJson = JSON.stringify(auditRes.body.data);
    assert.equal(auditJson.includes(activeInviteToken), false);
    assert.equal(auditJson.includes(pass), false);
    passGroup('5_PARTNER_HOTEL_TRIP_BOOKING_AND_ROLE_PRESERVING_REVOKE');

    const unknownReset = await req('POST', '/api/auth/password/forgot', { email: 'unknown@demo.invalid' }, undefined, '10.20.0.20');
    const knownReset = await req('POST', '/api/auth/password/forgot', { email: wrongEmail }, undefined, '10.20.0.21');
    assert.equal(unknownReset.status, 200);
    assert.equal(knownReset.status, 200);
    assert.deepEqual(Object.keys(unknownReset.body.data).sort(), Object.keys(knownReset.body.data).sort());
    assert.equal(unknownReset.body.data.accepted, true);
    assert.equal(knownReset.body.data.accepted, true);
    const resetCode = await waitForRecoveryCode(wrongEmail);
    assert.match(resetCode, /^\d{6}$/);
    const resetVerify = await req('POST', '/api/auth/password/reset/verify',
      { challengeId: knownReset.body.data.challengeId, code: resetCode }, undefined, '10.20.0.21');
    assert.equal(resetVerify.status, 200);
    const resetBody = { ...resetVerify.body.data, newPassword: `${pass}9` };
    assert.equal((await req('POST', '/api/auth/password/reset', resetBody, undefined, '10.20.0.21')).status, 200);
    assert.equal((await req('POST', '/api/auth/password/reset', resetBody, undefined, '10.20.0.21')).status, 400);
    assert.equal((await req('GET', '/api/auth/me', undefined, wrongUser.token)).status, 401);
    const newPasswordLogin = await req('POST', '/api/auth/login',
      { email: wrongEmail, password: `${pass}9` }, undefined, '10.20.0.22');
    assert.equal(newPasswordLogin.status, 200);
    assert.equal((await req('POST', '/api/auth/login/verify',
      { challengeId: newPasswordLogin.body.data.challengeId, code: otpInbox.get(`${wrongEmail}:login`) },
      undefined, '10.20.0.22')).status, 200);
    passGroup('AUTH_RESET_REPLAY_SESSION_AND_GENERIC_RESPONSE');

    failNextOtpMail = true;
    const failedMailLogin = await req('POST', '/api/auth/login',
      { email: ownerEmail, password: pass }, undefined, '10.20.0.23');
    assert.equal(failedMailLogin.status, 503);
    assert.equal(failedMailLogin.body.code, 'AUTH_MAIL_UNAVAILABLE');
    const recoveredOwner = await loginWithOtp(ownerEmail, '10.20.0.24');
    assert.ok(recoveredOwner.user.roles.includes('SUPER_ADMIN'));
    passGroup('AUTH_OTP_MAIL_TIMEOUT_RECOVERY');

    const raceEmail = `race.syn.${tag}@travelgo.test`;
    const raceReg = await req('POST', '/api/auth/register',
      { fullName: 'Synthetic Race User', email: raceEmail, password: pass }, undefined, '10.20.0.25');
    assert.equal(raceReg.status, 201);
    const raceCode = otpInbox.get(`${raceEmail}:registration`);
    const authClock = new Client({ host: 'postgres', port: 5432, database: 'hugo_2148_mutable_vps_demo', user: 'vps_demo_migrator', password: migratorPass });
    await authClock.connect();
    try {
      await authClock.query("UPDATE auth_otp_challenges SET created_at=now()-interval '2 minutes' WHERE id=$1", [raceReg.body.data.challengeId]);
      const [verifyRace, resendRace] = await Promise.all([
        req('POST', '/api/auth/register/verify', { challengeId: raceReg.body.data.challengeId, code: raceCode }, undefined, '10.20.0.25'),
        req('POST', '/api/auth/otp/resend', { challengeId: raceReg.body.data.challengeId, purpose: 'registration' }, undefined, '10.20.0.26'),
      ]);
      assert.equal([verifyRace, resendRace].filter(result => result.status === 200).length, 1);
      assert.ok([verifyRace.status, resendRace.status].every(status => [200, 400].includes(status)));
      passGroup('AUTH_VERIFY_RESEND_SINGLE_WINNER');

      const expiryEmail = `expiry.syn.${tag}@travelgo.test`;
      await registerVerifyLogin(expiryEmail, 'Synthetic Expiry User', '10.20.0.27');
      const expiryLogin = await req('POST', '/api/auth/login',
        { email: expiryEmail, password: pass }, undefined, '10.20.0.28');
      assert.equal(expiryLogin.status, 200);
      await authClock.query("UPDATE auth_otp_challenges SET expires_at=now()-interval '1 second' WHERE id=$1", [expiryLogin.body.data.challengeId]);
      assert.equal((await req('POST', '/api/auth/login/verify',
        { challengeId: expiryLogin.body.data.challengeId, code: otpInbox.get(`${expiryEmail}:login`) },
        undefined, '10.20.0.28')).status, 400);
      passGroup('AUTH_EXPIRED_LOGIN_CHALLENGE_REJECTED');
    } finally {
      await authClock.end();
    }

    const missingEmail = `missing.syn.${tag}@travelgo.test`;
    for (let attempt = 0; attempt < 10; attempt++) {
      assert.equal((await req('POST', '/api/auth/login',
        { email: missingEmail, password: pass }, undefined, '10.20.0.29')).status, 401);
    }
    assert.equal((await req('POST', '/api/auth/login',
      { email: missingEmail, password: pass }, undefined, '10.20.0.29')).status, 429);
    passGroup('AUTH_EXACT_LOGIN_ATTEMPT_LIMIT_10');

    console.log(JSON.stringify({ status: 'ALL_PASS', passedCount: summary.passedGroups.length, groups: summary.passedGroups }));
    if (browserHold) {
      const fixture = path.join(acceptanceOutbox, 'browser-fixture.json');
      writeFileSync(fixture, JSON.stringify({ ownerEmail, adminEmail, wrongEmail, password: pass }), { mode: 0o600 });
      console.log('AUTHC_BROWSER_READY');
      const done = path.join(acceptanceOutbox, 'browser.done');
      for (let i = 0; i < 1200 && !existsSync(done); i++) await new Promise(resolve => setTimeout(resolve, 500));
      if (!existsSync(done)) throw Error('AUTHC_BROWSER_HOLD_TIMEOUT');
    }
  } finally {
    server.close();
    await sequelize.close();
    rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error('AUTHC_NATIVE_MUTABLE_ACCEPTANCE_FAILED:', err?.stack || err?.message || err);
  rmSync(tmp, { recursive: true, force: true });
  process.exit(1);
});
