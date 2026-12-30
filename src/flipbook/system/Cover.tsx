import type { CSSProperties } from 'react';
import { lookOf } from '../setup/look';
import type { System } from './saved';
import { useMode } from './useSystems';

export function Cover({ system: s }: { system: System }) {
  const mode = useMode();
  const look = lookOf(s.look?.[mode] ?? {});
  const style = Object.fromEntries(Object.entries(look).map(([k, v]) => [`--fb-look-${k}`, v])) as CSSProperties;
  return (
    <div className="fb-system-cover" style={style} aria-hidden="true">
      <div className="fb-system-cover-type">
        <b>Aa</b>
        {s.fonts.length > 0 && <span>{s.fonts.slice(0, 2).join(' and ')}</span>}
      </div>
      <div className="fb-system-cover-kit">
        <span className="fb-system-cover-field">Search</span>
        <div>
          <span className="fb-system-cover-btn">Continue</span>
          <span className="fb-system-cover-btn" data-quiet="">Cancel</span>
        </div>
      </div>
      {s.colors.length > 0 && <div className="fb-system-cover-inks">{s.colors.map((c) => <i key={c.name} style={{ backgroundColor: c[mode] }} />)}</div>}
    </div>
  );
}
