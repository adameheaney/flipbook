import type { MountOptions } from './mountOptions';
import { centerShift, fitScale, type Rect } from './rects.ts';
import { framedRect } from './reachDom.ts';

const FIT_VARS = ['--pv-fit', '--pv-fx', '--pv-fy'];
const FIT_MIN = 0.05;
const FIT_TRIES = 3;

export const PLACES_MOST = 8;

export function createSteady(most = PLACES_MOST) {
  let where = '';
  let last = '';
  let moves = 0;
  return {
    holds: (room: string) => room === where && moves >= most,
    placed(room: string, at: string) {
      if (room !== where) {
        where = room;
        moves = 0;
      } else if (at !== last) moves += 1;
      last = at;
    },
    restart() {
      where = '';
    },
  };
}

export type ThumbFit = { frameThumb: (seen?: Rect | null) => void; lastly: () => void; clear: () => void; refit: () => void; recheck: () => void; changed: () => void; holds: () => boolean; onScreen: () => boolean; useScreen: (middle?: boolean) => void; leaveScreen: () => void; stop: () => void };

export function thumbFit(win: Window, doc: Document, opts: MountOptions, { dead, page, unseen = () => false }: { dead: () => boolean; page: () => boolean; unseen?: () => boolean }): ThumbFit {
  let fitGen = 0;
  let screen = false;
  const fitting = () => Boolean(opts.thumb && opts.fill && !page() && !screen && opts.mode === 'single');
  let fitted = '';
  const steady = createSteady();
  const roomNow = () => `${win.innerWidth}x${win.innerHeight}`;
  const holds = () => steady.holds(roomNow());
  const stageNow = () => doc.querySelector<HTMLElement>('.pv-single > .pv-stage');
  const clear = () => {
    fitted = '';
    const stage = stageNow();
    if (stage) for (const name of FIT_VARS) stage.style.removeProperty(name);
  };
  const fitSign = (stage: HTMLElement, room: { w: number; h: number }) => {
    let sign = `${fitGen}|${room.w}x${room.h}|${stage.scrollWidth}x${stage.scrollHeight}|${stage.childElementCount}`;
    for (const child of Array.from(stage.children)) {
      const b = child.getBoundingClientRect();
      sign += `|${Math.round(b.left * 2)},${Math.round(b.top * 2)},${Math.round(b.width * 2)},${Math.round(b.height * 2)}`;
    }
    return sign;
  };
  const frameThumb = (seen?: Rect | null) => {
    if (dead() || !fitting() || !doc.body || holds()) return;
    const stage = stageNow();
    if (!stage) return;
    const room = { w: win.innerWidth, h: win.innerHeight };
    if (fitted && fitted === fitSign(stage, room)) return;
    clear();
    if (!room.w || !room.h || stage.querySelector(':scope > .pv-error')) return;
    const reach = () => framedRect(stage, win);
    let all = seen ?? reach();
    let k = 1;
    for (let i = 0; all && i < FIT_TRIES; i++) {
      const by = fitScale(room, all);
      if (by > 0.99) break;
      k = Math.max(FIT_MIN, Math.round(k * by * 1000) / 1000);
      stage.style.setProperty('--pv-fit', String(k));
      all = reach();
    }
    if (!all) return;
    const shift = centerShift(room, all);
    if (Math.abs(shift.x) >= 0.5) stage.style.setProperty('--pv-fx', `${shift.x}px`);
    if (Math.abs(shift.y) >= 0.5) stage.style.setProperty('--pv-fy', `${shift.y}px`);
    fitted = fitSign(stage, room);
    steady.placed(roomNow(), FIT_VARS.map((name) => stage.style.getPropertyValue(name)).join('|'));
  };
  let framing = 0;
  const frameSoon = () => {
    if (framing || dead() || unseen() || !fitting()) return;
    framing = win.requestAnimationFrame(() => {
      framing = 0;
      frameThumb();
    });
  };
  function refit() {
    fitGen++;
    frameSoon();
  }
  return {
    frameThumb,
    lastly: () => {
      steady.restart();
      frameThumb();
    },
    clear,
    holds,
    onScreen: () => screen,
    useScreen: (middle = false) => {
      screen = true;
      doc.documentElement.dataset.over = middle ? 'middle' : 'screen';
    },
    leaveScreen: () => {
      steady.restart();
      screen = false;
      delete doc.documentElement.dataset.over;
    },
    refit,
    recheck: frameSoon,
    changed: () => {
      fitGen++;
    },
    stop: () => {
      if (framing) win.cancelAnimationFrame(framing);
    },
  };
}
