// VM screenshot driver for product captures (light/dark themes).
// Usage:
//   node scripts/vm-scenes.ts             installed-system scenes (light+dark)
//   node scripts/vm-scenes.ts live        Live ISO boot + whoami check
// Boots the vm/desktop installed disk (already installed by
// `npm run vm:desktop`), dismisses the first-run welcome via tty3,
// then drives GNOME with QMP keys/clicks and saves PNG scenes to
// $VM_SHOTS_DIR (default /tmp/opencode/scenes). Dev-only tooling,
// never shipped in the ISO. The guest is quit forcibly at the end
// (graceful powerdown is unreliable with modal dialogs open).
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { desktopVm } from './autoinstall.ts';
import { Qmp } from './qmp.ts';
import { launch, profileDirectory } from './vm.ts';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const outDir = process.env.VM_SHOTS_DIR ?? '/tmp/opencode/scenes';
const mode = process.argv[2] ?? 'installed';

async function rightClick(qmp: Qmp, x: number, y: number, width: number, height: number): Promise<void> {
  await qmp.command('input-send-event', { events: [
    { type: 'abs', data: { axis: 'x', value: Math.round(x * 32767 / width) } },
    { type: 'abs', data: { axis: 'y', value: Math.round(y * 32767 / height) } },
    { type: 'btn', data: { button: 'right', down: true } },
  ] });
  await sleep(60);
  await qmp.command('input-send-event', { events: [{ type: 'btn', data: { button: 'right', down: false } }] });
}

// Super+<key> via explicit key down/up events: the human-monitor
// `sendkey meta-r` shorthand does not reach GNOME keybindings
// reliably, while separate meta/key events do (verified in VM).
async function superCombo(qmp: Qmp, key: string): Promise<void> {
  const ev = (data: string, down: boolean) => ({ type: 'key', data: { key: { type: 'qcode', data }, down } });
  await qmp.command('input-send-event', { events: [ev('meta_l', true)] });
  await sleep(120);
  await qmp.command('input-send-event', { events: [ev(key, true)] });
  await sleep(150);
  await qmp.command('input-send-event', { events: [ev(key, false)] });
  await sleep(60);
  await qmp.command('input-send-event', { events: [ev('meta_l', false)] });
}

async function terminalType(qmp: Qmp, command: string): Promise<void> {
  await qmp.key('ctrl-alt-t');
  await sleep(3000);
  await qmp.type(`${command}\n`);
  await sleep(2500);
}

async function killWelcome(qmp: Qmp): Promise<void> {
  await qmp.key('ctrl-alt-f3');
  await sleep(2500);
  await qmp.type('bogdanov\n');
  await sleep(1500);
  await qmp.type('bogdanov\n');
  await sleep(2500);
  await qmp.type('pkill -f initial-setup\n');
  await sleep(2000);
  await qmp.key('ctrl-alt-f2');
  await sleep(3000);
}

type Theme = 'light' | 'dark';

async function captureScenes(qmp: Qmp, theme: Theme): Promise<void> {
  const shot = async (name: string) => { await qmp.screenshot(path.join(outDir, `${theme}-${name}.png`)); };
  // Start menu open (Super toggles ArcMenu).
  await qmp.key('meta_l');
  await sleep(2500);
  await shot('start');
  await qmp.key('meta_l');
  await sleep(1200);
  // Start button local (right-click) menu: the BOSS Start control
  // is the flower icon in the centered dock cluster (~x=520); the
  // pill at bottom-left is the workspace switcher.
  await rightClick(qmp, 520, 776, 1280, 800);
  await sleep(2000);
  await shot('start-local');
  await qmp.key('esc');
  await sleep(1200);
  // Run dialog (Super+R via explicit key events).
  await superCombo(qmp, 'r');
  await sleep(2500);
  await shot('run');
  await qmp.key('esc');
  await sleep(1200);
  // Files via the dock icon (center cluster, folder at ~x=590).
  await qmp.click(590, 776, 1280, 800);
  await sleep(4000);
  await shot('files');
  await qmp.key('alt-f4');
  await sleep(1500);
  // Notification center / calendar (clock click, bottom-right).
  await qmp.click(1225, 776, 1280, 800);
  await sleep(2500);
  await shot('clock');
  await qmp.key('esc');
  await sleep(1000);
}

async function installedScenes(): Promise<void> {
  // Fresh autoinstall: guarantees the disk matches the current ISO
  // (launch() would refuse a stale-ISO state) and leaves the guest
  // booted with the welcome wizard up, ready for captureScenes.
  await desktopVm({ fresh: true });
  await sleep(5000);
  const dir = profileDirectory('desktop');
  const qmp = await Qmp.connect(path.join(dir, 'qmp.sock'));
  try {
    await qmp.screenshot(path.join(outDir, 'welcome.png'));
    await killWelcome(qmp);
    await terminalType(qmp, "gsettings set org.gnome.desktop.interface color-scheme 'prefer-light'");
    await qmp.key('alt-f4');
    await sleep(2000);
    await captureScenes(qmp, 'light');
    await terminalType(qmp, "gsettings set org.gnome.desktop.interface color-scheme 'prefer-dark'");
    await qmp.key('alt-f4');
    await sleep(3000);
    await captureScenes(qmp, 'dark');
  } finally {
    try { await qmp.command('quit'); } catch { /* already gone */ }
    qmp.close();
  }
  console.log('VM-SCENES-DONE');
}

async function liveCheck(): Promise<void> {
  await launch('manual', { withIso: true, fresh: true });
  // GRUB countdown (30s) + kernel/casper boot + session start:
  // 75s lands mid-boot ("Display output is not active"), so wait
  // longer and verify the live user on tty3 (BOSS, empty password)
  // instead of relying on a GUI terminal opening.
  await sleep(140_000);
  const dir = profileDirectory('manual');
  const qmp = await Qmp.connect(path.join(dir, 'qmp.sock'));
  try {
    await qmp.screenshot(path.join(outDir, 'live-desktop.png'));
    await qmp.key('ctrl-alt-f3');
    await sleep(2500);
    await qmp.type('BOSS\n');
    await sleep(1500);
    await qmp.type('\n');
    await sleep(2500);
    await qmp.type('whoami; id -un; echo USER=$USER\n');
    await sleep(2500);
    await qmp.screenshot(path.join(outDir, 'live-whoami.png'));
  } finally {
    try { await qmp.command('quit'); } catch { /* already gone */ }
    qmp.close();
  }
  console.log('VM-LIVE-DONE');
}

await mkdir(outDir, { recursive: true });
if (mode === 'live') await liveCheck();
else await installedScenes();
