import { Fragment, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { Check, ChevronDown } from '../icons';
import { Tooltip } from './Tooltip';
import type { Icon } from './Button';
import { moveTo, typedTo } from './keys';

export type MenuItem = { id: string; label: string; icon?: Icon; face?: ReactNode; sub?: string; note?: string; checked?: boolean; danger?: boolean; disabled?: boolean; rule?: boolean; run: () => void };
export const ruled = (items: MenuItem[]) => items.map((x, i) => (i === 0 ? { ...x, rule: true } : x));

type MenuProps = { label: string; items: MenuItem[]; icon?: Icon; text?: string; face?: ReactNode; beside?: boolean; end?: boolean; disabled?: boolean; title?: string; ticks?: boolean };

export function Menu({ label, items, icon: Face, text, face, beside, end, disabled, title, ticks }: MenuProps) {
  const id = useId();
  const name = `--fb${id.replace(/\W/g, '')}m`;
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const rows = () => [...(list.current?.querySelectorAll('button') ?? [])];
  const land = () => {
    const at = items.findIndex((x) => x.checked && !x.disabled);
    rows()[at < 0 ? moveTo('Home', -1, items) : at]?.focus();
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Tab') return list.current?.hidePopover();
    const at = rows().indexOf(document.activeElement as HTMLButtonElement);
    const to = e.ctrlKey || e.metaKey || e.altKey ? -1 : Math.max(moveTo(e.key, at, items), typedTo(e.key, at, items));
    if (to < 0) return;
    e.preventDefault();
    rows()[to].focus();
  };
  const trigger = (
    <button
      type="button"
      className={text ? 'fb-menu-btn' : face ? 'fb-menu-face' : 'fb-icon'}
      style={{ anchorName: name } as CSSProperties}
      popoverTarget={id}
      disabled={disabled}
      aria-label={text ? `${label}: ${text}` : label}
      aria-haspopup="menu"
      aria-expanded={open}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' || open) return;
        e.preventDefault();
        list.current?.showPopover();
      }}
    >
      {Face && <Face aria-hidden />}
      {face}
      {text && <span>{text}</span>}
      {text && <ChevronDown aria-hidden />}
    </button>
  );
  return (
    <>
      {text ? trigger : <Tooltip text={label}>{trigger}</Tooltip>}
      <div
        ref={list}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        className="fb-menu"
        data-beside={beside || undefined}
        data-end={end || undefined}
        data-ticks={ticks || undefined}
        style={{ positionAnchor: name } as CSSProperties}
        onKeyDown={keys}
        onToggle={(e) => {
          const now = e.newState === 'open';
          setOpen(now);
          if (now) land();
        }}
      >
        {title && <b aria-hidden="true">{title}</b>}
        {items.map((x) => (
          <Fragment key={x.id}>
            {x.rule && <hr />}
            <button
              type="button"
              role={x.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={x.checked}
              tabIndex={-1}
              disabled={x.disabled}
              data-danger={x.danger || undefined}
              onClick={() => {
                list.current?.hidePopover();
                x.run();
              }}
            >
              {x.icon && <x.icon aria-hidden />}
              {x.face && <span className="fb-menu-tile">{x.face}</span>}
              <span>
                {x.label}
                {x.sub && <small>{x.sub}</small>}
              </span>
              {x.note && <small>{x.note}</small>}
              {ticks && x.checked && <Check aria-hidden />}
            </button>
          </Fragment>
        ))}
      </div>
    </>
  );
}
