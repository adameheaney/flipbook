import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as S from './store.js';
import { allDirections, cleanLink } from './directions/flavors.js';
import { recordedTexts } from './history/history.js';

export const BOARD_FILE = 'board.json';
export const BOARD_DIR = 'board';
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const SETTLED_MS = 60 * 60 * 1000;
export const IMAGE_TOO_BIG = 'A mood board image is at most 5 MB: larger ones are more than an agent can open. Save a smaller copy and pin that.';

const IMAGE_NAME = /^[A-Za-z0-9][\w.-]{0,119}\.(png|jpe?g|webp|gif|svg)$/i;
const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const DIRECTION_TYPES = ['flavor', 'library', 'reference', 'pattern'];
const TITLE_MAX = 120;
const NOTE_MAX = 1000;
const SOURCE_MAX = 60;

const file = () => path.join(S.getRoot(), BOARD_FILE);
const dir = () => path.join(S.getRoot(), BOARD_DIR);
const oneLine = (text, max) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const slug = (text, max = 36) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
const imageName = (name) => (typeof name === 'string' && IMAGE_NAME.test(name.trim()) ? name.trim() : '');
const hostOf = (link) => {
  try {
    return new URL(link).host.replace(/^www\./, '');
  } catch {
    return '';
  }
};

function rawBoard() {
  const text = S.readText(file());
  if (text === null || !text.trim()) return { pins: [], data: {} };
  const data = S.readJson(file(), null);
  if (!data || typeof data !== 'object' || !Array.isArray(data.pins)) return { pins: [], data: {}, broken: true };
  return { pins: data.pins, data };
}

function clean(raw) {
  const directions = allDirections();
  const taken = new Set();
  for (const p of raw) if (p && typeof p === 'object' && typeof p.id === 'string' && ID.test(p.id)) taken.add(p.id);
  const seen = new Set();
  const pins = [];
  const problems = [];
  raw.forEach((p, index) => {
    const n = index + 1;
    if (!p || typeof p !== 'object' || Array.isArray(p)) return problems.push(`Entry ${n} is not an object.`);
    const note = oneLine(p.note, NOTE_MAX);
    let pin;
    if (typeof p.pick === 'string' && p.pick.trim()) {
      const pick = p.pick.trim();
      const hit = directions.find((d) => d.id === pick);
      const title = hit?.name || oneLine(p.title, TITLE_MAX);
      if (!title) return problems.push(`Entry ${n} picks ${JSON.stringify(pick)}, which is not one of the ideas Flipbook knows, and has no title.`);
      if (!hit) problems.push(`Entry ${n} picks ${JSON.stringify(pick)}, which is not one of the ideas Flipbook knows.`);
      pin = { kind: 'pick', pick, type: hit?.type || (DIRECTION_TYPES.includes(p.type) ? p.type : 'flavor'), title, line: hit?.line || '', note, ...(hit ? {} : { missing: true }) };
    } else {
      const image = imageName(p.image);
      if (p.image && !image) problems.push(`Entry ${n}'s image ${JSON.stringify(p.image)} is not the name of a png, jpg, jpeg, webp, gif or svg file in ${BOARD_DIR}/.`);
      const link = cleanLink(p.link) || '';
      if (p.link && !link) problems.push(`Entry ${n}'s link is not an http or https address under 300 characters.`);
      const title = oneLine(p.title, TITLE_MAX) || (image ? image.replace(/\.[a-z]+$/i, '') : '') || hostOf(link);
      if (!title) return problems.push(`Entry ${n} has no title, image or link.`);
      const there = Boolean(image) && fs.existsSync(path.join(dir(), image));
      if (image && !there) problems.push(`Entry ${n}'s image ${image} is not in ${BOARD_DIR}/.`);
      pin = { kind: 'find', title, note, link, image, source: oneLine(p.source, SOURCE_MAX), ...(image && !there ? { imageMissing: true } : {}) };
    }
    let id = typeof p.id === 'string' && ID.test(p.id) && !seen.has(p.id) ? p.id : '';
    if (!id) {
      const base = slug(pin.kind === 'pick' ? pin.pick : pin.title) || 'pin';
      id = base;
      for (let k = 2; seen.has(id) || taken.has(id); k++) id = `${base}-${k}`;
    }
    seen.add(id);
    pins.push({ id, index, ...pin });
  });
  return { pins, problems };
}

const shown = ({ index: _index, ...pin }) => pin;
const BROKEN = `${BOARD_FILE} is not {"pins": [...]}, so no pin was read.`;

export function readBoard() {
  const raw = rawBoard();
  if (raw.broken) return { pins: [], problems: [BROKEN], broken: true };
  const { pins, problems } = clean(raw.pins);
  return { pins: pins.map(shown), problems };
}

export function boardSummary() {
  const { pins, problems } = readBoard();
  return { pins: pins.length, images: pins.filter((p) => p.image && !p.imageMissing).length, problems };
}

function writeBoard(data, pins) {
  if (pins.length || Object.keys(data).some((key) => key !== 'pins')) return S.writeJson(file(), { ...data, pins });
  fs.rmSync(file(), { force: true });
  S.forget(file());
}

function open() {
  const raw = rawBoard();
  if (raw.broken) throw new S.HttpError(409, `${BROKEN} Fix or delete the file, then try again.`);
  const { pins } = clean(raw.pins);
  const next = raw.pins.slice();
  for (const p of pins) if (next[p.index].id !== p.id) next[p.index] = { ...next[p.index], id: p.id };
  return { data: raw.data, pins, next };
}

export function savePin({ id, title, note, link, image, source, pick } = {}) {
  const { data, pins, next } = open();
  const at = id ? pins.find((p) => p.id === id) : null;
  if (id && !at) throw new S.HttpError(404, 'That pin is not on the mood board.');
  const sent = (value) => value !== undefined || !at;
  const entry = {};
  if (at ? at.kind === 'pick' : Boolean(pick)) {
    const pickId = at ? at.pick : String(pick).trim();
    const hit = allDirections().find((d) => d.id === pickId);
    if (!at && !hit) throw new S.HttpError(400, 'That is not one of the ideas Flipbook knows.');
    const same = at ? null : pins.find((p) => p.kind === 'pick' && p.pick === pickId);
    if (same) return shown(same);
    Object.assign(entry, { pick: pickId, type: hit?.type || at.type, title: hit?.name || at.title });
  } else {
    if (sent(title)) {
      entry.title = oneLine(title, TITLE_MAX);
      if (!entry.title) throw new S.HttpError(400, 'A pin needs a title.');
    }
    if (sent(link)) {
      entry.link = cleanLink(link);
      if (entry.link === null) throw new S.HttpError(400, 'A link starts with http:// or https://, and is under 300 characters.');
    }
    if (sent(image)) {
      entry.image = imageName(image);
      if (image && (!entry.image || !fs.existsSync(path.join(dir(), entry.image)))) throw new S.HttpError(400, `That image is not in ${BOARD_DIR}/.`);
    }
    if (sent(source)) entry.source = oneLine(source, SOURCE_MAX);
  }
  if (sent(note)) entry.note = oneLine(note, NOTE_MAX);
  let newId = at?.id;
  if (!newId) {
    const taken = new Set(next.map((p) => p?.id).filter((x) => typeof x === 'string'));
    const base = slug(entry.pick || entry.title) || 'pin';
    newId = base;
    for (let k = 2; taken.has(newId); k++) newId = `${base}-${k}`;
  }
  const merged = { ...(at ? next[at.index] : {}), id: newId, ...entry };
  for (const key of ['link', 'note', 'image', 'source']) if (key in entry && !entry[key]) delete merged[key];
  if (at) next[at.index] = merged;
  else next.push(merged);
  writeBoard(data, next);
  return readBoard().pins.find((p) => p.id === newId);
}

export function removePin(id) {
  const { data, pins, next } = open();
  const at = pins.find((p) => p.id === id);
  if (!at) throw new S.HttpError(404, 'That pin is not on the mood board.');
  writeBoard(data, next.filter((_, i) => i !== at.index));
  return { ok: true };
}

function looksLike(ext, bytes) {
  const starts = (...codes) => codes.every((c, i) => bytes[i] === c);
  if (ext === 'png') return starts(0x89, 0x50, 0x4e, 0x47);
  if (ext === 'jpg' || ext === 'jpeg') return starts(0xff, 0xd8, 0xff);
  if (ext === 'gif') return starts(0x47, 0x49, 0x46, 0x38);
  if (ext === 'webp') return starts(0x52, 0x49, 0x46, 0x46) && bytes.subarray(8, 12).toString('latin1') === 'WEBP';
  return /<svg[\s>]/i.test(bytes.toString('utf8'));
}

export function saveImage(name, bytes) {
  const base = path.basename(String(name || '').replace(/\\/g, '/'));
  const ext = /\.(png|jpe?g|webp|gif|svg)$/i.exec(base)?.[1].toLowerCase();
  if (!ext) throw new S.HttpError(400, 'A mood board image is a png, jpg, webp, gif or svg file.');
  if (!bytes?.length) throw new S.HttpError(400, 'That image is empty.');
  if (bytes.length > IMAGE_MAX_BYTES) throw new S.HttpError(413, IMAGE_TOO_BIG);
  if (!looksLike(ext, bytes)) throw new S.HttpError(400, `That file is not a ${ext} image.`);
  const image = `${slug(base.slice(0, -ext.length - 1), 48) || 'image'}-${crypto.createHash('sha1').update(bytes).digest('hex').slice(0, 8)}.${ext}`;
  const target = path.join(dir(), image);
  if (!fs.existsSync(target)) {
    fs.mkdirSync(dir(), { recursive: true });
    fs.writeFileSync(target, bytes);
  }
  return { image };
}

export async function readImageBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= IMAGE_MAX_BYTES) chunks.push(chunk);
  }
  if (size > IMAGE_MAX_BYTES) throw new S.HttpError(413, IMAGE_TOO_BIG);
  return Buffer.concat(chunks);
}

const IMAGE_ROUTE = '/api/board/image/';

export function serveImage(req, res) {
  const missing = () => {
    res.statusCode = 404;
    res.end();
  };
  let name = '';
  try {
    name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname.slice(IMAGE_ROUTE.length));
  } catch {
    return missing();
  }
  if (!IMAGE_NAME.test(name)) return missing();
  const target = path.join(dir(), name);
  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    return missing();
  }
  if (!stat.isFile()) return missing();
  const etag = `"${stat.size.toString(36)}-${Math.round(stat.mtimeMs).toString(36)}"`;
  res.setHeader('Content-Type', IMAGE_TYPES[name.split('.').pop().toLowerCase()]);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'no-cache');
  if (req.headers['if-none-match'] === etag) {
    res.statusCode = 304;
    return res.end();
  }
  fs.createReadStream(target).on('error', missing).pipe(res);
}

export function unusedImages() {
  let names;
  try {
    names = fs.readdirSync(dir());
  } catch {
    return [];
  }
  if (rawBoard().broken) return [];
  const used = new Set();
  const note = (text) => {
    try {
      for (const p of JSON.parse(text)?.pins || []) if (typeof p?.image === 'string') used.add(p.image.trim().toLowerCase());
    } catch {
    }
  };
  const now = S.readText(file());
  if (now) note(now);
  for (const text of recordedTexts(BOARD_FILE)) note(text);
  const settled = (target) => {
    try {
      return Date.now() - fs.statSync(target).mtimeMs > SETTLED_MS;
    } catch {
      return false;
    }
  };
  return names.filter((n) => IMAGE_NAME.test(n) && !used.has(n.toLowerCase())).map((n) => path.join(dir(), n)).filter(settled);
}
