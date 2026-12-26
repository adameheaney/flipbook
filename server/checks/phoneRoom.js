import path from 'node:path';
import * as S from '../store.js';

const PHONE = 390;
const ENOUGH = 0.6;

export function phoneRoom(widths) {
  const left = widths?.[PHONE];
  return typeof left === 'number' && left > 0 && left < PHONE * ENOUGH ? left : null;
}

const measured = (name) => (S.checksState('shell', name).current ? S.readJson(path.join(S.artifactDir('shell', name), 'spec.json'), null)?.contentWidths : null);

export function crampedOnPhone(run, variants) {
  if (run.approved) return '';
  const found = new Map();
  for (const v of variants) {
    const spec = run.kind === 'page' ? S.readJson(path.join(S.variantDir(run.id, v.id), 'spec.json'), null) : null;
    const shell = spec && S.previewShell({ ...spec, kind: 'page', name: run.name });
    const name = run.kind === 'shell' ? run.name : shell?.name;
    const left = phoneRoom(run.kind === 'shell' ? v.contentWidths : shell && measured(name));
    if (left) found.set(`${name}/${left}`, { name, left, ids: [...(found.get(`${name}/${left}`)?.ids ?? []), v.id] });
  }
  if (!found.size) return '';
  const said = [...found.values()].map(({ name, left, ids }) => `${ids.join(', ')}: on a phone the app shell ${name}, as its own example draws it, leaves a page ${left} of the ${PHONE} pixels across.`).join(' ');
  return `${said} ${run.kind === 'shell'
    ? 'Change it so that a page gets nearly the full width there, such as by moving the navigation above or below the page, unless the product is not for phones.'
    : 'A scene is checked without its shell, so no finding above says it. Unless the person already told you, end your answer with this one question, asked once: will people use this on a phone? If yes, fix the menu first: before you draw or approve another scene, start a round of the shell (flipbook_start_round with kind "shell") that moves its navigation out of the way there. If no, leave it.'}`;
}
