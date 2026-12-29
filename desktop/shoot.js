import { createHash } from 'node:crypto';
import { differ } from './differ.js';
import { joined, sheetsOf } from './sheets.js';

const LIMIT_MS = 30_000;
const BOTH_MS = 45_000;
const SHEET_MS = 45_000;
const AT_ONCE = 3;
const JOINING_MS = 3_000;
const NO_TIME = 'There was no time left for it. Ask for it again.';
const LOOK_MS = 60;
const BEAT_MS = 16;
const ARRIVING = { times: 2, limit: 2_500 };
const SCROLLED = { times: 1, limit: 1_000 };

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const READY = `new Promise((done) => {
  const root = document.documentElement;
  const look = () => (root.dataset.ready === '1' ? document.fonts.ready.then(() => done()) : setTimeout(look, 50));
  look();
})`;
const HEIGHT = 'Math.ceil(document.body.getBoundingClientRect().bottom + window.scrollY)';
const scrollTo = (y) => `window.scrollTo({ top: ${y}, behavior: 'instant' }), Math.round(window.scrollY)`;

export async function keepAwake(page, over) {
  while (!over() && !page.isDestroyed()) {
    await page.capturePage({ x: 0, y: 0, width: 1, height: 1 }, { stayHidden: true }).catch(() => {});
    await wait(BEAT_MS);
  }
}

const HELD_AT_MS = 1_000;
const HOLD_MS = 250;
const HOLD = `for (const one of document.getAnimations()) if (one.playState !== 'paused' && one.effect?.getComputedTiming().endTime === Infinity) { one.pause(); one.currentTime = ${HELD_AT_MS}; }`;
async function hold(page) {
  try {
    await Promise.race([wait(HOLD_MS), Promise.all(page.mainFrame.framesInSubtree.map((frame) => frame.executeJavaScript(HOLD).catch(() => {})))]);
  } catch {
  }
}

async function settled(page, y, { times, limit }) {
  const until = Date.now() + limit;
  let last = '';
  let same = 0;
  for (;;) {
    const top = await page.executeJavaScript(scrollTo(y));
    await hold(page);
    const image = await page.capturePage(undefined, { stayHidden: true });
    const now = `${top} ${createHash('sha1').update(image.toBitmap()).digest('hex')}`;
    same = now === last ? same + 1 : 0;
    last = now;
    if (same >= times || Date.now() > until) return { top, image };
    await wait(LOOK_MS);
  }
}

let drawing = 0;
const waiting = [];

export async function inTurn(run) {
  if (drawing < AT_ONCE) drawing++;
  else await new Promise((resolve) => waiting.push(resolve));
  try {
    return await run();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else drawing--;
  }
}

async function draw(hiddenWindow, origin, { path, width, from, piece, pieces, apart }, limit = LIMIT_MS, signal = undefined) {
  const win = hiddenWindow({ width, height: piece, apart });
  const page = win.webContents;
  let over = false;
  let timer;
  const late = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('The design took too long to draw.'), { late: true })), limit);
    signal?.addEventListener('abort', () => reject(new Error('It is not needed any more.')), { once: true });
  });
  const take = async () => {
    await win.loadURL(`${origin}${path}`);
    keepAwake(page, () => over);
    page.debugger.attach('1.3');
    await page.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height: piece, deviceScaleFactor: 1, mobile: false });
    await page.debugger.sendCommand('Emulation.setScrollbarsHidden', { hidden: true });
    await page.executeJavaScript(READY);
    const error = await page.executeJavaScript("document.documentElement.dataset.error || ''");
    const first = error ? null : await settled(page, from, ARRIVING);
    const height = await page.executeJavaScript(HEIGHT);
    if (error) return { error, height, pictures: [] };
    const pictures = [];
    for (let y = from; y < height && pictures.length < pieces; y += piece) {
      const { top, image: whole } = y === from ? first : await settled(page, y, SCROLLED);
      const seen = whole.getSize().width === width ? whole : whole.resize({ width });
      pictures.push(seen.crop({ x: 0, y: y - top, width, height: Math.min(piece, height - y) }));
    }
    return { height, pictures };
  };
  try {
    return await Promise.race([take(), late]);
  } finally {
    over = true;
    clearTimeout(timer);
    if (!win.isDestroyed()) win.destroy();
  }
}

const encoded = (picture) => picture.toPNG().toString('base64');
const sized = (picture, scale) => (scale === 1 ? picture : picture.resize({ width: Math.round(picture.getSize().width * scale), quality: 'best' }));

const alone = new Set();
async function drawApart(run) {
  const apart = [...Array(AT_ONCE).keys()].find((n) => !alone.has(n));
  alone.add(apart);
  try {
    return await run(apart);
  } finally {
    alone.delete(apart);
  }
}

export async function shootPage(hiddenWindow, origin, { separate, ...what }) {
  const { pictures, ...rest } = await inTurn(() => (separate ? drawApart((apart) => draw(hiddenWindow, origin, { ...what, apart })) : draw(hiddenWindow, origin, what)));
  return { ...rest, images: pictures.map(encoded) };
}

export const sheetUntil = () => Date.now() + SHEET_MS;

export async function inTime(sheet, { shots }, until) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ heights: shots.map(() => 0), errors: shots.map(() => NO_TIME), images: [], places: [] }), until + JOINING_MS - Date.now());
  });
  try {
    return await Promise.race([sheet, late]);
  } finally {
    clearTimeout(timer);
  }
}

export async function sheetPages(hiddenWindow, origin, { shots, piece, until = sheetUntil() }, pictureOf) {
  const all = shots.map(() => ({ height: 0, error: NO_TIME }));
  await Promise.all(shots.map(({ path, width, scale }, n) => inTurn(async () => {
    const left = until - Date.now();
    if (left <= 1000) return;
    const { error, height, pictures: [picture] } = await draw(hiddenWindow, origin, { path, width, from: 0, piece, pieces: 1 }, Math.min(LIMIT_MS, left)).catch((e) => ({ error: e.message, height: 0, pictures: [] }));
    const small = picture && !error ? sized(picture, scale) : null;
    all[n] = { height, error: error || (small ? '' : 'It is empty.'), drawn: small && { n, bits: small.toBitmap(), ...small.getSize() } };
  })));
  const drawn = all.map((a) => a.drawn).filter(Boolean);
  const sheets = sheetsOf(drawn);
  return {
    heights: all.map((a) => a.height),
    errors: all.map((a) => a.error),
    images: sheets.map((s) => encoded(pictureOf(joined(s, drawn), { width: s.width, height: s.height }))),
    places: sheets.map((s) => s.places.map((p) => drawn[p.i].n)),
  };
}

export async function comparePages(hiddenWindow, origin, { design, app, width, from, piece }, pictureOf) {
  const at = { width, from, piece, pieces: 1 };
  let until = 0;
  const stop = new AbortController();
  const side = async (path) => {
    stop.signal.throwIfAborted();
    until ||= Date.now() + BOTH_MS;
    try {
      return await drawApart((apart) => draw(hiddenWindow, origin, { ...at, path, apart }, Math.min(LIMIT_MS, until - Date.now()), stop.signal));
    } catch (e) {
      if (e.late) return { error: 'It took too long to draw. Its code may never stop.' };
      throw e;
    }
  };
  const first = inTurn(async () => {
    let seen;
    try {
      seen = await side(design);
      return seen;
    } finally {
      if (!seen || seen.error) stop.abort();
    }
  });
  const second = inTurn(async () => side(app));
  second.catch(() => {});
  const one = await first;
  if (one.error) return { error: one.error, of: 'design' };
  const two = await second;
  if (two.error) return { error: two.error, of: 'app' };
  const heights = { design: one.height, app: two.height };
  const height = Math.min(piece, Math.max(one.height, two.height) - from);
  if (height <= 0) return { heights, images: [], share: 0, areas: [] };
  const bits = ({ pictures: [picture] }) => picture?.toBitmap() ?? Buffer.alloc(0);
  const { picture, share, areas } = differ(bits(one), bits(two), { width, height });
  return { heights, images: [one.pictures[0], two.pictures[0], pictureOf(picture, { width, height })].map((p) => (p ? encoded(p) : '')), share, areas };
}
