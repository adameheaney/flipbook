import type { CSSProperties } from 'react';
import type { Values } from './options';

const WORDS = [['page-title', 'A page title'], ['section-title', 'A section title'], ['body', 'The words you read most, set the way they appear on a page.'], ['caption', 'A small note under something']];

export function SampleSheet({ values: v }: { values: Values }) {
  const get = (name: string, or: string) => v[name] || or;
  const text = get('color-text', '#1a1a1a');
  const bg = get('color-bg', '#ffffff');
  const line = `${get('border-width', '1px')} solid ${get('color-border', 'currentColor')}`;
  const accent = get('color-accent', text);
  const corner = get('control-radius', '6px');
  const muted = get('color-text-muted', text);
  const style = (s: string): CSSProperties => ({ fontFamily: get(/title/.test(s) ? 'font-family-heading' : 'font-family-sans', get('font-family-sans', 'system-ui')), fontSize: v[`text-${s}-size`], fontWeight: v[`text-${s}-weight`] as CSSProperties['fontWeight'], lineHeight: v[`text-${s}-line`], margin: 0 });
  const control: CSSProperties = { ...style('label'), display: 'inline-flex', alignItems: 'center', height: get('control-height-md', '36px'), paddingInline: get('control-padding-inline-md', '14px'), borderRadius: corner };
  const gap = get('gap-related', '12px');
  const tones = ['danger', 'success', 'warning', 'info'].filter((s) => v[`color-${s}`] || v[`color-${s}-text`]);
  return (
    <div className="fb-sample" style={{ background: bg, color: text, padding: get('inset-lg', '24px'), display: 'grid', gap: get('gap-group', '20px'), alignContent: 'start' }}>
      <div style={{ display: 'grid', gap }}>
        {WORDS.map(([s, words]) => (
          <p key={s} style={{ ...style(s), color: s === 'caption' ? muted : undefined }}>
            {words}
          </p>
        ))}
      </div>
      <div style={{ display: 'grid', gap, padding: get('inset-md', '16px'), background: get('color-surface', bg), border: line, borderRadius: get('surface-radius', corner), boxShadow: v['shadow-card'] }}>
        <p style={{ ...style('card-title') }}>A card</p>
        <p style={{ ...style('body'), color: muted }}>With quieter words under its title.</p>
        <span style={{ ...control, ...style('body'), background: get('color-surface-sunken', 'transparent'), border: line }}>Something typed</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: get('control-gap', '8px') }}>
          <span style={{ ...control, background: accent, color: get('color-on-accent', bg) }}>Save changes</span>
          <span style={{ ...control, border: line }}>Cancel</span>
        </div>
      </div>
      {tones.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap }}>
          {tones.map((s) => (
            <span key={s} style={{ ...style('caption'), padding: '3px 10px', borderRadius: corner, background: v[`color-${s}-soft`], color: get(`color-${s}-text`, v[`color-${s}`]) }}>
              {s[0].toUpperCase() + s.slice(1)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
