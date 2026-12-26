import fs from 'node:fs';
import path from 'node:path';
import { WebContentsView } from 'electron';

export const START = '/start';
const LONGEST_MS = 4000;
const LEAVE_MS = 2600;

export const startPage = (here) => new Response(fs.readFileSync(path.join(here, 'start.html')), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

const OPENED = `new Promise((done) => {
  const look = () => {
    if (document.documentElement.dataset.opened === undefined) return setTimeout(look, 16);
    const flippy = document.querySelector('.fb-rail .fb-flippy svg');
    if (!flippy) return done(null);
    const { x, y, width } = flippy.getBoundingClientRect();
    done({ x, y, size: width, rail: document.querySelector('.fb-rail').getBoundingClientRect().right });
  };
  look();
})`;

const within = (promise, ms) => Promise.race([promise.catch(() => null), new Promise((done) => setTimeout(done, ms, null))]);

export function coverWindow(win, origin, webPreferences, follow) {
  const view = new WebContentsView({ webPreferences });
  const { webContents } = view;
  follow(win, webContents);
  const fill = () => {
    const [width, height] = win.getContentSize();
    view.setBounds({ x: 0, y: 0, width, height });
  };
  view.setBackgroundColor('#00000000');
  win.contentView.addChildView(view);
  win.on('resize', fill);
  fill();
  let up = true;
  let seen = false;
  const drop = () => {
    if (!up) return;
    up = false;
    if (!win.isDestroyed()) {
      win.off('resize', fill);
      win.contentView.removeChildView(view);
      if (win.isFocused()) win.webContents.focus();
    }
    if (!webContents.isDestroyed()) webContents.close();
  };
  win.once('closed', drop);
  webContents.once('render-process-gone', drop);
  const tell = (code) => (up && !webContents.isDestroyed() ? webContents.executeJavaScript(code) : Promise.resolve());
  return {
    drawn: webContents.loadURL(`${origin}${START}`).then(() => (seen = true), drop),
    start: () => void tell('void start()').catch(drop),
    async lift() {
      if (!seen) return drop();
      const to = await within(win.webContents.executeJavaScript(OPENED), LONGEST_MS);
      await within(tell(`leave(${JSON.stringify(to)})`), LEAVE_MS);
      drop();
    },
  };
}
