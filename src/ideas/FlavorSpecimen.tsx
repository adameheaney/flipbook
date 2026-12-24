import type { Specimen } from '../directionCatalog';
import './specimen.css';

const SPECIMEN_KEYS = new Set(['face', 'weight', 'caps', 'radius', 'border', 'shadow', 'fill', 'density', 'align']);

export function FlavorSpecimen({ specimen }: { specimen?: Specimen }) {
  const s = specimen || {};
  const marks = Object.keys(s).filter((k) => !SPECIMEN_KEYS.has(k) && s[k]).join(' ');
  return (
    <span className="st-flav" aria-hidden="true" data-face={s.face || 'sans'} data-radius={s.radius || 'md'} data-border={s.border || 'none'} data-shadow={s.shadow || 'none'} data-fill={s.fill || 'surface'} data-density={s.density || 'normal'} data-align={s.align || 'start'} data-marks={marks || undefined}>
      <span className="st-flav-card">
        <span className="st-flav-aa" style={{ fontWeight: s.weight || 600 }}>
          {s.caps ? 'AA' : 'Aa'}
        </span>
        <span className="st-flav-lines">
          <i />
          <i />
        </span>
        <span className="st-flav-chip" />
      </span>
    </span>
  );
}
