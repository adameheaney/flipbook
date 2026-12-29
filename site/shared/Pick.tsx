import type { ReactNode } from 'react';

export function Pick<T extends string>({ label, options, at, onPick }: { label: string; options: { id: T; name: string; icon?: ReactNode }[]; at: T; onPick: (id: T) => void }) {
  return (
    <fieldset className="site-pick">
      <legend>{label}</legend>
      {options.map(({ id, name, icon }) => <label key={id}><input type="radio" name={label} checked={id === at} onChange={() => onPick(id)} /><span>{icon}{name}</span></label>)}
    </fieldset>
  );
}
