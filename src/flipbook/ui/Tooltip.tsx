import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Kbd } from './Bits';
import { createTipTimer } from './tipTimer';

export function Tooltip({ text, hint, children }: { text: string; hint?: string; children: ReactNode }) {
  const name = `--fb${useId().replace(/\W/g, '')}`;
  const tip = useRef<HTMLSpanElement>(null);
  const [timer] = useState(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && made.close();
    const made = createTipTimer(
      () => {
        if (!tip.current || tip.current.matches(':popover-open')) return;
        tip.current.showPopover();
        window.addEventListener('keydown', esc, true);
      },
      () => {
        window.removeEventListener('keydown', esc, true);
        if (tip.current?.matches(':popover-open')) tip.current.hidePopover();
      },
    );
    return made;
  });
  useEffect(() => timer.close, [timer]);
  return (
    <span
      className="fb-tip-host"
      style={{ anchorName: name } as CSSProperties}
      onPointerEnter={(e) => e.pointerType === 'mouse' && timer.enter()}
      onPointerLeave={timer.leave}
      onPointerDown={timer.close}
      onFocus={(e) => e.target.matches(':focus-visible') && timer.focus()}
      onBlur={timer.close}
    >
      {children}
      <span ref={tip} popover="manual" className="fb-tip" aria-hidden="true" style={{ positionAnchor: name } as CSSProperties}>
        {text}
        {hint && <Kbd>{hint}</Kbd>}
      </span>
    </span>
  );
}
