import type { CSSProperties, ReactNode } from 'react';
import type { Theme } from '../../types';
import { SHOWN } from './sheets';

type Get = (name: string, or?: string) => string;
type HalfProps = { get: Get; at: string };

const Part = ({ of, at, style, children }: { of: string[]; at: string; style?: CSSProperties; children?: ReactNode }) => (
  <div className="fb-shown-part" data-on={of.includes(at) || undefined} style={style}>
    {children}
    {of.includes(at) && <em>Editing</em>}
  </div>
);

function Surfaces({ get, at }: HalfProps) {
  const quiet = { color: get('text-muted', get('text')) };
  const line = `1px solid ${get('border', 'transparent')}`;
  const inside = ['surface', 'surface-sunken', 'surface-raised', 'surface-inverse', 'surface-disabled'].some((n) => get(n));
  return (
    <Part of={['bg']} at={at} style={{ background: get('bg'), padding: 10 }}>
      <span style={quiet}>Page</span>
      {inside && (
        <Part of={get('surface') ? ['surface'] : []} at={at} style={{ background: get('surface', get('bg')), border: line, padding: 10 }}>
          {get('surface') && <span style={quiet}>Surface</span>}
          {get('surface-sunken') && <Part of={['surface-sunken']} at={at} style={{ background: get('surface-sunken'), padding: '7px 10px', ...quiet }}>Sunken</Part>}
          <div className="fb-shown-row">
            {get('surface-raised') && <Part of={['surface-raised']} at={at} style={{ background: get('surface-raised'), border: line, boxShadow: '0 3px 10px rgb(0 0 0 / 0.14)' }}>Raised</Part>}
            {get('surface-inverse') && <Part of={['surface-inverse']} at={at} style={{ background: get('surface-inverse'), color: get('text-inverse', get('bg')) }}>Inverse</Part>}
            {get('surface-disabled') && <Part of={['surface-disabled']} at={at} style={{ background: get('surface-disabled'), color: get('text-disabled', get('text')) }}>Disabled</Part>}
          </div>
        </Part>
      )}
      <div className="fb-shown-row">
        {get('skeleton') && (
          <Part of={['skeleton']} at={at} style={quiet}>
            Skeleton
            <i style={{ background: get('skeleton') }} />
          </Part>
        )}
        {get('backdrop') && (
          <Part of={['backdrop']} at={at} style={{ border: line, background: `linear-gradient(${get('backdrop')} 0 0), ${get('surface-raised', get('bg'))}` }}>
            <span style={{ padding: '1px 6px', borderRadius: 5, background: get('surface-raised', get('bg')) }}>Backdrop</span>
          </Part>
        )}
      </div>
    </Part>
  );
}

const LINES = [['text', 'Revenue grew'], ['text-muted', 'Two are overdue'], ['text-subtle', 'Add a short note'], ['text-disabled', 'Not available'], ['link', 'See the accounts']];

const Texts = ({ get, at }: HalfProps) => (
  <div className="fb-shown-list">
    {LINES.filter(([n]) => get(n)).map(([n, words]) => (
      <Part key={n} of={[n]} at={at} style={{ color: get(n), textDecoration: n === 'link' ? 'underline' : undefined }}>{words}</Part>
    ))}
    {get('text-inverse') && <Part of={['text-inverse']} at={at} style={{ background: get('surface-inverse', get('text')), color: get('text-inverse') }}>Copied</Part>}
  </div>
);

const Lines = ({ get, at }: HalfProps) => (
  <div className="fb-shown-list">
    {get('border') && <Part of={['border']} at={at} style={{ border: `1px solid ${get('border')}` }}>A card</Part>}
    {get('border-strong') && <Part of={['border-strong']} at={at} style={{ border: `1px solid ${get('border-strong')}` }}>A field</Part>}
    {get('focus') && <Part of={['focus']} at={at} style={{ border: `1px solid ${get('border-strong', get('border', 'transparent'))}`, boxShadow: `0 0 0 2px ${get('focus')}` }}>A field in focus</Part>}
  </div>
);

const Accent = ({ get, at }: HalfProps) => {
  const fill = (name: string, words: string, more: string[] = []) => get(name) && <Part of={[name, ...more]} at={at} style={{ background: get(name), color: get('on-accent', get('bg')) }}>{words}</Part>;
  return (
    <div className="fb-shown-list">
      {fill('accent', 'Save product', ['on-accent'])}
      {fill('accent-hover', 'Under the pointer')}
      {fill('accent-pressed', 'Pressed')}
      {(get('accent-soft') || get('accent-text')) && <Part of={['accent-soft', 'accent-text']} at={at} style={{ background: get('accent-soft'), color: get('accent-text', get('text')) }}>Selected row</Part>}
    </div>
  );
};

const TONES = [['danger', '×', 'Not paid'], ['success', '✓', 'Paid'], ['warning', '!', 'Due soon'], ['info', 'i', 'New plan']];

const Status = ({ get, at }: HalfProps) => (
  <div className="fb-shown-list">
    {TONES.filter(([n]) => get(n) || get(`${n}-text`)).map(([n, sign, words]) => (
      <Part key={n} of={[n, `on-${n}`, `${n}-soft`, `${n}-text`, `${n}-border`]} at={at} style={{ display: 'flex', alignItems: 'center', gap: 7, background: get(`${n}-soft`), border: `1px solid ${get(`${n}-border`, 'transparent')}`, color: get(`${n}-text`, get('text')) }}>
        {get(n) && <b style={{ background: get(n), color: get(`on-${n}`, get('bg')) }}>{sign}</b>}
        <span>{words}</span>
      </Part>
    ))}
    {get('danger-hover') && <Part of={['danger-hover']} at={at} style={{ background: get('danger-hover'), color: get('on-danger', get('bg')) }}>Delete</Part>}
  </div>
);

const DRAWN = { surfaces: Surfaces, 'text-colors': Texts, lines: Lines, accent: Accent, status: Status };

export function Shown({ group, at, modes, get }: { group: string; at: string; modes: Theme[]; get: (name: string, mode: Theme) => string }) {
  if (!SHOWN.has(group)) return null;
  const Half = DRAWN[group as keyof typeof DRAWN];
  return (
    <figure className="fb-shown" data-group={group} aria-hidden="true">
      <figcaption>In use</figcaption>
      <div>
        {modes.map((mode) => {
          const read: Get = (name, or = '') => get(name, mode) || or;
          return (
            <div key={mode} className="fb-shown-half" style={{ '--fb-mark': read('text', 'var(--color-text)'), '--fb-mark-ink': read('bg', 'var(--color-surface)'), background: read('bg', 'var(--color-surface)'), color: read('text', 'var(--color-text)') } as CSSProperties}>
              <Half get={read} at={at} />
            </div>
          );
        })}
      </div>
    </figure>
  );
}
