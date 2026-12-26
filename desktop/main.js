import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, Menu, dialog, nativeImage, nativeTheme, net, protocol, screen, session, shell, utilityProcess } from 'electron';
import { MENU, allowScreens, createMenuAnswers, menuPoint, menuTemplate } from './appMenu.js';
import { opensOutside } from './appLinks.js';
import { START, coverWindow, startPage } from './opening.js';
import { DESIGNS, FROM_AGENT, ORIGIN, TO_QUIT, configHome, pipePath, runsFromDownload, whyItStopped } from './place.js';
import { comparePages, inTime, sheetPages, sheetUntil, shootPage } from './shoot.js';
import { KEYS } from './keys.js';
import { NEWS, newsIn } from './news.js';
import { SAVED, createSaved } from './saved.js';
import { createSource, createTrust } from './signed.js';
import { UPDATE, createUpdates, installerFor } from './update.js';
import { windowPlace } from './windowPlace.js';
import { ACTUAL_FACTOR, zoomAfter, zoomBy } from './zoom.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ICON = path.join(HERE, 'icon.png');
const TRIAL = Boolean(process.env.FLIPBOOK_TRIAL) && fs.existsSync(path.join(HERE, 'trial'));
const NO_BODY = new Set([101, 204, 205, 304]);
const SAFE = { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, devTools: !app.isPackaged };
const SEEN = { ...SAFE, zoomFactor: ACTUAL_FACTOR };
const ALLOWED = new Set(['clipboard-sanitized-write', 'fullscreen']);
const HIDDEN = 'hidden';
const COMPARED = { design: 'compared-design', app: 'compared-app' };
const STOP_MS = 3000;
const PRESS_MS = 5000;
const LOOK_MS = 4000;
const STUCK_LOOKS = 3;
const ASK_MS = 15000;
const DOWNLOAD_MS = 60 * 60 * 1000;
const BAR = 36;
const MAC = process.platform === 'darwin';

if (app.isPackaged) for (const name of ['remote-debugging-port', 'remote-debugging-pipe', 'remote-debugging-address', 'remote-allow-origins']) app.commandLine.removeSwitch(name);
app.setName('Flipbook');
app.setAppUserModelId('app.flipbook.desktop');
if (process.env.FLIPBOOK_CONFIG_DIR) app.setPath('userData', path.join(configHome(), 'electron'));

protocol.registerSchemesAsPrivileged([{ scheme: 'flipbook', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

const quits = process.argv.includes(TO_QUIT);
const first = app.requestSingleInstanceLock({ quits: quits && process.execPath });
if (!first || quits) app.exit(0);

const online = app.isPackaged && !TRIAL;
const get = (ms) => (url) => net.fetch(url, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(ms) });
const keptIn = (name) => {
  const file = path.join(app.getPath('userData'), name);
  return { read: () => fs.readFileSync(file, 'utf8'), write: (text) => fs.writeFileSync(file, text) };
};
const trust = createTrust(KEYS);
const signed = (kind) => createSource({ kind, trust, ask: get(ASK_MS), kept: keptIn(`signed-${kind}.json`) });
const release = signed('release');
const news = signed('news');
const updates = createUpdates({
  version: app.getVersion(),
  installer: installerFor(process.platform, process.arch, app.runningUnderARM64Translation),
  source: release,
  own: first && !quits && process.platform !== 'linux',
  folder: process.platform === 'linux' ? app.getPath('downloads') : path.join(app.getPath('userData'), 'updates'),
  get: get(DOWNLOAD_MS),
  run: (file) => shell.openPath(file),
});

async function answerUpdate({ method }, { searchParams }) {
  if (method === 'GET') return Response.json({ update: online ? await updates.look() : null });
  if (method !== 'POST' || !online) return new Response('Not found.', { status: 404 });
  try {
    await (searchParams.has('open') ? updates.open() : updates.download());
    return Response.json({ platform: process.platform });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
const answerNews = async () => Response.json({ news: online ? newsIn(await news()) : null });
const saved = createSaved((file) => shell.showItemInFolder(file));

function answer(request) {
  const url = new URL(request.url);
  const from = request.initiatorOrigin;
  const designs = url.host === 'designs';
  if (!designs && url.host !== 'localhost') return new Response('Not found.', { status: 404 });
  if (from && from !== ORIGIN && !(designs && from === DESIGNS)) {
    globalThis.flipbookRefused?.(from);
    return new Response('This request did not come from Flipbook.', { status: 403 });
  }
  if (!designs && url.pathname === START) return startPage(HERE);
  if (!designs && url.pathname === MENU) return request.method === 'POST' ? showMenu(url.searchParams) : new Response('Not found.', { status: 404 });
  if (!designs && url.pathname === UPDATE) return answerUpdate(request, url);
  if (!designs && url.pathname === NEWS) return answerNews();
  if (!designs && url.pathname === SAVED) return saved.answer(request.method, url.searchParams.get('of'));
  return new Promise((resolve, reject) => {
    const { origin: _origin, ...kept } = Object.fromEntries(request.headers);
    const headers = { ...kept, host: designs ? 'localhost' : '127.0.0.1', 'sec-fetch-site': 'same-origin' };
    const out = http.request({ socketPath: pipePath(), path: url.pathname + url.search, method: request.method, headers }, (res) => {
      const sent = new Headers();
      for (let i = 0; i < res.rawHeaders.length; i += 2) if (!/^(?:connection|keep-alive|transfer-encoding)$/i.test(res.rawHeaders[i])) sent.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
      const empty = NO_BODY.has(res.statusCode);
      if (empty) res.resume();
      resolve(new Response(empty ? null : Readable.toWeb(res), { status: res.statusCode, headers: sent }));
    });
    out.on('error', reject);
    request.signal?.addEventListener('abort', () => out.destroy());
    if (request.body) Readable.fromWeb(request.body).on('error', reject).pipe(out);
    else out.end();
  });
}

function serveIn(where) {
  where.protocol.handle('flipbook', answer);
  where.setPermissionRequestHandler((_contents, name, done) => done(ALLOWED.has(name)));
}

const ours = (url) => url.startsWith(`${ORIGIN}/`);
const outside = (url) => {
  if (opensOutside(url)) shell.openExternal(url).catch((err) => console.error(`Nothing opened ${url}: ${err.message}`));
};
const ink = (color) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 < 140 ? '#c9c9c9' : '#3a3a3a';
};
const rail = () => (nativeTheme.shouldUseDarkColors ? '#1c1d20' : '#e7e8eb');
const paper = () => (nativeTheme.shouldUseDarkColors ? '#141414' : '#ffffff');

function editMenu(contents, { isEditable, selectionText, editFlags, misspelledWord, dictionarySuggestions }) {
  const words = misspelledWord ? dictionarySuggestions.map((word) => ({ label: word, click: () => contents.replaceMisspelling(word) })) : [];
  const items = [
    ...(isEditable ? [...words, ...(words.length ? [{ type: 'separator' }] : []), { role: 'cut', enabled: editFlags.canCut }] : []),
    ...(isEditable || selectionText.trim() ? [{ role: 'copy', enabled: editFlags.canCopy }] : []),
    ...(isEditable ? [{ role: 'paste', enabled: editFlags.canPaste }, { role: 'selectAll' }] : []),
  ];
  if (items.length) Menu.buildFromTemplate(items).popup();
}

const barLook = (behind = paper()) => ({ titleBarStyle: 'hidden', titleBarOverlay: MAC ? { height: BAR } : { color: '#00000000', symbolColor: ink(behind), height: BAR } });
const followColor = (win, contents = win.webContents) => {
  if (!MAC) contents.on('did-change-theme-color', (_e, color) => color && !win.isDestroyed() && win.setTitleBarOverlay({ color: '#00000000', symbolColor: ink(color), height: BAR }));
};
const drawsBar = (url) => url.startsWith(`${ORIGIN}/view/`) || new URL(url).pathname === '/';

const pressed = new WeakMap();
const PRESS = new Set(['mouseDown', 'mouseUp', 'rawKeyDown', 'keyDown', 'gestureTap', 'touchEnd']);
const justPressed = (contents) => Date.now() - (pressed.get(contents) ?? 0) < PRESS_MS;

app.on('web-contents-created', (_event, contents) => {
  contents.on('input-event', (_e, input) => {
    if (PRESS.has(input.type)) pressed.set(contents, Date.now());
  });
  contents.on('before-input-event', (event, input) => {
    const level = zoomAfter(contents.getZoomLevel(), input, MAC);
    if (level === null) return;
    event.preventDefault();
    contents.setZoomLevel(level);
  });
  contents.on('will-navigate', (event) => {
    if (ours(event.url)) return;
    event.preventDefault();
    if (contents.session === session.defaultSession && justPressed(contents)) outside(event.url);
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (contents.session !== session.defaultSession || !justPressed(contents)) return { action: 'deny' };
    if (ours(url)) return { action: 'allow', overrideBrowserWindowOptions: { width: 1280, height: 900, icon: ICON, backgroundColor: paper(), ...(drawsBar(url) ? barLook() : {}), webPreferences: SEEN } };
    outside(url);
    return { action: 'deny' };
  });
  contents.on('did-create-window', (win, { url }) => ours(url) && drawsBar(url) && followColor(win));
  contents.on('context-menu', (_e, params) => editMenu(contents, params));
});

function hiddenWindow({ url, width = 1920, height = 1080, side } = {}) {
  const win = new BrowserWindow({ show: false, width, height, webPreferences: { ...SAFE, partition: COMPARED[side] ?? HIDDEN, backgroundThrottling: false, disableDialogs: true } });
  if (url) void win.loadURL(url).catch(() => {});
  return win;
}

const placeFile = () => path.join(app.getPath('userData'), 'window.json');

function keptPlace() {
  try {
    return JSON.parse(fs.readFileSync(placeFile(), 'utf8'));
  } catch {
    return null;
  }
}

function keepPlace(win) {
  try {
    fs.writeFileSync(placeFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() || Boolean(win.quietly && win.wasMaximized) }));
  } catch (err) {
    console.error(`Flipbook could not keep the window's place: ${err.message}`);
  }
}

const menuAnswers = createMenuAnswers();
let mainWindow = null;
let letIn = null;
let quitting = false;

function openMain({ quietly = false, ready = Promise.resolve() } = {}) {
  const home = screen.getPrimaryDisplay();
  const areas = [home, ...screen.getAllDisplays().filter((d) => d.id !== home.id)].map((d) => d.workArea);
  const { maximized, ...bounds } = windowPlace(keptPlace(), areas);
  const win = new BrowserWindow({ ...bounds, show: false, title: 'Flipbook', icon: ICON, backgroundColor: rail(), ...barLook(rail()), webPreferences: SEEN });
  const cover = coverWindow(win, ORIGIN, SEEN, followColor);
  followColor(win);
  mainWindow = win;
  void cover.drawn.then(() => {
    if (win.isDestroyed()) return;
    if (quietly) {
      Object.assign(win, { quietly, wasMaximized: maximized });
      win.once('focus', () => {
        win.quietly = false;
        if (maximized) win.maximize();
      });
      win.showInactive();
    }
    else if (maximized) win.maximize();
    else win.show();
    cover.start();
  });
  win.on('close', () => keepPlace(win));
  win.once('closed', () => {
    mainWindow = null;
    app.quit();
  });
  win.webContents.on('render-process-gone', (_e, { reason }) => void crashed(win, reason));
  void ready.then(async () => {
    if (win.isDestroyed()) return;
    win.webContents.once('dom-ready', () => void cover.lift().then(() => win.isDestroyed() || win.setBackgroundColor(paper())));
    await win.loadURL(`${ORIGIN}/`).catch(() => {});
  });
  return win;
}

async function crashed(win, reason) {
  if (quitting || reason === 'clean-exit' || win.isDestroyed()) return;
  const { response } = await dialog.showMessageBox(win, { type: 'error', message: 'Flipbook’s window stopped working', detail: 'Your files are safe. Reload to carry on.', buttons: ['Reload', 'Quit'], defaultId: 0, cancelId: 1 });
  if (response === 0) win.reload();
  else app.quit();
}

function showMain() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate({ choose: menuAnswers.choose, reveal: () => void revealWorkspace(), zoom: (win, steps) => win?.webContents.setZoomLevel(zoomBy(win.webContents.getZoomLevel(), steps)), mac: MAC, dev: !app.isPackaged })));
  app.on('browser-window-created', (_event, win) => !MAC && win.setMenuBarVisibility(false));
}

async function showMenu(params) {
  const win = mainWindow;
  if (!win?.isFocused()) return Response.json({ chosen: '' });
  const at = menuPoint(params, win.webContents.getZoomFactor());
  const shown = Menu.getApplicationMenu();
  allowScreens(shown, !params.has('plain'));
  const chosen = await menuAnswers.ask((callback) => shown.popup({ window: win, ...at, callback }));
  if (!params.has('design') || !/^(?:un|re)do$/.test(chosen)) return Response.json({ chosen });
  win.webContents[chosen]();
  return Response.json({ chosen: '' });
}

async function revealWorkspace() {
  const res = await session.defaultSession.fetch(`${ORIGIN}/api/workspace/reveal`, { method: 'POST' }).catch(() => null);
  if (!res?.ok) void dialog.showMessageBox({ type: 'error', message: 'Flipbook could not open the folder', detail: (await res?.json().catch(() => null))?.error ?? 'Try again in a moment.' });
}

const checks = new Map();
let server = null;

const jobs = {
  'check-open': ({ id, url }) => {
    const win = hiddenWindow({ url });
    checks.set(id, win);
    win.webContents.once('render-process-gone', () => win.destroy());
    win.once('closed', () => {
      checks.delete(id);
      server?.postMessage({ type: 'check-gone', id });
    });
  },
  'check-close': ({ id }) => checks.get(id)?.destroy(),
  shoot: ({ what }) => {
    const pictureOf = (bits, size) => nativeImage.createFromBitmap(bits, size);
    if (what.design) return comparePages(hiddenWindow, ORIGIN, what, pictureOf);
    if (!what.shots) return shootPage(hiddenWindow, ORIGIN, what);
    const until = sheetUntil();
    return inTime(sheetPages(hiddenWindow, ORIGIN, { ...what, until }, pictureOf), what, until);
  },
};

function startServer() {
  const mine = utilityProcess.fork(path.join(HERE, 'server.js'), [], { serviceName: 'Flipbook server', stdio: 'pipe', env: { ...process.env, NODE_ENV: 'production', FLIPBOOK_PROGRAM: process.execPath } });
  server = mine;
  let heard = '';
  mine.stdout.on('data', (d) => process.stdout.write(d));
  mine.stderr.on('data', (d) => {
    heard = (heard + d).slice(-4000);
    process.stderr.write(d);
  });
  return new Promise((resolve, reject) => {
    let ready = false;
    mine.on('message', async (message) => {
      if (message.type === 'ready') {
        ready = true;
        return resolve(message);
      }
      if (message.type === 'failed') return reject(new Error(message.code === 'EADDRINUSE' ? 'Another copy of Flipbook is still closing, or another program uses its connection. Wait a moment and try again.' : message.error));
      const job = jobs[message.type];
      if (!job) return;
      try {
        mine.postMessage({ to: message.type, id: message.id, value: await job(message) });
      } catch (err) {
        mine.postMessage({ to: message.type, id: message.id, error: String(err?.message || err) });
      }
    });
    mine.once('exit', () => {
      if (server === mine) server = null;
      for (const win of checks.values()) win.destroy();
      const why = whyItStopped(heard);
      if (!ready) return reject(new Error(why));
      if (!quitting) void begin({ again: why });
    });
  });
}

async function begin({ again = '' } = {}) {
  let why = again;
  for (;;) {
    if (why) {
      const { response } = await dialog.showMessageBox({ type: 'error', title: 'Flipbook', message: again ? 'Flipbook stopped working' : 'Flipbook could not start', detail: `${why}\n\nYour files are safe.`, buttons: ['Try again', 'Quit'], defaultId: 0, cancelId: 1, icon: ICON });
      if (response !== 0) return app.exit(1);
    }
    try {
      const started = await startServer();
      if (letIn) letIn = void letIn();
      else for (const win of mainWindow ? BrowserWindow.getAllWindows() : []) win.reload();
      return started;
    } catch (err) {
      if (quitting) return null;
      server?.kill();
      why = err.message;
    }
  }
}

const stuck = new Map();
async function endStuckDesigns() {
  const windows = BrowserWindow.getAllWindows().filter((win) => !win.isDestroyed());
  const own = new Set(windows.map((win) => win.webContents.mainFrame.osProcessId));
  const designs = new Map();
  for (const win of windows) for (const frame of win.webContents.mainFrame.framesInSubtree) if (frame.url.startsWith(`${DESIGNS}/`) && frame.osProcessId > 0 && !own.has(frame.osProcessId)) designs.set(frame.osProcessId, frame);
  for (const pid of stuck.keys()) if (!designs.has(pid)) stuck.delete(pid);
  await Promise.all([...designs].map(async ([pid, frame]) => {
    const answered = await Promise.race([frame.executeJavaScript('1').then(() => true, () => true), new Promise((resolve) => setTimeout(resolve, LOOK_MS, false))]);
    if (answered) return void stuck.delete(pid);
    stuck.set(pid, (stuck.get(pid) ?? 0) + 1);
    if (stuck.get(pid) < STUCK_LOOKS) return;
    stuck.delete(pid);
    try {
      process.kill(pid);
    } catch (err) {
      console.error(`Flipbook could not end a design that never stops: ${err.message}`);
    }
  }));
}

function watchDesigns() {
  setTimeout(() => void endStuckDesigns().catch(() => {}).finally(watchDesigns), LOOK_MS);
}

const writable = (dir) => {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

async function moveIn() {
  const { response } = await dialog.showMessageBox({ message: 'Move Flipbook to Applications', detail: 'Flipbook runs from the Applications folder, so your agent always finds it in the same place.', buttons: ['Move to Applications', 'Quit'], defaultId: 0, cancelId: 1 });
  const conflictHandler = (found) => found !== 'exists' || dialog.showMessageBoxSync({ message: 'Replace the Flipbook in Applications?', detail: 'There is a copy there already. It goes to the Trash. Your designs stay.', buttons: ['Replace', 'Cancel'], defaultId: 0, cancelId: 1 }) === 0;
  try {
    if (response === 0 && app.moveToApplicationsFolder({ conflictHandler })) return;
  } catch (err) {
    await dialog.showMessageBox({ type: 'error', message: 'Flipbook could not move itself', detail: `${err.message}\n\nDrag it into the Applications folder yourself, then open it from there.` });
  }
  app.exit(0);
}

async function run() {
  if (MAC && app.isPackaged && runsFromDownload(process.execPath, writable(path.dirname(process.execPath)))) return moveIn();
  watchDesigns();
  serveIn(session.defaultSession);
  session.defaultSession.on('will-download', (_event, item) => {
    item.setSaveDialogOptions({ title: 'Save' });
    saved.follow(item);
  });
  for (const name of [HIDDEN, ...Object.values(COMPARED)]) {
    serveIn(session.fromPartition(name));
    session.fromPartition(name).on('will-download', (event) => event.preventDefault());
  }
  menu();
  if (!TRIAL) {
    const ready = new Promise((done) => {
      letIn = done;
    });
    openMain({ quietly: process.argv.includes(FROM_AGENT), ready });
  }
  const started = await begin();
  if (!TRIAL) return;
  const { probe } = await import('./trial/probe.js');
  await probe({ hiddenWindow, openMain, started, checks, ORIGIN });
}

app.on('second-instance', (_event, argv, _folder, asks) => {
  if (asks?.quits) return void (asks.quits.toLowerCase() === process.execPath.toLowerCase() && app.quit());
  if (!argv.includes(FROM_AGENT)) showMain();
});
app.on('before-quit', (event) => {
  const mine = server;
  if (quitting || !mine) return void (quitting = true);
  quitting = true;
  event.preventDefault();
  if (mainWindow) keepPlace(mainWindow);
  const go = () => app.exit(0);
  mine.once('exit', go);
  setTimeout(go, STOP_MS);
  mine.postMessage({ type: 'stop' });
});
app.on('window-all-closed', () => {});
if (first && !quits) void app.whenReady().then(run);
