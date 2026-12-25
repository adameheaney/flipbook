import { useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown } from '../icons';
import type { Icon } from './Button';
import { Tooltip } from './Tooltip';

type PopoverProps = { label: string; icon: Icon; title?: string; text?: string; short?: string; bad?: boolean; wide?: boolean; end?: boolean; children: (close: () => void) => ReactNode };

export function Popover({ label, icon: Face, title, text, short, bad, wide, end, children }: PopoverProps) {
  const id = useId();
  const name = `--fb${id.replace(/\W/g, '')}p`;
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const trigger = (
    <button type="button" className={bad ? 'fb-found' : text ? 'fb-menu-btn' : 'fb-icon'} style={{ anchorName: name } as CSSProperties} popoverTarget={id} aria-label={text && text !== label ? `${label}: ${text}` : label} aria-haspopup="dialog" aria-expanded={open} aria-pressed={text ? undefined : open || undefined}>
      <Face aria-hidden />
      {short && short !== text ? (
        <>
          <span className="fb-menu-long">{text}</span>
          <span className="fb-menu-short">{short}</span>
        </>
      ) : text}
      {text && !bad && <ChevronDown aria-hidden />}
    </button>
  );
  return (
    <>
      {text ? trigger : <Tooltip text={label}>{trigger}</Tooltip>}
      <div
        ref={box}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={title ?? label}
        className="fb-menu fb-pop"
        data-wide={wide || undefined}
        data-end={end || undefined}
        style={{ positionAnchor: name } as CSSProperties}
        onToggle={(e) => {
          const now = e.newState === 'open';
          flushSync(() => setOpen(now));
          if (now) box.current?.querySelector<HTMLElement>('textarea, input')?.focus();
        }}
      >
        {title && <b>{title}</b>}
        {open && children(() => box.current?.hidePopover())}
      </div>
    </>
  );
}
