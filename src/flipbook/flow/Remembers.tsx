import type { KeptValue } from '../../types';
import { Eraser, RotateCcw } from '../icons';
import { spoken } from '../shell/places';
import { Button } from '../ui';
import type { Kept } from '../../flowSteps';

type OneProps = { label: string; like: KeptValue; value: KeptValue | undefined; onChange: (value: KeptValue | undefined) => void };

function One({ label, like, value, onChange }: OneProps) {
  if (typeof like === 'boolean') {
    return (
      <label>
        {label}
        <select value={value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value ? e.target.value === 'true' : undefined)}>
          <option value="">Nothing yet</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
      </label>
    );
  }
  const number = typeof like === 'number';
  const change = (text: string) => onChange(number ? (text === '' || !Number.isFinite(Number(text)) ? undefined : Number(text)) : text);
  return (
    <label>
      {label}
      <input type={number ? 'number' : 'text'} step="any" maxLength={500} autoComplete="off" placeholder="Nothing yet" value={value === undefined ? '' : String(value)} onChange={(e) => change(e.target.value)} />
    </label>
  );
}

export function Remembers({ sample, kept, onChange }: { sample: Kept; kept: Kept; onChange: (kept: Kept) => void }) {
  const keys = [...new Set([...Object.keys(sample), ...Object.keys(kept)])];
  if (!keys.length) return null;
  const none = !Object.values(kept).some((v) => v !== '');
  const set = (key: string, value: KeptValue | undefined) => {
    const { [key]: _, ...rest } = kept;
    onChange(value === undefined ? rest : { ...rest, [key]: value });
  };
  return (
    <section className="fb-flow-kept" aria-label="What the pages remember">
      <h2>Remembers</h2>
      <div>
        {keys.map((key) => <One key={key} label={spoken(key.replace(/[._-]+/g, ' '))} like={sample[key] ?? kept[key]} value={kept[key]} onChange={(value) => set(key, value)} />)}
      </div>
      {none ? <Button icon={RotateCcw} disabled={!Object.keys(sample).length} onClick={() => onChange(sample)}>Fill in</Button> : <Button icon={Eraser} onClick={() => onChange({})}>Clear</Button>}
    </section>
  );
}
