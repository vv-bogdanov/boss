import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const config = JSON.parse(await readFile(path.join(root, 'config.json'), 'utf8'));
export const at = (...parts) => path.join(root, ...parts);
export const exists = file => access(file).then(() => true, () => false);
export const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
export async function json(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2) + '\n');
  await rename(tmp, file);
}
export async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
export function run(command, args = [], { capture = false, okCodes = [0], combined = false, ...options } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit', ...options });
    let stdout = '', stderr = '';
    if (capture) {
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.stderr.on('data', chunk => { stderr += chunk; });
    }
    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (okCodes.includes(code)) resolve(stdout + (combined ? stderr : ''));
      else reject(new Error(`${command} failed (${signal ?? code})${stderr ? `:\n${stderr.slice(-5000)}` : ''}`));
    });
  });
}
export function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--') continue;
    if (!token.startsWith('--')) args._.push(token);
    else if (['fresh', 'headless', 'unit', 'overlay'].includes(token.slice(2))) args[token.slice(2)] = true;
    else {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`Missing value for ${token}`);
      args[token.slice(2)] = argv[++i];
    }
  }
  return args;
}
export async function waitFor(probe, { timeout = 60_000, interval = 1000, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, interval));
  }
  throw new Error(`Timed out waiting for ${label}`);
}
