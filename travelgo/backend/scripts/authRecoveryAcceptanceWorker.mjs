#!/usr/bin/env node
// Disposable exact25 acceptance only. Never used by the deployment image.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const backendDir = path.resolve(import.meta.dirname, '..');
const outbox = process.env.AUTHC_TEST_OUTBOX;
if (outbox !== '/run/identity/outbox' || process.env.AUTHC_TEST_WORKER !== 'true')
  throw Error('ACCEPTANCE_WORKER_TARGET_REJECTED');
mkdirSync(outbox, { recursive: true });
const { AuthOtpService } = await import(pathToFileURL(path.join(backendDir, 'dist/services/authOtpService.js')).href);
const { assertRecoveryWorkerReady, recoveryWorkerCycle } = await import(
  pathToFileURL(path.join(backendDir, 'dist/services/authRecoveryQueue.js')).href);
AuthOtpService.transport = async (address, purpose, code) => {
  if (purpose !== 'password_reset' || !address.endsWith('@travelgo.test')) throw Error('ACCEPTANCE_MAIL_REJECTED');
  if (address.startsWith('timing.2.')) await new Promise(resolve => setTimeout(resolve, 50));
  if (address.startsWith('timing.1.') || address.startsWith('timing.2.')) throw Error('CONTROLLED_MAIL_FAILURE');
  const filename = createHash('sha256').update(address).digest('hex') + '.txt';
  writeFileSync(path.join(outbox, filename), code, { mode: 0o600 });
};
await assertRecoveryWorkerReady();
const workerId = randomUUID();
while (true) {
  try {
    if (existsSync(path.join(outbox, '.pause'))) {
      await new Promise(resolve => setTimeout(resolve, 200));
      continue;
    }
    const result = await recoveryWorkerCycle(workerId);
    if (result === 'IDLE') await new Promise(resolve => setTimeout(resolve, 200));
  } catch {
    console.error('ACCEPTANCE_WORKER_CYCLE_FAILED');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}
