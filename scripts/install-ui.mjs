import path from 'node:path';
import { copyFile, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { config, json, run, waitFor } from './common.mjs';
import { Qmp } from './qmp.mjs';

export function parseTsv(tsv) {
  return tsv.split('\n').slice(1).map(line => line.split('\t')).filter(row => row.length >= 12 && row[11].trim()).map(row => ({ text: row.slice(11).join('\t').trim(), x: Number(row[6]), y: Number(row[7]), width: Number(row[8]), height: Number(row[9]), confidence: Number(row[10]) }));
}
export async function screen(qmp, directory, psm = 3) {
  const picture = await qmp.screenshot(path.join(directory, 'screen.png'));
  const tsv = await run('tesseract', [picture.filename, 'stdout', '-l', 'eng', '--psm', String(psm), 'tsv'], { capture: true });
  const words = parseTsv(tsv);
  const snapshot = { ...picture, words, text: words.map(word => word.text).join(' ') };
  await json(path.join(directory, 'screen.json'), snapshot);
  return snapshot;
}
export function word(snapshot, label, { bottom = false } = {}) {
  const wanted = label.toLowerCase();
  return snapshot.words.find(item => item.text.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '') === wanted && (!bottom || item.y > snapshot.height * 0.65));
}
export async function clickWord(qmp, snapshot, label, options) {
  const found = word(snapshot, label, options);
  if (!found) throw new Error(`Cannot find ${label} on screen: ${snapshot.text}`);
  await qmp.click(found.x + found.width / 2, found.y + found.height / 2, snapshot.width, snapshot.height);
}

const quote = value => `'${value.replaceAll("'", "'\"'\"'")}'`;
export async function checkInstalled(qmp, directory, persistentToken = null) {
  const request = randomUUID();
  const token = persistentToken ?? randomUUID();
  let openedAt = 0;
  await waitFor(async () => {
    const snapshot = await screen(qmp, directory, 6);
    if (snapshot.text.includes(`${config.vm.user}@`) || /Konsole/.test(snapshot.text)) return true;
    if (/remove.*installation.*medium|press.*enter/i.test(snapshot.text)) { await qmp.key('ret'); return false; }
    if (Date.now() - openedAt > 12_000) { await qmp.key('ctrl-alt-t'); openedAt = Date.now(); }
    return false;
  }, { timeout: config.vm.bootTimeoutSeconds * 1000, interval: 3000, label: 'installed Plasma terminal' });
  const marker = `/home/${config.vm.user}/.bogdanov-poc-check`;
  const writeMarker = persistentToken ? '' : `printf '%s %s\\n' ${quote(token)} "$XDG_CURRENT_DESKTOP" > ${quote(marker)}; `;
  const proof = `(echo BOS_CHECK_${request}; findmnt -n -o SOURCE /; cat ${quote(marker)}) > /dev/ttyS0`;
  await qmp.key('ctrl-c'); await qmp.key('ctrl-u');
  await qmp.type(`${writeMarker}printf '%s\\n' ${quote(config.vm.password)} | sudo -S sh -c ${quote(proof)}\n`);
  const output = await waitFor(async () => {
    const serial = await readFile(path.join(directory, 'serial.log'), 'utf8');
    const at = serial.indexOf(`BOS_CHECK_${request}`);
    if (at < 0) return false;
    const result = serial.slice(at).replaceAll('\r', '');
    if (!result.includes(token)) return false;
    if (!/\n\/dev\/vda\d+\n/.test(result) || !result.includes(`${token} KDE`)) throw new Error(`Guest is not installed Plasma on the VM disk: ${result}`);
    return result;
  }, { timeout: 45_000, interval: 1000, label: 'guest disk and persistence proof over serial' });
  await qmp.screenshot(path.join(directory, persistentToken ? 'after-reboot.png' : 'installed-desktop.png'));
  return { token, output };
}

export async function finishInstallation(qmp, directory, state, snapshot) {
  await copyFile(snapshot.filename, path.join(directory, 'finished.png'));
  // Keep the Live filesystem available until shutdown requests removal of the installation medium.
  // The pinned ISO has restartNowMode: user-checked.
  let clickedAt = 0;
  await waitFor(async () => {
    const current = await screen(qmp, directory, 6);
    const cd = (await qmp.command('query-block')).find(block => block.device === 'install-cd');
    if (/remove.*installation.*medium/i.test(current.text) || !cd?.inserted || cd.tray_open) return true;
    if (/All done/i.test(current.text) && Date.now() - clickedAt > 3000) {
      await clickWord(qmp, current, 'Done', { bottom: true }); clickedAt = Date.now();
    }
    return false;
  }, { timeout: 120_000, interval: 2000, label: 'Live shutdown requests ISO removal' });
  const cd = (await qmp.command('query-block')).find(block => block.device === 'install-cd');
  if (cd?.inserted) await qmp.command('eject', { device: 'install-cd', force: true });
  await qmp.key('ret');
  await verifyInstalled(qmp, directory, state);
}

export async function verifyInstalled(qmp, directory, state) {
  state.stage = 'booting-installed';
  await json(path.join(directory, 'state.json'), state);
  const first = await checkInstalled(qmp, directory);
  const blocks = await qmp.command('query-block');
  if (blocks.some(block => block.device === 'install-cd' && block.inserted)) throw new Error('Installation ISO is still inserted');
  const serialFile = path.join(directory, 'serial.log');
  const offset = (await readFile(serialFile, 'utf8')).length;
  await qmp.type('systemctl reboot\n');
  await waitFor(async () => {
    const serial = await readFile(serialFile, 'utf8');
    return /BdsDxe: starting Boot/.test(serial.slice(offset));
  }, { timeout: 120_000, interval: 2000, label: 'installed guest restarts through UEFI' });
  const second = await checkInstalled(qmp, directory, first.token);
  state.stage = 'ready';
  state.readyAt = new Date().toISOString();
  state.proof = { firstBoot: first.output, afterReboot: second.output };
  await json(path.join(directory, 'state.json'), state);
  console.log('VM: installed Plasma on /dev/vda, ISO ejected, data persisted across reboot');
}

export async function autoInstall(directory, state) {
  const qmp = await Qmp.connect(path.join(directory, 'qmp.sock'));
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function stage(name) {
    state.stage = name;
    await json(path.join(directory, 'state.json'), state);
    console.log(`VM: ${name}`);
  }
  async function page(name, pattern, timeout = 60_000, previous = null) {
    const snapshot = await waitFor(async () => {
      const snapshot = await screen(qmp, directory);
      if (/Installation Failed|failed to install/i.test(snapshot.text)) throw new Error(snapshot.text);
      if (pattern.test(snapshot.text)) return snapshot;
      if (previous?.test(snapshot.text)) await next(snapshot);
      return false;
    }, { timeout, interval: 2000, label: name });
    await copyFile(snapshot.filename, path.join(directory, `${name}.png`));
    await stage(name);
    return snapshot;
  }
  // These coordinates are for the pinned ISO's English Calamares, at the declared VM resolution.
  // OCR sometimes omits the Next label; require the expected page before clicking its known button.
  async function next(snapshot) {
    if (snapshot.width !== config.vm.width || snapshot.height !== config.vm.height) throw new Error('Unexpected installer resolution');
    await qmp.click(snapshot.width - 150, snapshot.height - 23, snapshot.width, snapshot.height);
    await pause(1500);
  }
  try {
    const blocks = await qmp.command('query-block');
    const allowed = ['disk.qcow2', 'uefi.fd'].map(name => path.join(directory, name));
    if (!blocks.some(block => block.inserted?.file === allowed[0]) || blocks.some(block => block.inserted && !block.inserted.ro && !allowed.includes(block.inserted.file))) throw new Error('Unexpected writable VM disk');
    await stage('booting-live');
    let grubStarted = false;
    let snapshot = await waitFor(async () => {
      const current = await screen(qmp, directory);
      if (/GNU GRUB/.test(current.text) && !grubStarted) { await qmp.key('ret'); grubStarted = true; }
      return /Try Kubuntu/.test(current.text) && current;
    }, { timeout: config.vm.bootTimeoutSeconds * 1000, interval: 3000, label: 'Live welcome' });
    await pause(1500);
    await clickWord(qmp, await screen(qmp, directory), 'Install');
    snapshot = await page('welcome', /Welcome to the Kubuntu installer/);
    snapshot = await page('location', /Region:/, 60_000, /Welcome to the Kubuntu installer/);
    snapshot = await page('keyboard', /Keyboard model:/, 60_000, /Region:/);
    snapshot = await page('customize', /Installation Mode/, 60_000, /Keyboard model:/);
    snapshot = await page('partitions', /Erase disk/, 60_000, /Installation Mode/);
    if (!/vda/.test(snapshot.text)) throw new Error('Installer does not show the virtual VirtIO disk');
    await clickWord(qmp, snapshot, 'Erase');
    snapshot = await page('partition-plan', /Swap\s*to\s*file/i);
    snapshot = await page('users', /What is your name/, 60_000, /Swap\s*to\s*file/i);
    await qmp.click(290, 52, snapshot.width, snapshot.height);
    for (const value of ['Bogdanov PoC', config.vm.user, 'bogdanov-poc', config.vm.password, config.vm.password]) {
      await qmp.key('ctrl-a'); await qmp.type(value); await qmp.key('tab');
    }
    await qmp.key('spc'); // Test VM only: enable the installer's ordinary automatic login option.
    await pause(2000); // Calamares validates credentials asynchronously.
    snapshot = await page('summary', /overview of what will happen/, 60_000, /What is your name/);
    if (!/\/dev\/vda/.test(snapshot.text)) throw new Error('Unexpected installation target in summary');
    await page('confirmation', /Continue with Installation/, 60_000, /overview of what will happen/);
    await qmp.key('ret');
    snapshot = await page('finished', /All done|Installation complete|successfully installed/i, config.vm.installTimeoutSeconds * 1000);
    // Reboot and installed-system checks follow the ordinary installer completion screen.
    await finishInstallation(qmp, directory, state, snapshot);
  } finally { qmp.close(); }
}
