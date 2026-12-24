import { useCallback, useEffect, useRef, type PointerEvent } from 'react';
import { clamp, spineFilm as film, drawFrame, W } from './engine';
import { StillLogo } from './letters';
import './FlipbookLogo.css';

export type FlipbookLogoProps = {
  color?: 'magenta' | 'highlighter' | 'pencil';
  loop?: boolean;
  still?: boolean;
  sizes?: boolean;
  onFinish?: () => void;
};

export function FlipbookLogo({ color = 'magenta', loop = false, still = false, sizes = false, onFinish }: FlipbookLogoProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const play = useRef<(from?: number) => void>(() => {});
  const finish = useRef(onFinish);
  finish.current = onFinish;

  useEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext('2d');
    if (!el || !pen) return;
    const scratch = document.createElement('canvas');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let time = film.length;
    let last = 0;
    let blur = film.blur;
    let slow = 0;
    let running = false;
    let folding = false;
    const paint = (moving: boolean) => {
      const width = Math.max(1, Math.round(el.clientWidth * Math.min(1.5, window.devicePixelRatio || 1)));
      const height = Math.round((width * 9) / 16);
      if (el.width !== width || el.height !== height) {
        el.width = scratch.width = width;
        el.height = scratch.height = height;
      }
      const css = getComputedStyle(el);
      const read = (name: string) => css.getPropertyValue(name).trim();
      drawFrame(pen, scratch, film, time, { ink: read('--ds-ink'), accent: read('--ds-accent'), paper: read('--ds-paper'), sheet: read('--ds-sheet') }, width / W, moving, blur);
    };
    const step = (now: number) => {
      const speed = (parseFloat(getComputedStyle(el).getPropertyValue('--knob-speed')) || 100) / 100;
      const before = time;
      time += clamp((now - last) / 1000, 0, 0.05) * speed;
      slow = now - last > 24 ? slow + 1 : 0;
      if (slow > 3) blur = Math.max(1, blur - 1);
      if (time >= film.cycle) {
        time = film.shut;
        folding = false;
      }
      const open = !loop && !folding && before < film.length && time >= film.length;
      if (open) time = film.length;
      paint(!open);
      last = now;
      running = !open;
      if (running) frame = requestAnimationFrame(step);
      else finish.current?.();
    };
    const rest = () => {
      cancelAnimationFrame(frame);
      running = false;
      time = film.length;
      paint(false);
    };
    play.current = (from = 0) => {
      if (still || calm.matches) return rest();
      if (from > 0 && running) return;
      cancelAnimationFrame(frame);
      running = true;
      folding = from > 0;
      time = from;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };
    const resize = new ResizeObserver(() => paint(false));
    resize.observe(el);
    const themed = new MutationObserver(() => paint(false));
    themed.observe(document.documentElement, { attributes: true });
    const restart = () => play.current();
    calm.addEventListener('change', restart);
    play.current();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      themed.disconnect();
      calm.removeEventListener('change', restart);
    };
  }, [color, loop, still, sizes]);

  const fold = useCallback(() => play.current(film.length), []);
  const hover = useCallback((event: PointerEvent) => {
    if (event.pointerType === 'mouse') play.current(film.length);
  }, []);

  if (sizes) {
    return (
      <div className="ds-flipbook-logo-sizes" data-color={color} role="img" aria-label="The Flipbook logo at four heights" data-part="sizes">
        {[96, 56, 36, 24].map((h) => (
          <span key={h}>
            <StillLogo height={h} />
          </span>
        ))}
      </div>
    );
  }

  return (
    <button type="button" className="ds-flipbook-logo" data-color={color} data-part="logo" aria-label="Flipbook. Play the logo again" onClick={fold} onPointerEnter={hover}>
      <canvas ref={canvas} className="ds-flipbook-logo-canvas" />
    </button>
  );
}
