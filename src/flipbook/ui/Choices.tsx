import { useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { Icon } from './Button';
import { moveTo } from './keys';
import { Tooltip } from './Tooltip';

export type Segment<T extends string> = { id: T; label: string; icon?: Icon; disabled?: boolean };
type SegmentsProps<T extends string> = { label: string; value: T; options: Segment<T>[]; onChange: (id: T) => void };

export function Segments<T extends string>({ label, value, options, onChange }: SegmentsProps<T>) {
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
    <div ref={box} className="fb-seg" role="radiogroup" aria-label={label} onKeyDown={keys}>
      {options.map((o, i) => {
        const on = i === at;
        const Face = o.icon;
        const one = (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={Face ? o.label : undefined}
            tabIndex={i === stop ? 0 : -1}
            disabled={o.disabled}
            onClick={() => !on && onChange(o.id)}
          >
            {Face ? <Face aria-hidden /> : o.label}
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
