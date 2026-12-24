import { useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { Icon } from './Button';
import { Tooltip } from './Tooltip';

type PopoverProps = { label: string; icon: Icon; title: string; children: (close: () => void) => ReactNode };

export function Popover({ label, icon: Face, title, children }: PopoverProps) {
  const id = useId();
  const name = `--fb${id.replace(/\W/g, '')}p`;
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tooltip text={label}>
        <button type="button" className="fb-icon" style={{ anchorName: name } as CSSProperties} popoverTarget={id} aria-label={label} aria-haspopup="dialog" aria-expanded={open} aria-pressed={open || undefined}>
          <Face aria-hidden />
        </button>
      </Tooltip>
      <div
        ref={box}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={title}
        className="fb-menu fb-pop"
        style={{ positionAnchor: name } as CSSProperties}
        onToggle={(e) => {
          const now = e.newState === 'open';
          flushSync(() => setOpen(now));
          if (now) box.current?.querySelector<HTMLElement>('textarea, input')?.focus();
        }}
      >
        <b>{title}</b>
        {open && children(() => box.current?.hidePopover())}
      </div>
    </>
  );
}
