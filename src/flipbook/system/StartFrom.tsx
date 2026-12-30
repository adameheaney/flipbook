import { Check, SwatchBook } from '../icons';
import { TextLink } from '../ui';
import { Colors } from './Colors';
import { countsLine, usable } from './saved';
import { useSystems } from './useSystems';

export function StartStep({ id, onPick }: { id: string; onPick: (id: string) => void }) {
  const systems = usable(useSystems().data?.systems);
  return (
    <section className="fb-setup-page" data-step="start">
      <h1>Start from a design system?</h1>
      <p>Use one you saved from another project, or make a new look for this one.</p>
      <div className="fb-starts" role="group" aria-label="Start from">
        <button type="button" aria-pressed={!id} onClick={() => onPick('')}>
          <b>Start fresh</b>
          <span>Your agent draws three looks, and you pick one</span>
          {!id && <i><Check aria-hidden /></i>}
        </button>
        {systems.map((s) => (
          <button key={s.id} type="button" aria-pressed={s.id === id} onClick={() => onPick(s.id)}>
            <b>{s.name}</b>
            <span>{countsLine(s)}</span>
            {s.colors.length > 0 && <Colors colors={s.colors} most={6} />}
            {s.id === id && <i><Check aria-hidden /></i>}
          </button>
        ))}
      </div>
      <small>It gets its own copy. What you change in one never changes the other.</small>
    </section>
  );
}

export function StartFrom({ id, onChange, onClear }: { id: string; onChange: () => void; onClear: () => void }) {
  const { data } = useSystems();
  if (!id || !data) return null;
  const at = usable(data.systems).find((s) => s.id === id);
  return (
    <small className="fb-setup-where">
      <SwatchBook aria-hidden />
      <span>{at ? `Starts from ${at.name}${at.tokens || at.items.length ? ', so there is no look to pick' : ''}` : 'The design system you picked is not saved any more'}</span>
      <TextLink onClick={at ? onChange : onClear}>{at ? 'Change' : 'Start fresh'}</TextLink>
    </small>
  );
}
