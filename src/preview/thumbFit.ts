import type { MountOptions } from './mountOptions';
import { centerShift, fitScale } from './rects';
import { framedRect } from './reachDom';

const FIT_VARS = ['--pv-fit', '--pv-fx', '--pv-fy'];
const FIT_MIN = 0.05;
const FIT_TRIES = 3;

export type ThumbFit = { frameThumb: () => void; clear: () => void; refit: () => void; changed: () => void; onScreen: () => boolean; useScreen: () => void; leaveScreen: () => void; stop: () => void };

export function thumbFit(win: Window, doc: Document, opts: MountOptions, { dead, page }: { dead: () => boolean; page: () => boolean }): ThumbFit {
  let fitGen = 0;
  let screen = false;
  const fitting = () => Boolean(opts.thumb && opts.fill && !page() && !screen && opts.mode === 'single');
  let fitted = '';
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
  const frameThumb = () => {
    if (dead() || !fitting() || !doc.body) return;
    const stage = stageNow();
    if (!stage) return;
    const room = { w: win.innerWidth, h: win.innerHeight };
    if (fitted && fitted === fitSign(stage, room)) return;
    clear();
    if (!room.w || !room.h || stage.querySelector(':scope > .pv-error')) return;
    const reach = () => framedRect(stage, win);
    let all = reach();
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
  };
  let framing = 0;
  const frameSoon = () => {
    if (framing || dead() || !fitting()) return;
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
    clear,
    onScreen: () => screen,
    useScreen: () => {
      screen = true;
      doc.documentElement.dataset.over = 'screen';
    },
    leaveScreen: () => {
      screen = false;
      delete doc.documentElement.dataset.over;
    },
    refit,
    changed: () => {
      fitGen++;
    },
    stop: () => {
      if (framing) win.cancelAnimationFrame(framing);
    },
  };
}
