import { spawn, type SpawnOptions } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Config {
  iso: {
    baseUrl: string;
    filename: string;
    sha256: string;
    signingFingerprint: string;
    keyring: string;
  };
  vm: {
    cpus: number;
    memoryMiB: number;
    diskGiB: number;
    width: number;
    height: number;
  };
}

export interface CliOptions {
  _: string[];
  fresh?: boolean;
  headless?: boolean;
  root?: string;
  profile?: string;
  [key: string]: string | boolean | string[] | undefined;
}

export interface RunOptions extends Omit<SpawnOptions, 'stdio' | 'cwd'> {
  capture?: boolean;
  okCodes?: number[];
  combined?: boolean;
}

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const config = JSON.parse(await readFile(path.join(root, 'config.json'), 'utf8')) as Config;
export const releaseVersion = (JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as { version: string }).version;
export const at = (...parts: string[]): string => path.join(root, ...parts);
export const exists = async (file: string): Promise<boolean> => access(file).then(() => true, () => false);
export async function readJson<T = unknown>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, 'utf8')) as T;
}
export async function json(file: string, data: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`);
  await rename(tmp, file);
}
export function pngDims(buffer: Buffer): [number, number] | null {
  if (buffer.length < 24 || buffer.toString('latin1', 1, 4) !== 'PNG') return null;
  return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
}
export function parseKeyValues(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const match = line.match(/^([A-Z_]+)=(.*)$/);
    if (match) values[match[1] as string] = (match[2] as string).replace(/^"|"$/g, '');
  }
  return values;
}
export async function sha256(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
export function run(command: string, args: string[] = [], options: RunOptions = {}): Promise<string> {
  const { capture = false, okCodes = [0], combined = false, ...spawnOptions } = options;
  return new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit', ...spawnOptions });
    let stdout = '', stderr = '';
    if (capture && child.stdout && child.stderr) {
      child.stdout.on('data', (chunk: Buffer) => { stdout += chunk; });
      child.stderr.on('data', (chunk: Buffer) => { stderr += chunk; });
    }
    child.once('error', reject);
    child.once('close', (code: number | null, signal: string | null) => {
      if (okCodes.includes(code ?? -1)) resolve(stdout + (combined ? stderr : ''));
      else reject(new Error(`${command} failed (${signal ?? code})${stderr ? `:\n${stderr.slice(-5000)}` : ''}`));
    });
  });
}
export function parseArgs(argv: string[]): CliOptions {
  const args: CliOptions = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i] as string;
    if (token === '--') continue;
    if (!token.startsWith('--')) args._.push(token);
    else if (['fresh', 'headless', 'keep', 'yes'].includes(token.slice(2))) args[token.slice(2)] = true;
    else {
      if (!argv[i + 1] || argv[i + 1]?.startsWith('--')) throw new Error(`Missing value for ${token}`);
      args[token.slice(2)] = argv[++i] as string;
    }
  }
  return args;
}
export async function waitFor(probe: () => Promise<unknown> | unknown, { timeout = 60_000, interval = 1000, label = 'condition' }: { timeout?: number; interval?: number; label?: string } = {}): Promise<unknown> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, interval));
  }
  throw new Error(`Timed out waiting for ${label}`);
}
