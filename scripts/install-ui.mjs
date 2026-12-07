import path from 'node:path';
import { config, json, run, waitFor } from './common.mjs';
import { Qmp } from './qmp.mjs';

export function parseTsv(tsv) {
  return tsv.split('\n').slice(1).map(line => line.split('\t')).filter(row => row.length >= 12 && row[11].trim()).map(row => ({ text: row.slice(11).join('\t').trim(), x: Number(row[6]), y: Number(row[7]), width: Number(row[8]), height: Number(row[9]), confidence: Number(row[10]) }));
}
export async function screen(qmp, directory) {
  const picture = await qmp.screenshot(path.join(directory, 'screen.png'));
  const tsv = await run('tesseract', [picture.filename, 'stdout', '-l', 'eng', 'tsv'], { capture: true });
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

export async function autoInstall(directory, state) {
  throw new Error('Calamares automation is being implemented; manual VM mode is available.');
}
