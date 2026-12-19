import { randomUUID } from 'node:crypto';
import { sequelize } from '../config/database.js';
import { assertRecoveryWorkerReady, recoveryWorkerCycle } from '../services/authRecoveryQueue.js';

const pause = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));

async function main(): Promise<void> {
  if (process.env.AUTH_RECOVERY_WORKER_ENABLED !== 'true') throw Error('AUTH_RECOVERY_WORKER_DISABLED');
  await assertRecoveryWorkerReady();
  const workerId = randomUUID();
  let running = true;
  process.once('SIGINT', () => { running = false; });
  process.once('SIGTERM', () => { running = false; });
  try {
    while (running) {
      try {
        const outcome = await recoveryWorkerCycle(workerId);
        if (outcome === 'IDLE') await pause(1000);
      } catch {
        // Never log email, OTP, ciphertext, SQL bind values or SMTP diagnostics.
        console.error(JSON.stringify({ event: 'AUTH_RECOVERY_WORKER_CYCLE_FAILED' }));
        await pause(5000);
      }
    }
  } finally {
    await sequelize.close();
  }
}

main().catch(() => {
  console.error(JSON.stringify({ event: 'AUTH_RECOVERY_WORKER_NOT_READY' }));
  process.exitCode = 1;
  void sequelize.close();
});
