import type { Values } from './options';

export const Swatches = ({ values: v }: { values: Values }) => (
  <div className="fb-thumb fb-token-dots" style={{ background: v['color-bg'] }}>
    {['color-text', 'color-accent', 'color-surface'].map((n) => <i key={n} style={{ background: v[n] }} />)}
  </div>
);
