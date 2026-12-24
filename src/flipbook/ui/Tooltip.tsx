import { useEffect, useId, useRef } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { Kbd } from './Bits';

const WAIT = 450;

export function Tooltip({ text, hint, children }: { text: string; hint?: string; children: ReactNode }) {
  const name = `--fb${useId().replace(/\W/g, '')}`;
  const tip = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hide = () => {
    clearTimeout(timer.current);
    if (tip.current?.matches(':popover-open')) tip.current.hidePopover();
  };
  const show = () => {
    if (tip.current && !tip.current.matches(':popover-open')) tip.current.showPopover();
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <span
      className="fb-tip-host"
      style={{ anchorName: name } as CSSProperties}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(timer.current);
        timer.current = setTimeout(show, WAIT);
      }}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => {
        if (!e.target.matches(':focus-visible')) return;
        clearTimeout(timer.current);
        timer.current = setTimeout(show);
      }}
      onBlur={hide}
      onKeyDown={(e: KeyboardEvent) => e.key === 'Escape' && hide()}
    >
      {children}
      <span ref={tip} popover="manual" className="fb-tip" aria-hidden="true" style={{ positionAnchor: name } as CSSProperties}>
        {text}
        {hint && <Kbd>{hint}</Kbd>}
      </span>
    </span>
  );
}
