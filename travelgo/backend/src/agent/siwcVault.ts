import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const directory = path.resolve(__dirname, '../../../.local/siwc');
const fileFor = (owner: string) => {
  if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(owner)) throw new Error('SIWC_VAULT_OWNER_INVALID');
  return path.join(directory, 'credentials.' + owner.toLowerCase() + '.dpapi');
};
const legacyFile = path.join(directory, 'credentials.dpapi');
const script = path.resolve(__dirname, '../../scripts/siwc-vault.ps1');

function transform(action: 'protect' | 'unprotect', input: string): string {
  if (process.platform !== 'win32') throw new Error('SIWC_VAULT_WINDOWS_REQUIRED');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, action], {
    input, encoding: 'utf8', windowsHide: true, timeout: 10000, maxBuffer: 262144,
  });
  if (result.status !== 0 || result.error || !result.stdout) throw new Error('SIWC_VAULT_UNAVAILABLE');
  return result.stdout;
}

export function readSiwcVault(owner: string): unknown {
  try {
    let sealed: string;
    let legacy = false;
    try { sealed = readFileSync(fileFor(owner), 'utf8'); }
    catch (error: any) {
      if(error?.code !== 'ENOENT') throw error;
      sealed = readFileSync(legacyFile, 'utf8');
      legacy = true;
    }
    const saved = JSON.parse(transform('unprotect', sealed));
    return legacy && saved?.registered?.owner !== owner ? undefined : saved;
  } catch (error: any) {
    if (error?.code === 'ENOENT') return undefined;
    throw new Error('SIWC_VAULT_UNAVAILABLE');
  }
}

export function writeSiwcVault(owner: string, value: unknown): void {
  mkdirSync(directory, { recursive: true });
  const sealed = transform('protect', JSON.stringify(value));
  const temporary = path.join(directory, 'credentials.' + randomUUID() + '.tmp');
  try {
    writeFileSync(temporary, sealed, { flag: 'wx', mode: 0o600 });
    renameSync(temporary, fileFor(owner));
  } finally {
    try { unlinkSync(temporary); } catch {}
  }
}
