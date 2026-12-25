import { useState } from 'react';
import { Copy, Download } from 'lucide-react';
import { Ask } from '../shared/Page';
import { LINKS, OUT, PROMPT } from '../release';
import { Draw, STEPS, said } from './Steps';
import { NAMES, NOTES, SYSTEMS, SystemLogo, type System } from './Systems';

export function Ways({ system, onSystem }: { system: System; onSystem: (to: System) => void }) {
  const [started, setStarted] = useState<System>();
  return (
    <section className="site-in site-ways" data-part="ways">
      <h1>Two ways to get Flipbook</h1>
      <p>{OUT ? 'Both are free and need no account.' : 'Coming soon. Both will be free and need no account.'}</p>
      <div>
        <article>
          <h2>Download it yourself</h2>
          <p>Flipbook {import.meta.env.FLIPBOOK_VERSION} beta. Run the installer, then open Flipbook.</p>
          <div role="group" aria-label="Your computer">{SYSTEMS.map((id) => <button key={id} type="button" aria-pressed={id === system} onClick={() => onSystem(id)}><SystemLogo of={id} />{NAMES[id]}</button>)}</div>
          <p role="status">{started === system && <b>Your download has started. The steps are below.</b>}</p>
          {OUT ? <a href={LINKS[system]} className="site-btn" onClick={() => setStarted(system)}><Download aria-hidden />Download for {NAMES[system]}</a> : <button type="button" className="site-btn" disabled><Download aria-hidden />Coming soon for {NAMES[system]}</button>}
          {NOTES[system] && <p className="site-fits">{NOTES[system]}{OUT && system === 'mac' && <> <a href={LINKS.macIntel} onClick={() => setStarted(system)}>Download for a Mac with Intel</a></>}</p>}
          {OUT && <noscript><p>Or for {SYSTEMS.filter((id) => id !== system).map((id, i) => <span key={id}>{i > 0 && ' or '}<a href={LINKS[id]}>{NAMES[id]}</a></span>)}, or <a href={LINKS.macIntel}>a Mac with Intel</a>.</p></noscript>}
        </article>
        <article>
          <h2>Let your agent do it</h2>
          <p>Paste this to Claude Code, or whichever agent you use. It downloads Flipbook, opens it and connects itself.</p>
          <pre tabIndex={0} aria-label="The prompt">{PROMPT}</pre>
          {OUT ? <Ask>Copy this for your agent</Ask> : <button type="button" className="site-btn" disabled><Copy aria-hidden />Coming soon</button>}
        </article>
      </div>
    </section>
  );
}

export const Steps = ({ system }: { system: System }) => (
  <section className="site-in site-steps" data-part="steps">
    <h2>{OUT ? 'After you download it' : 'How it will work'} for {NAMES[system]}</h2>
    <ol>{STEPS.map((id) => { const { name, about } = said(id, system); return <li key={id}><h3>{name}</h3><p>{about}</p><Draw of={id} system={system} /></li>; })}</ol>
  </section>
);
