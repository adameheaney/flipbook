import { useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PICKS, PLANS, Posts, Settings, type Pick } from '../shared/Example';
import { Pile, beside, byArrows } from '../shared/Pile';

const ACCENTS = [['Blue', '#2f5bd8'], ['Green', '#0f7a5f'], ['Red', '#b4372f'], ['Plum', '#8a2f6b'], ['Orange', '#a85400']];
const Shot = ({ children }: { children: ReactNode }) => <span className="site-shot"><span>{children}</span></span>;

export function Flips() {
  const [at, setAt] = useState<Pick>('a');
  return (
    <div className="site-flips" onKeyDown={byArrows(PICKS, at, setAt)}>
      <div><Pile ids={PICKS} at={at} draw={(id) => <Shot><Settings of={id} /></Shot>} /></div>
      <div>
        <button type="button" aria-label="Previous design" onClick={() => setAt(beside(PICKS, at, -1))}><ChevronLeft aria-hidden /></button>
        <p aria-live="polite"><b>{at.toUpperCase()}</b> {PLANS[at].name}</p>
        <button type="button" aria-label="Next design" onClick={() => setAt(beside(PICKS, at, 1))}><ChevronRight aria-hidden /></button>
      </div>
    </div>
  );
}

export function Match({ accent = 0 }: { accent?: number }) {
  const [at, setAt] = useState(accent);
  return (
    <section className="site-in site-match" data-part="match">
      <div>
        <h2>One decision, every screen</h2>
        <p>What you approve is saved as your design system. Change a color there and the designs that use it change too. Try it.</p>
        <div role="group" aria-label="Main color">{ACCENTS.map(([name, hex], i) => <button key={name} type="button" aria-label={name} aria-pressed={i === at} style={{ background: hex }} onClick={() => setAt(i)} />)}</div>
      </div>
      <div inert aria-hidden="true" style={{ '--ds-ex-accent': ACCENTS[at][1] } as CSSProperties}><Shot><Posts /></Shot><Shot><Settings of="c" /></Shot></div>
    </section>
  );
}

export function Kept() {
  const [at, setAt] = useState<Pick>('c');
  return (
    <section className="site-in site-kept" data-part="quicker">
      <div>
        <div>
          <div inert aria-hidden="true"><Shot><Settings of="a" /></Shot></div>
          <div><Pile ids={PICKS} at={at} draw={(id) => <Shot><Settings of={id} /></Shot>} /></div>
        </div>
        <p><span>Already there</span><span>The only part your agent designs</span></p>
      </div>
      <div>
        <h2>Quicker, because your app is already there</h2>
        <p>Flipbook uses the code on your computer. Your buttons, fields and menu come from your own files, so your agent doesn’t have to make them again for every design.</p>
        <p>Switch designs and watch the menu stay put.</p>
        <div role="group" aria-label="Design">{PICKS.map((id) => <button key={id} type="button" aria-pressed={id === at} onClick={() => setAt(id)}><b>{id.toUpperCase()}</b>{PLANS[id].name}</button>)}</div>
      </div>
    </section>
  );
}
