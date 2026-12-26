import { createHash } from 'node:crypto';
import { differ } from './differ.js';

const LIMIT_MS = 30_000;
const BOTH_MS = 45_000;
const LOOK_MS = 120;
const ARRIVING = { times: 3, limit: 2_500 };
const SCROLLED = { times: 1, limit: 1_000 };

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const READY = `new Promise((done) => {
  const root = document.documentElement;
  const look = () => (root.dataset.ready === '1' ? document.fonts.ready.then(() => setTimeout(done, 150)) : setTimeout(look, 50));
  look();
})`;
const HEIGHT = 'Math.ceil(document.body.getBoundingClientRect().bottom + window.scrollY)';
const scrollTo = (y) => `window.scrollTo({ top: ${y}, behavior: 'instant' }), Math.round(window.scrollY)`;

async function settled(page, y, { times, limit }) {
  const until = Date.now() + limit;
  let last = '';
  let same = 0;
  for (;;) {
    const top = await page.executeJavaScript(scrollTo(y));
    const image = await page.capturePage(undefined, { stayHidden: true });
    const now = `${top} ${createHash('sha1').update(image.toBitmap()).digest('hex')}`;
    same = now === last ? same + 1 : 0;
    last = now;
    if (same >= times || Date.now() > until) return { top, image };
    await wait(LOOK_MS);
  }
}

async function draw(hiddenWindow, origin, { path, width, from, piece, pieces }, limit = LIMIT_MS) {
  const win = hiddenWindow({ width, height: piece });
  const page = win.webContents;
  let timer;
  const late = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('The design took too long to draw.')), limit);
  });
  const take = async () => {
    await win.loadURL(`${origin}${path}`);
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
    clearTimeout(timer);
    if (!win.isDestroyed()) win.destroy();
  }
}

const encoded = (picture) => picture.toPNG().toString('base64');
const sized = (picture, scale) => (scale === 1 ? picture : picture.resize({ width: Math.round(picture.getSize().width * scale), quality: 'best' }));

export async function shootPage(hiddenWindow, origin, what) {
  const { pictures, ...rest } = await draw(hiddenWindow, origin, what);
  return { ...rest, images: pictures.map((p) => encoded(sized(p, what.scale ?? 1))) };
}

export async function comparePages(hiddenWindow, origin, { design, app, width, from, piece }, pictureOf) {
  const at = { width, from, piece, pieces: 1 };
  const until = Date.now() + BOTH_MS;
  const one = await draw(hiddenWindow, origin, { ...at, path: design });
  if (one.error) return { error: one.error, of: 'design' };
  const two = await draw(hiddenWindow, origin, { ...at, path: app }, Math.min(LIMIT_MS, until - Date.now()));
  if (two.error) return { error: two.error, of: 'app' };
  const heights = { design: one.height, app: two.height };
  const height = Math.min(piece, Math.max(one.height, two.height) - from);
  if (height <= 0) return { heights, images: [], share: 0, areas: [] };
  const bits = ({ pictures: [picture] }) => picture?.toBitmap() ?? Buffer.alloc(0);
  const { picture, share, areas } = differ(bits(one), bits(two), { width, height });
  return { heights, images: [one.pictures[0], two.pictures[0], pictureOf(picture, { width, height })].map((p) => (p ? encoded(p) : '')), share, areas };
}
