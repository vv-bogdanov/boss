import net from 'node:net';
import { readFile } from 'node:fs/promises';
import { waitFor } from './common.mjs';

export class Qmp {
  constructor(socket) {
    this.socket = socket;
    this.pending = new Map();
    this.sequence = 0;
    this.buffer = '';
    socket.on('data', data => this.receive(data));
    socket.on('error', error => this.fail(error));
    socket.on('close', () => this.fail(new Error('QMP disconnected')));
  }
  receive(data) {
    this.buffer += data;
    let end;
    while ((end = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, end).trim();
      this.buffer = this.buffer.slice(end + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { this.fail(new Error('Invalid QMP JSON')); continue; }
      if (msg.QMP) this.greeting = msg.QMP;
      const entry = this.pending.get(msg.id);
      if (entry) {
        clearTimeout(entry.timer);
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(`${msg.error.class}: ${msg.error.desc}`));
        else entry.resolve(msg.return);
      }
    }
  }
  fail(error) {
    for (const entry of this.pending.values()) { clearTimeout(entry.timer); entry.reject(error); }
    this.pending.clear();
    this.disconnected = true;
  }
  static async connect(filename) {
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
  command(execute, args = {}) {
    if (this.disconnected) return Promise.reject(new Error('QMP is not connected'));
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`QMP ${execute} timed out`)); }, 15_000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.write(JSON.stringify({ execute, arguments: args, id }) + '\r\n');
    });
  }
  close() { this.socket.destroy(); }
  async screenshot(filename) {
    await this.command('screendump', { filename, format: 'png' });
    const bytes = await readFile(filename);
    return { filename, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  async click(x, y, width, height) {
    await this.command('input-send-event', { events: [
      { type: 'abs', data: { axis: 'x', value: Math.round(x * 32767 / width) } },
      { type: 'abs', data: { axis: 'y', value: Math.round(y * 32767 / height) } },
      { type: 'btn', data: { button: 'left', down: true } },
    ] });
    await new Promise(resolve => setTimeout(resolve, 60));
    await this.command('input-send-event', { events: [{ type: 'btn', data: { button: 'left', down: false } }] });
  }
  key(keys) { return this.command('human-monitor-command', { 'command-line': `sendkey ${keys} 20` }); }
  async type(text) {
    for (const char of text) {
      await this.key(keyFor(char));
      await new Promise(resolve => setTimeout(resolve, 35));
    }
  }
}

export function keyFor(char) {
  if (/^[a-z0-9]$/.test(char)) return char;
  if (/^[A-Z]$/.test(char)) return `shift-${char.toLowerCase()}`;
  const keys = { ' ': 'spc', '\n': 'ret', '\t': 'tab', '.': 'dot', ',': 'comma', '/': 'slash', '-': 'minus', '_': 'shift-minus', '=': 'equal', '+': 'shift-equal', ':': 'shift-semicolon', ';': 'semicolon', "'": 'apostrophe', '"': 'shift-apostrophe', '\\': 'backslash', '|': 'shift-backslash', '(': 'shift-9', ')': 'shift-0', '[': 'bracket_left', ']': 'bracket_right', '{': 'shift-bracket_left', '}': 'shift-bracket_right', '<': 'shift-comma', '>': 'shift-dot', '!': 'shift-1', '@': 'shift-2', '#': 'shift-3', '$': 'shift-4', '%': 'shift-5', '^': 'shift-6', '&': 'shift-7', '*': 'shift-8', '?': 'shift-slash', '~': 'shift-grave_accent' };
  if (!keys[char]) throw new Error(`Unsupported test keyboard character: ${JSON.stringify(char)}`);
  return keys[char];
}
