import { useMemo } from 'react';
import type { ReactNode } from 'react';
import type { Spec } from '../../types';
import { spoken } from '../shell/places';
import { Button, Chip, Field, Segments, Switch } from '../ui';
import { heldStates, isPlayed, optionsOf, playWith, withOption, withState, type Option } from './play';
import { useReacts } from './reacts';
import type { Playing } from './usePlay';

const FEW = 3;
const SHORT = 22;
const said = (choice: unknown) => (typeof choice === 'boolean' ? (choice ? 'Yes' : 'No') : typeof choice === 'number' ? String(choice) : spoken(String(choice).replaceAll('-', ' ')) || 'None');

function Control({ option, set }: { option: Option; set: (value: unknown) => void }) {
  const { label, about, kind, choices, value } = option;
  if (kind === 'switch') {
    return (
      <div className="fb-opt" title={about || undefined}>
        <span>{label}</span>
        <Switch label={label} on={Boolean(value)} onChange={set} />
      </div>
    );
  }
  if (kind === 'choice') {
    const tight = choices.length <= FEW && choices.map(said).join('').length <= SHORT;
    return (
      <div className="fb-opt" data-wide={!tight || undefined} title={about || undefined}>
        <span>{label}</span>
        {tight ? (
          <Segments label={label} value={String(value)} onChange={(id) => set(choices.find((c) => String(c) === id))} options={choices.map((c) => ({ id: String(c), label: said(c) }))} />
        ) : (
          <div className="fb-chips" role="group" aria-label={label}>
            {choices.map((c) => <Chip key={String(c)} on={c === value} onClick={() => set(c)}>{said(c)}</Chip>)}
          </div>
        )}
      </div>
    );
  }
  const text = value === undefined || value === null ? '' : String(value);
  if (kind === 'number') return <Field label={label} type="number" placeholder="As it comes" value={text} onChange={(v) => set(v === '' ? undefined : Number(v))} />;
  return <Field label={label} placeholder="As it comes" value={text} onChange={set} />;
}

export function PlayPanel({ spec, dir, playing, save }: { spec: Spec | null; dir: string; playing: Playing; save?: ReactNode }) {
  const { play, setPlay } = playing;
  const reacts = useReacts(dir);
  const states = useMemo(() => heldStates(spec, reacts, play), [spec, reacts, play]);
  const options = useMemo(() => optionsOf(spec, play), [spec, play]);
  if (!spec) return null;
  return (
    <>
      {states.length > 0 && (
        <section>
          <h3>Hold it in a state</h3>
          <div className="fb-chips">
            {states.map((s) => <Chip key={s.id} on={play.states.includes(s.id)} onClick={() => setPlay(withState(spec, play, s.id))}>{s.label}</Chip>)}
          </div>
        </section>
      )}
      {options.length > 0 && (
        <section>
          <h3>Options</h3>
          <div className="fb-opts">
            {options.map((o) => <Control key={o.name} option={o} set={(value) => setPlay(withOption(spec, play, o.name, value))} />)}
          </div>
        </section>
      )}
      {isPlayed(play) && (
        <div className="fb-side-do">
          {save}
          <Button onClick={() => setPlay(playWith(play.example))}>Reset</Button>
        </div>
      )}
    </>
  );
}
