import { useId, useRef } from 'react';
import type { CSSProperties, InputHTMLAttributes, KeyboardEvent, ReactNode, Ref, TextareaHTMLAttributes } from 'react';
import { Search, X } from '../icons';
import { Kbd } from './Bits';
import { IconButton } from './Button';

type Native = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'className' | 'style' | 'id' | 'size'>;
export type FieldProps = Native & {
  label: string;
  value: string;
  onChange: (value: string) => void;
  help?: ReactNode;
  error?: string;
  rows?: number;
  onEnter?: () => void;
  ref?: Ref<HTMLInputElement | HTMLTextAreaElement>;
};

export function Field({ label, value, onChange, help, error, rows, onEnter, onKeyDown, ref, ...rest }: FieldProps) {
  const id = useId();
  const said = error || help;
  const shared = { autoComplete: 'off', ...rest, id, value, 'aria-invalid': error ? true : rest['aria-invalid'], 'aria-describedby': said ? `${id}-said` : rest['aria-describedby'] };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || !onEnter || e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    if (rows && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    onEnter();
  };
  return (
    <div className="fb-field">
      <label htmlFor={id}>{label}</label>
      {rows ? (
        <textarea {...(shared as TextareaHTMLAttributes<HTMLTextAreaElement>)} ref={ref as Ref<HTMLTextAreaElement>} rows={rows} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => keys(e as unknown as KeyboardEvent<HTMLInputElement>)} />
      ) : (
        <input type="text" {...shared} ref={ref as Ref<HTMLInputElement>} onChange={(e) => onChange(e.target.value)} onKeyDown={keys} />
      )}
      {said && (
        <p id={`${id}-said`} data-bad={error ? true : undefined} role={error ? 'alert' : undefined}>
          {said}
        </p>
      )}
    </div>
  );
}

export function SearchField({ label, value, hint, onChange }: { label: string; value: string; hint?: string; onChange: (value: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const clear = () => {
    onChange('');
    input.current?.focus();
  };
  return (
    <div className="fb-find" onClick={(e) => e.target === e.currentTarget && input.current?.focus()}>
      <Search aria-hidden />
      <input
        ref={input}
        type="text"
        role="searchbox"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !value) return;
          e.preventDefault();
          e.stopPropagation();
          onChange('');
        }}
      />
      {value ? <IconButton label="Clear" icon={X} onClick={clear} /> : hint && <Kbd>{hint}</Kbd>}
    </div>
  );
}

type SliderProps = { label: string; value: number; min: number; max: number; step?: number; unit?: string; help?: string; onChange: (value: number) => void };

export function Slider({ label, value, min, max, step = 1, unit = '', help, onChange }: SliderProps) {
  const id = useId();
  const at = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <div className="fb-slider">
      <label htmlFor={id}>
        {label}
        <output htmlFor={id}>{`${value}${unit}`}</output>
      </label>
      <input id={id} type="range" style={{ '--fb-at': `${at}%` } as CSSProperties} min={min} max={max} step={step} value={value} aria-valuetext={`${value}${unit}`} aria-describedby={help ? `${id}-said` : undefined} onChange={(e) => onChange(Number(e.target.value))} />
      {help && <p id={`${id}-said`}>{help}</p>}
    </div>
  );
}
