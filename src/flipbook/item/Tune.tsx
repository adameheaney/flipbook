import type { Kind } from '../../types';
import { knobValue } from '../../tuning';
import { controlAsk } from '../shell/asks';
import { useTools } from '../shell/context';
import { spoken } from '../shell/places';
import { Button, Chip, Slider, TextLink } from '../ui';
import { Fold } from './Fold';
import type { Tuning } from './tunes';
import { useDoing } from './useDoing';
import { agentLabel } from '../shell/agentApps';
import { useAgentApp, useToAgent } from '../shell/ForAgent';

const unitOf = (unit = '') => (/^[a-z]{3,}$/i.test(unit) ? ` ${unit}` : unit);

export function Tune({ tuning, kind, name, note, again }: { tuning: Tuning; kind: Kind; name: string; note: string; again: () => Promise<void> }) {
  const { api, live, tunes, toasts } = useTools();
  const toAgent = useToAgent();
  const app = useAgentApp();
  const { busy, doing, back, undoStep } = useDoing(again);
  const { key, knobs, values, changed, keeps } = tuning;
  if (!knobs.length) return null;
  const keep = () =>
    doing('keep', async () => {
      const { step, tuned } = await api.post<{ step?: string; tuned: string[] }>('knobs', { kind, name, knobs: values });
      if (!tuned.length) return toasts.show({ text: 'This tuning can’t be kept: the design’s styles don’t set it. Ask your agent to fix the control.', bad: true, action: { label: agentLabel(app), run: () => toAgent(controlAsk(kind, name, knobs.filter((k) => values[k.id] !== undefined && values[k.id] !== k.default).map((k) => k.label || k.id))) } });
      await live.retry();
      tunes.drop(key, values);
      back(`${spoken(name)} keeps your tuning`, undoStep(step));
    });
  return (
    <Fold id={kind === 'component' ? 'tune' : 'tune-scene'} title="Tune" note={changed ? 'Changed' : `${knobs.length} ${knobs.length === 1 ? 'control' : 'controls'}`} start={kind !== 'component'}>
      <section className="fb-tune">
        {knobs.map((k) => {
          const label = k.label || k.id;
          if (k.type !== 'select') return <Slider key={k.id} label={label} value={Number(knobValue(k, values))} min={k.min!} max={k.max!} step={k.step} unit={unitOf(k.unit)} help={k.description?.trim()} onChange={(v) => tunes.set(key, k.id, v)} />;
          const at = String(knobValue(k, values));
          return (
            <div key={k.id} className="fb-slider" role="group" aria-label={label}>
              <b>{label}</b>
              <div className="fb-chips">
                {k.options!.map((o) => (
                  <Chip key={o.value} on={o.value === at} onClick={() => tunes.set(key, k.id, o.value)}>{o.label}</Chip>
                ))}
              </div>
              {k.description && <p>{k.description.trim()}</p>}
            </div>
          );
        })}
        {changed && <TextLink onClick={() => tunes.clear(key)}>Put back</TextLink>}
        {changed && keeps && <Button look="main" busy={busy === 'keep'} onClick={keep}>Keep it like this</Button>}
        {changed && !keeps && note && <p>{note}</p>}
      </section>
    </Fold>
  );
}
