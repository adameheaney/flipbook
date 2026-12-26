import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { viewOrigin, viewPath } from '../viewAddress.js';
import { inApp } from '../host.js';
import { ITEM_KINDS, kindFromWord, nounOf } from '../kinds.js';

export const flipbookOrigin = () => viewOrigin() || 'http://127.0.0.1:5199';
export const openFlipbook = () => (inApp() ? 'open Flipbook' : `open ${flipbookOrigin()}`);
export const notOpen = () => (inApp() ? 'No Flipbook window is open' : 'Flipbook is not open in a browser');
const shotOf = ({ kind, name, runId, variant, width }) => ['flipbook_screenshot', `kind=${kind === 'page' ? 'scene' : kind}`, ...(kind === 'tokens' ? [] : [`name=${name}`]), ...(runId ? [`runId=${runId}`, `variant=${String(variant || 'a').toLowerCase()}`] : []), ...(width ? [`width=${width}`] : [])].join(' ');
export const viewUrl = (address) => (inApp() ? shotOf(address) : `${flipbookOrigin()}${viewPath(address)}`);

export const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
export const KIND = str('component, scene (stored as "page") or shell', { enum: ['component', 'scene', 'page', 'shell'] });
export const ROUND_KIND = str('component, scene (stored as "page"), shell, or tokens for a tokens round', { enum: ['component', 'scene', 'page', 'shell', 'tokens'] });
export const NAME = str('The item name, PascalCase, as Flipbook shows it (Button, CheckoutPage).');
export const RUN = str('A round id, as flipbook_start_round or flipbook_overview gives it.');
export const VARIANT = str('A variant: a, b, c or d, or a decision option such as 1b.');

export function kindOf(word) {
  const w = String(word || '').trim().toLowerCase();
  if (ITEM_KINDS.includes(w)) return w;
  return kindFromWord(w);
}

export const json = (value) => JSON.stringify(value, null, 1);
export const ok = (value, extra = []) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : json(value) }, ...extra] });
export const fail = (value) => ({ isError: true, ...ok(value) });

export const reloadIt = () => (inApp() ? 'reload Flipbook (Ctrl+R)' : 'reload the Flipbook tab');
export const notDrawing = () => `Nothing draws the designs now: Flipbook does that out of sight${inApp() ? '' : ', in a hidden Edge or Chrome'}, and it is turned off or did not work. The designs are not at fault: do not rewrite them for this. Ask the person to look at "Check designs in the background" in Flipbook's Settings.`;


function readCodeOf(dir) {
  const spec = S.readJson(path.join(dir, 'spec.json'), null);
  return { spec, files: S.readCode(dir) };
}

export const aNounOf = (kind) => `${/^[aeiou]/.test(nounOf(kind)) ? 'an' : 'a'} ${nounOf(kind)}`;

export const folderWord = (dir) => dir.split(path.sep).join('/');
export const fileList = (dir) => Object.keys(readCodeOf(dir).files).concat(fs.existsSync(path.join(dir, 'spec.json')) ? ['spec.json'] : []);

export const kindWord = (kind) => (kind === 'page' ? 'scene' : kind);

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
