import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEYS } from '../desktop/keys.js';
import { isNewer } from '../desktop/update.js';
import { VERSIONS } from '../site/changelog/versions.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPOT = '<!-- changes -->';
export const FILES = ['package.json', 'package-lock.json', 'desktop/package.json', 'desktop/package-lock.json'];
export const PREVIEW = '.flipbook/app/config.json';

const read = (root, file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const filled = ({ about, date, groups }) => Boolean(about?.trim() && date?.trim() && groups?.length && groups.every((g) => g.items.length && g.items.every((x) => x.trim())));

export function notesFor(id, template, versions = VERSIONS) {
  const entry = versions.find((v) => v.id === id);
  if (!entry) throw new Error(`site/changelog/versions.ts has no entry for ${id}.`);
  if (!template.includes(SPOT)) throw new Error(`.github/release-notes.md has no ${SPOT} line.`);
  const changes = [`## What’s new in ${id}`, entry.about, ...entry.groups.flatMap((g) => [`### ${g.title}`, g.items.map((x) => `- ${x}`).join('\n')])].join('\n\n');
  return template.replace(SPOT, () => changes);
}

export function needKeys(keys = KEYS) {
  if (!keys.main || !keys.backup || keys.main === keys.backup) throw new Error('desktop/keys.js has no keys, so this version could never be updated. Run npm run sign -- keys and commit it first.');
}

export function setVersion(id, { root = ROOT, versions = VERSIONS } = {}) {
  const now = read(root, 'package.json').version;
  if (!/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(id ?? '')) throw new Error('Give the version as three numbers, such as 0.2.0.');
  if (!isNewer(id, now)) throw new Error(`${id} is not newer than ${now}.`);
  const [newest] = versions;
  if (newest?.id !== id) throw new Error(`Write what changed first: ${id} must be the first entry in site/changelog/versions.ts.`);
  if (!filled(newest)) throw new Error(`The entry for ${id} in site/changelog/versions.ts needs a date, a line about it and what changed.`);
  for (const file of FILES) {
    const about = read(root, file);
    about.version = id;
    if (about.packages) about.packages[''].version = id;
    fs.writeFileSync(path.join(root, file), `${JSON.stringify(about, null, 2)}\n`);
  }
  const preview = read(root, PREVIEW);
  preview.define['import.meta.env.FLIPBOOK_VERSION'] = id;
  fs.writeFileSync(path.join(root, PREVIEW), `${JSON.stringify(preview, null, 2)}\n`);
  return now;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [ask] = process.argv.slice(2);
  try {
    if (ask === '--notes') process.stdout.write(notesFor(read(ROOT, 'package.json').version, fs.readFileSync(path.join(ROOT, '.github/release-notes.md'), 'utf8')));
    else if (ask === '--keys') needKeys();
    else console.log(`Flipbook is now ${ask}, was ${setVersion(ask)}. Merge this into main, then push the tag v${ask} on that commit. GitHub builds the installers and drafts the release.`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
