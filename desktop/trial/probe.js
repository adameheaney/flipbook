import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { BrowserWindow, app, shell } from 'electron';
import { pipePath } from '../place.js';

const OUT = process.env.FLIPBOOK_TRIAL;
const APPS = process.env.FLIPBOOK_TRIAL_APPS?.split(';').filter(Boolean) ?? [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = [];

const mcp = (name, args = {}, raw = false) => new Promise((resolve, reject) => {
  const req = http.request({ socketPath: pipePath(), path: '/mcp', method: 'POST', headers: { host: '127.0.0.1', 'content-type': 'application/json' } }, (res) => {
    let text = '';
    res.on('data', (d) => (text += d)).on('end', () => {
      const { result, error } = JSON.parse(text);
      resolve(error?.message ?? (raw ? result : result.content.map((c) => c.text).join('\n')));
    });
  });
  req.on('error', reject).end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }));
});

export async function probe({ hiddenWindow, openMain, started, checks, ORIGIN }) {
  const step = async (name, run) => {
    const began = Date.now();
    let value;
    try {
      value = { ok: true, value: await run() };
    } catch (err) {
      value = { ok: false, error: String(err?.stack || err) };
    }
    report.push({ name, ms: Date.now() - began, ...value });
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
    console.log(value.ok ? 'ok  ' : 'FAIL', name, Date.now() - began, 'ms', JSON.stringify(value.value ?? value.error)?.slice(0, 900));
  };
  if (process.env.FLIPBOOK_TRIAL_HOSTILE) {
    const { hostile } = await import('./hostile.js');
    return hostile({ hiddenWindow, ORIGIN, step });
  }
  const errors = [];
  const listen = (win) => win.webContents.on('console-message', (e) => e.level === 'error' && errors.push(`${e.message.slice(0, 700)} @ ${e.sourceId}:${e.lineNumber} on ${win.webContents.getURL()}`));
  const within = (promise, ms, what) => Promise.race([promise, wait(ms).then(() => Promise.reject(new Error(`${what} took over ${ms} ms`)))]);
  const js = (win, code, ms = 20000) => within(win.webContents.executeJavaScript(code, true), ms, 'The page');
  const shot = async (url, file, theme) => {
    const win = hiddenWindow({ url: `${ORIGIN}${url}`, width: 1200, height: 900 });
    listen(win);
    const said = [];
    win.webContents.on('console-message', (e) => said.push(e.message.slice(0, 200)));
    try {
      await js(win, `new Promise((ok) => { const go = () => (document.documentElement.dataset.ready === '1' ? ok(1) : setTimeout(go, 50)); go(); })`, 25000);
      await wait(200);
      const wrong = await js(win, 'document.documentElement.dataset.error || ""');
      if (wrong) throw new Error(`Did not draw: ${wrong}`);
      const image = await within(win.webContents.capturePage(), 5000, 'The picture');
      fs.writeFileSync(path.join(OUT, `${file}.png`), image.toPNG());
      return { size: image.getSize(), hidden: await js(win, 'document.hidden'), text: await js(win, `[...document.querySelectorAll('iframe')].map((f) => f.contentDocument?.body?.innerText?.slice(0, 80)).join(' | ').slice(0, 200)`) };
    } catch (err) {
      throw new Error(`${err.message}; console: ${said.slice(-4).join(' / ')}; page: ${await js(win, 'document.body.innerText.slice(0,300)').catch(() => '?')}`);
    } finally {
      win.destroy();
    }
  };

  await step('versions', () => ({ packaged: app.isPackaged, electron: process.versions.electron, serverNode: started.versions.node, pipe: started.pipe }));
  let win = hiddenWindow({ url: `${ORIGIN}/`, width: 1440, height: 900 });
  listen(win);
  await step('app loads over flipbook://', async () => {
    await wait(2500);
    return js(win, `({ origin: location.origin, secure: isSecureContext, title: document.title, text: document.body.innerText.slice(0, 160), node: typeof process + typeof require, storage: (localStorage.setItem('t', '1'), localStorage.getItem('t')), locks: Boolean(navigator.locks) })`);
  });
  const picture = async (name) => {
    await win.webContents.capturePage();
    await wait(400);
    fs.writeFileSync(path.join(OUT, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  const steady = async (main) => {
    await js(main, "location.hash = '#/system/components/Button'");
    await wait(3500);
    const name = await js(main, "[...document.querySelectorAll('iframe.preview')].find((x) => x.getBoundingClientRect().width > 300).name");
    const designs = main.webContents.mainFrame.frames.find((f) => f.name === 'designs');
    return designs.executeJavaScript(`new Promise((done) => { const { document } = parent.frames['${name}']; const pen = document.createElement('canvas'); pen.style.cssText = 'position: fixed; inset: 0 auto auto 0'; document.body.append(pen); const ink = pen.getContext('2d'); let steps = 0; const step = () => { ink.fillStyle = steps++ % 2 ? 'red' : 'blue'; ink.fillRect(0, 0, 90, 90); requestAnimationFrame(step); }; requestAnimationFrame(step); setTimeout(() => { steps = 0; setTimeout(() => done(Math.round(steps / 2)), 2000); }, 1000); })`);
  };
  if (process.env.FLIPBOOK_TRIAL_CONNECT) {
    await step('links', async () => {
      const outside = [];
      shell.openExternal = async (url) => void outside.push(url);
      const main = openMain({ quietly: true });
      await wait(2500);
      const before = BrowserWindow.getAllWindows().length;
      const key = async (keyCode) => {
        for (const type of ['keyDown', 'keyUp']) main.webContents.sendInputEvent({ type, keyCode, modifiers: ['control'] });
        await wait(200);
        return main.webContents.getZoomLevel().toFixed(2);
      };
      const zoom = [await key('='), await key('-'), await key('=') && await key('0')];
      if (zoom.join() !== '-0.01,-0.51,-0.51') throw new Error(`Zoom went ${zoom}`);
      const reel = await steady(main);
      if (reel < 30) throw new Error(`A design's animation ran at ${reel} steps a second`);
      await js(main, `window.open('https://example.com/no-click'), window.open('/view/components/Button'), 1`);
      await wait(300);
      const withoutClick = [outside.length, BrowserWindow.getAllWindows().length - before];
      main.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Shift' });
      await wait(200);
      await js(main, `window.open('https://example.com/new', '_blank', 'noopener'), window.open('/view/components/Button', '_blank', 'noopener'), window.open('file:///C:/Windows/win.ini'), location.assign('https://example.com/same'), 1`);
      await wait(1500);
      const opened = BrowserWindow.getAllWindows().filter((w) => /\/view\//.test(w.webContents.getURL()));
      const out = { zoom, reel, withoutClick, outside, designWindows: opened.length, more: BrowserWindow.getAllWindows().length - before, mainStaysAt: main.webContents.getURL(), node: await js(opened[0], 'typeof process') };
      for (const w of opened) w.destroy();
      main.removeAllListeners('closed');
      main.destroy();
      return out;
    });
    await step('Settings connects Claude Code', async () => {
      await win.loadURL(`${ORIGIN}/#/settings/agent`);
      const list = () => js(win, "document.querySelector('.fb-agents')?.innerText ?? ''");
      for (let i = 0; i < 40 && !(await list()); i++) await wait(150);
      const before = await list();
      await picture('connect-before');
      await js(win, "document.querySelector('[aria-label=\"Connect Claude Code\"]')?.click()");
      for (let i = 0; i < 60 && !/Added/.test(await list()); i++) await wait(250);
      await picture('connect-after');
      return { before, after: await list() };
    });
    await step('every room opens, and older addresses lead to the new ones', async () => {
      const seen = {};
      for (const at of ['activity', 'scenes', 'scenes/OrdersList', 'system', 'system/components/Button', 'system/tokens', 'direction', 'direction/rules', 'direction/mood', 'help', 'settings', 'components/Button', 'standards/tokens']) {
        await js(win, `location.hash = '#/${at}'`);
        await wait(1300);
        await picture(`room-${at.replaceAll('/', '-')}`);
        seen[at] = await js(win, "location.hash + ' ' + document.querySelector('main, #root').innerText.replace(/\\s+/g, ' ').slice(0, 60)");
      }
      return seen;
    });
    const cdp = win.webContents.debugger;
    cdp.attach('1.3');
    const click = async (at) => {
      await cdp.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
      for (const type of ['mousePressed', 'mouseReleased']) await cdp.sendCommand('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
    };
    const press = async (key, code, windowsVirtualKeyCode, more = {}) => {
      for (const type of ['keyDown', 'keyUp']) await cdp.sendCommand('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, ...(type === 'keyDown' ? more : { modifiers: more.modifiers }) });
    };
    const clickInside = async (component) => {
      await js(win, `location.hash = '#/system/components/${component}'`);
      await wait(3500);
      const box = await js(win, "(() => { const f = [...document.querySelectorAll('iframe.preview')].find((x) => x.getBoundingClientRect().width > 300); const r = f.getBoundingClientRect(); return { name: f.name, x: r.left, y: r.top }; })()");
      const frame = win.webContents.mainFrame.frames.find((f) => f.name === box.name);
      const at = await frame.executeJavaScript("(() => { const r = document.querySelector('[aria-haspopup], input, button').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
      await win.webContents.capturePage();
      await click({ x: Math.round(box.x + at.x), y: Math.round(box.y + at.y) });
      await wait(1000);
      return frame;
    };
    await step('a menu clicked inside a design opens in full', async () => {
      const out = {};
      for (const name of ['Select', 'Combobox']) {
        const frame = await clickInside(name);
        for (let look = 0; look < 10 && out[name] !== 'whole'; look++) {
          await wait(300);
          out[name] = await frame.executeJavaScript("(() => { const list = document.querySelector('[role=listbox], [role=menu]'); if (!list) return 'did not open'; const r = list.getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth ? 'whole' : 'cut off'; })()");
        }
        await picture(`open-${name}`);
      }
      if (Object.values(out).some((look) => look !== 'whole')) throw new Error(JSON.stringify(out));
      return out;
    });
    await step('typing stays inside a design, and a shortcut reaches Flipbook', async () => {
      const frame = await clickInside('TextField');
      await js(win, "(() => { window.__heard = []; addEventListener('keydown', (e) => __heard.push(e.key), true); })()");
      await press('/', 'Slash', 191, { text: '/' });
      await wait(300);
      const out = { field: await frame.executeJavaScript("document.querySelector('input').value"), heard: await js(win, '__heard.join()') };
      await press('k', 'KeyK', 75, { modifiers: 2 });
      await wait(800);
      out.search = await js(win, "Boolean(document.querySelector('dialog[open], [role=dialog]'))");
      if (out.field !== '/' || out.heard || !out.search) throw new Error(JSON.stringify(out));
      return out;
    });
    cdp.detach();
    await win.loadURL(`${ORIGIN}/`);
    await wait(1500);
  }
  await step('live updates stream and stop', () => js(win, `new Promise((ok, no) => { const at = performance.now(); const s = new EventSource('/api/events?role=view'); s.onopen = () => { ok({ openedAfterMs: Math.round(performance.now() - at) }); s.close(); }; s.onerror = () => no(new Error('EventSource failed')); })`));
  await step('a change is accepted', () => js(win, `fetch('/api/background-checks', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"on":true}' }).then(async (r) => ({ status: r.status, body: await r.json() }))`));
  await step('a website inside a design is refused', async () => {
    const got = [];
    const site = http.createServer((q, s) => {
      if (q.url.startsWith('/said')) got.push(q.url);
      s.setHeader('content-type', 'text/html');
      s.end(`<script>fetch('flipbook://localhost/api/background-checks', { method: 'PUT', mode: 'no-cors', body: '{}' }).catch(() => {}); fetch('flipbook://localhost/api/agents/disconnect', { method: 'POST', mode: 'no-cors', body: '{}' }).then((r) => fetch('/said?' + r.type), (e) => fetch('/said?' + e.message))</script>`);
    });
    await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
    const statuses = [];
    globalThis.flipbookRefused = (origin) => statuses.push(origin);
    await js(win, `(() => { const f = document.createElement('iframe'); f.src = 'http://127.0.0.1:${site.address().port}/'; f.onload = () => setTimeout(() => f.remove(), 800); document.body.append(f); })()`);
    await wait(1200);
    site.close();
    delete globalThis.flipbookRefused;
    if (got.length) throw new Error('The website opened');
    return { opened: got.length };
  });
  await step('another origin is refused', async () => {
    const other = hiddenWindow({ url: 'data:text/html,<p>other</p>' });
    await wait(500);
    const out = await js(other, `fetch('flipbook://localhost/api/project').then((r) => 'read ' + r.status, (e) => 'refused: ' + e.message)`);
    other.destroy();
    return out;
  });

  if (!process.env.FLIPBOOK_TRIAL_CONNECT) for (const args of [{ kind: 'scene', name: 'OrdersList' }, { kind: 'component', name: 'Button', theme: 'dark' }, { kind: 'component', name: 'Table', width: 390 }, { kind: 'scene', name: 'OrdersList', from: 8000 }, { kind: 'component', name: 'Nothing' }]) {
    await step(`flipbook_screenshot ${Object.values(args).join(' ')}`, async () => {
      const { content } = await mcp('flipbook_screenshot', args, true);
      content.filter((c) => c.type === 'image').forEach((c, i) => fs.writeFileSync(path.join(OUT, `tool-${args.name}-${args.from ?? 0}-${i}.png`), Buffer.from(c.data, 'base64')));
      return content.map((c) => c.text ?? `image ${c.data.length}`);
    });
  }
  await step('Agents, as Flipbook lists them', () => js(win, `fetch('/api/agents').then((r) => r.json()).then((a) => a.agents.map((x) => [x.id, x.installed, x.connected, x.command]))`));
  for (const folder of APPS) {
    const name = path.basename(folder);
    await step(`${name}: open`, () => js(win, `fetch('/api/workspace', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify({ path: folder }))} }).then(async (r) => ({ status: r.status, body: JSON.stringify(await r.json()).slice(0, 200) }))`));
    await step(`${name}: link components`, async () => (await mcp('flipbook_library', { action: 'add' })).slice(0, 300));
    await step(`${name}: a live event reaches the page`, () => js(win, `new Promise((ok, no) => { const s = new EventSource('/api/events?role=view'); s.onmessage = (e) => { s.close(); ok(e.data.slice(0, 120)); }; setTimeout(() => { s.close(); no(new Error('nothing came')); }, 4000); })`));
    const items = await js(win, `fetch('/api/project').then((r) => r.json()).then((p) => JSON.stringify(Object.fromEntries(Object.entries(p).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.map((x) => x?.name)]))))`).then(JSON.parse).catch((e) => ({ e: String(e) }));
    const names = Object.values(items).flat().filter(Boolean);
    const pick = ['Shipped', 'Button', 'Accordion', 'Calendar', 'OrderTable', 'StatusBadge'].filter((n) => names.includes(n)).slice(0, 3);
    if (!pick.length) pick.push(...names.slice(0, 2));
    for (const one of pick) await step(`${name}: draw ${one}`, () => shot(`/view/components/${one}?live=0`, `${name}-${one}`));
    if (!fs.existsSync(path.join(folder, '.flipbook/app/preview.tsx'))) continue;
    await step(`${name}: hidden checks`, async () => {
      win.destroy();
      const began = Date.now();
      let opened = 0;
      let visible = '';
      const timer = setInterval(() => {
        opened = Math.max(opened, checks.size);
        const one = [...checks.values()][0];
        if (one && !visible) js(one, 'document.visibilityState').then((v) => (visible = v), () => {});
      }, 100);
      const setup = path.join(folder, '.flipbook/app/preview.tsx');
      if (fs.existsSync(setup)) fs.appendFileSync(setup, '\n');
      let said = '';
      while (Date.now() - began < 45000) {
        said = await mcp('flipbook_library', { action: 'status', waitSeconds: 5 });
        if (opened && !/notDrawnYet|drewBefore/.test(said)) break;
      }
      clearInterval(timer);
      win = hiddenWindow({ url: `${ORIGIN}/`, width: 1440, height: 900 });
      listen(win);
      await wait(1200);
      const { shown, doNotDraw = [], notDrawnYet } = JSON.parse(said);
      return { hiddenWindows: opened, visible, shown, notDrawnYet, fail: doNotDraw.map((d) => `${d.why.slice(0, 60)}: ${d.components.join(',')}`) };
    });
  }
  await step('page errors', () => [...new Set(errors)]);
  app.exit(0);
}
