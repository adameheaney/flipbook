import { useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { Icon } from './Button';
import { moveTo } from './keys';
import { Tooltip } from './Tooltip';

export type Segment<T extends string> = { id: T; label: string; icon?: Icon; count?: number; disabled?: boolean };
type SegmentsProps<T extends string> = { label: string; value: T; options: Segment<T>[]; onChange: (id: T) => void; panel?: string };

export function Segments<T extends string>({ label, value, options, onChange, panel }: SegmentsProps<T>) {
  const box = useRef<HTMLDivElement>(null);
  const at = options.findIndex((o) => o.id === value);
  const stop = at >= 0 && !options[at].disabled ? at : moveTo('Home', -1, options);
  const keys = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const to = moveTo(e.key, at, options);
    if (to < 0) return;
    e.preventDefault();
    box.current?.querySelectorAll('button')[to]?.focus();
    if (to !== at) onChange(options[to].id);
  };
  return (
    <div ref={box} className="fb-seg" role={panel ? 'tablist' : 'radiogroup'} aria-label={label} onKeyDown={keys}>
      {options.map((o, i) => {
        const on = i === at;
        const Face = o.icon;
        const one = (
          <button
            key={o.id}
            type="button"
            id={panel && `${panel}-${o.id}`}
            role={panel ? 'tab' : 'radio'}
            aria-checked={panel ? undefined : on}
            aria-selected={panel ? on : undefined}
            aria-controls={panel && on ? panel : undefined}
            aria-label={Face ? [o.label, o.count].filter((x) => x !== undefined).join(' ') : undefined}
            tabIndex={i === stop ? 0 : -1}
            disabled={o.disabled}
            onClick={() => !on && onChange(o.id)}
          >
            {Face ? <Face aria-hidden /> : o.label}
            {o.count !== undefined && <small>{o.count}</small>}
          </button>
        );
        return Face ? <Tooltip key={o.id} text={o.label}>{one}</Tooltip> : one;
      })}
    </div>
  );
}

export function Chip({ on, onClick, disabled, children }: { on: boolean; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" className="fb-chip" aria-pressed={on} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

export function Switch({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" className="fb-switch" aria-label={label} aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}>
      <i />
    </button>
  );
}
