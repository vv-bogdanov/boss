import net from 'node:net';
import { readFile } from 'node:fs/promises';
import { waitFor } from './common.ts';

interface PendingEntry {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class Qmp {
  socket: net.Socket;
  pending: Map<number, PendingEntry> = new Map();
  sequence = 0;
  buffer = '';
  greeting: unknown;
  disconnected = false;

  constructor(socket: net.Socket) {
    this.socket = socket;
    socket.on('data', (data: Buffer) => this.receive(data));
    socket.on('error', (error: Error) => this.fail(error));
    socket.on('close', () => this.fail(new Error('QMP disconnected')));
  }
  receive(data: Buffer) {
    this.buffer += data.toString();
    for (;;) {
      const end = this.buffer.indexOf('\n');
      if (end < 0) break;
      const line = this.buffer.slice(0, end).trim();
      this.buffer = this.buffer.slice(end + 1);
      if (!line) continue;
      let msg: { QMP?: unknown; id?: number; error?: { class: string; desc: string }; return?: unknown };
      try { msg = JSON.parse(line) as typeof msg; } catch { this.fail(new Error('Invalid QMP JSON')); continue; }
      if (msg.QMP) this.greeting = msg.QMP;
      const entry = msg.id !== undefined ? this.pending.get(msg.id) : undefined;
      if (entry && msg.id !== undefined) {
        clearTimeout(entry.timer);
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(`${msg.error.class}: ${msg.error.desc}`));
        else entry.resolve(msg.return);
      }
    }
  }
  fail(error: Error) {
    for (const entry of this.pending.values()) { clearTimeout(entry.timer); entry.reject(error); }
    this.pending.clear();
    this.disconnected = true;
  }
  static async connect(filename: string): Promise<Qmp> {
    const socket = net.createConnection(filename);
    const qmp = new Qmp(socket);
    try {
      await waitFor(() => {
        if (qmp.disconnected) throw new Error(`Cannot connect to QMP: ${filename}`);
        return qmp.greeting;
      }, { timeout: 5000, interval: 25, label: 'QMP greeting' });
      await qmp.command('qmp_capabilities');
      return qmp;
    } catch (error) { socket.destroy(); throw error; }
  }
  command<T = unknown>(execute: string, args: Record<string, unknown> = {}): Promise<T> {
    if (this.disconnected) return Promise.reject(new Error('QMP is not connected'));
    const id = ++this.sequence;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`QMP ${execute} timed out`)); }, 15_000);
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
      this.socket.write(`${JSON.stringify({ execute, arguments: args, id })}\r\n`);
    });
  }
  close() { this.socket.destroy(); }
  async screenshot(filename: string): Promise<{ filename: string; width: number; height: number }> {
    await this.command('screendump', { filename, format: 'png' });
    const bytes = await readFile(filename);
    return { filename, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  async click(x: number, y: number, width: number, height: number): Promise<void> {
    await this.command('input-send-event', { events: [
      { type: 'abs', data: { axis: 'x', value: Math.round(x * 32767 / width) } },
      { type: 'abs', data: { axis: 'y', value: Math.round(y * 32767 / height) } },
      { type: 'btn', data: { button: 'left', down: true } },
    ] });
    await new Promise(resolve => setTimeout(resolve, 60));
    await this.command('input-send-event', { events: [{ type: 'btn', data: { button: 'left', down: false } }] });
  }
  async key(keys: string): Promise<void> {
    await this.command('human-monitor-command', { 'command-line': `sendkey ${keys} 20` });
    await new Promise(resolve => setTimeout(resolve, 35));
  }
  async type(text: string): Promise<void> {
    for (const char of text) await this.key(keyFor(char));
  }
}

export function keyFor(char: string): string {
  if (/^[a-z0-9]$/.test(char)) return char;
  if (/^[A-Z]$/.test(char)) return `shift-${char.toLowerCase()}`;
  const keys: Record<string, string> = { ' ': 'spc', '\n': 'ret', '\t': 'tab', '.': 'dot', ',': 'comma', '/': 'slash', '-': 'minus', '_': 'shift-minus', '=': 'equal', '+': 'shift-equal', ':': 'shift-semicolon', ';': 'semicolon', "'": 'apostrophe', '"': 'shift-apostrophe', '\\': 'backslash', '|': 'shift-backslash', '(': 'shift-9', ')': 'shift-0', '[': 'bracket_left', ']': 'bracket_right', '{': 'shift-bracket_left', '}': 'shift-bracket_right', '<': 'shift-comma', '>': 'shift-dot', '!': 'shift-1', '@': 'shift-2', '#': 'shift-3', '$': 'shift-4', '%': 'shift-5', '^': 'shift-6', '&': 'shift-7', '*': 'shift-8', '?': 'shift-slash', '~': 'shift-grave_accent' };
  if (!keys[char]) throw new Error(`Unsupported test keyboard character: ${JSON.stringify(char)}`);
  return keys[char] as string;
}
