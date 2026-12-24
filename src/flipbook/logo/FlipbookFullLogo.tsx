import { useCallback, useEffect, useRef, type PointerEvent } from 'react';
import { clamp } from './engine';
import { drawFrame, H, LENGTH, W, type Act } from './film';
import './FlipbookFullLogo.css';

export type FlipbookFullLogoProps = {
  loop?: boolean;
  still?: boolean;
  onFinish?: () => void;
};

const HOLD = 1.4;

export function FlipbookFullLogo({ loop = false, still = false, onFinish }: FlipbookFullLogoProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<(act: Act) => void>(() => {});
  const finish = useRef(onFinish);
  finish.current = onFinish;

  useEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext('2d');
    if (!el || !pen) return;
    const scratch = document.createElement('canvas');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let act: Act = 'intro';
    let time = LENGTH.intro;
    let running = false;
    let frame = 0;
    let last = 0;
    let slow = 0;
    let blur = 4;
    const paint = () => {
      const width = Math.max(1, Math.round(el.clientWidth * Math.min(1.5, window.devicePixelRatio || 1)));
      const height = Math.round((width * H) / W);
      for (const c of [el, scratch]) {
        if (c.width !== width) c.width = width;
        if (c.height !== height) c.height = height;
      }
      const css = getComputedStyle(el);
      const read = (name: string) => css.getPropertyValue(name).trim();
      drawFrame(pen, scratch, act, time, { ink: read('--ds-ink'), accent: read('--ds-accent'), paper: read('--ds-paper'), face: read('--ds-face') }, width / W, running ? blur : 1);
    };
    const step = (now: number) => {
      const speed = (parseFloat(getComputedStyle(el).getPropertyValue('--knob-speed')) || 100) / 100;
      const passed = (now - last) / 1000;
      slow = passed > 0.024 ? slow + 1 : 0;
      if (slow > 3) blur = Math.max(1, blur - 1);
      last = now;
      time += clamp(passed, 0, 0.05) * speed;
      const rest = loop && act !== 'close' ? HOLD : 0;
      if (time >= LENGTH[act] + rest) {
        if (act === 'close') {
          act = 'again';
          time = 0;
        } else if (loop) {
          act = 'close';
          time = 0;
        } else {
          time = LENGTH[act];
          running = false;
        }
      }
      paint();
      if (running) frame = requestAnimationFrame(step);
      else finish.current?.();
    };
    start.current = (next) => {
      cancelAnimationFrame(frame);
      if (still || calm.matches) {
        running = false;
        act = 'intro';
        time = LENGTH.intro;
        return paint();
      }
      if (running && next !== 'intro') {
        frame = requestAnimationFrame(step);
        return;
      }
      act = next;
      time = 0;
      running = true;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };
    const resize = new ResizeObserver(paint);
    resize.observe(el);
    const themed = new MutationObserver(paint);
    themed.observe(document.documentElement, { attributes: true });
    const restart = () => start.current('intro');
    calm.addEventListener('change', restart);
    restart();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      themed.disconnect();
      calm.removeEventListener('change', restart);
    };
  }, [loop, still]);

  const greet = useCallback((event: PointerEvent) => {
    if (event.pointerType === 'mouse') start.current('greet');
  }, []);
  const replay = useCallback(() => start.current('close'), []);

  return (
    <button type="button" className="ds-flipbook-full-logo" data-part="logo" aria-label="Flipbook. Play the logo again" onPointerEnter={greet} onClick={replay}>
      <canvas ref={canvas} className="ds-flipbook-full-logo-canvas" />
    </button>
  );
}
