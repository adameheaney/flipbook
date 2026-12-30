import { useEffect, useState } from 'react';
import { ChevronDown, Copy, Download as Save } from 'lucide-react';
import { to } from '../pages';
import { LINKS, OUT, PROMPT, SPACE } from '../release';
import { Pile } from '../shared/Pile';
import { Draw, STEPS, said } from './Steps';
import { NAMES, NOTES, SYSTEMS, SystemLogo, yours, type System } from './Systems';
import { Ask, Page } from '../shared/Page';
import { Pick } from '../shared/Pick';
import { Stack } from '../shared/Stack';
import './download.css';

type Way = 'you' | 'agent';
export type Props = { system?: System; way?: Way };

const WAYS: { id: Way; name: string }[] = [{ id: 'you', name: 'Download it yourself' }, { id: 'agent', name: 'Let your agent do it' }];
const NEEDS = [
  ['A computer', 'Windows, Mac, or Linux based on Ubuntu or Debian.'],
  ['An agent', 'Claude Code, Codex, Antigravity, or any other that can use MCP tools and write files on your computer.'],
  [SPACE, 'That’s the space it takes.'],
  ['No account', 'There’s no card or API key to enter either.'],
];
const ASKED = [
  ['What does beta mean?', 'Flipbook is new, so expect rough edges, and things may change between versions. It has mostly been used on Windows. If something goes wrong, report it on GitHub.'],
  ['Why does my computer warn me?', 'Windows and Mac warn about apps from makers they don’t know, and Flipbook isn’t signed yet. The code is on GitHub if you want to read it before you open the app.'],
  ['Do I need an app already?', 'No. You can link one you have, or start something new.'],
  ['How do I update it?', 'When a new version is out, a button at the top of Flipbook downloads it and checks that it’s the real one. Then you install it over the old one. Your designs stay.', 'See what changed'],
  ['How do I remove it?', 'On Windows, uninstall Flipbook like any other app, and it disconnects your agents too. On Mac and Linux, disconnect them in Flipbook’s settings first. Your designs stay in your app’s folder until you delete them.'],
];

function Yourself({ system, onSystem }: { system: System; onSystem: (to: System) => void }) {
  const [started, setStarted] = useState<System>();
  return (
    <article className="site-sheet" data-way="you">
      <h2>Download it yourself</h2>
      <p>Run the installer, then open Flipbook.</p>
      <Pick label="Your computer" at={system} onPick={onSystem} options={SYSTEMS.map((id) => ({ id, name: NAMES[id], icon: <SystemLogo of={id} /> }))} />
      {OUT ? <a href={LINKS[system]} className="site-btn" onClick={() => setStarted(system)}><Save aria-hidden />Download for {NAMES[system]}</a> : <button type="button" className="site-btn" disabled><Save aria-hidden />Coming soon for {NAMES[system]}</button>}
      {OUT && <noscript><p>Or for {SYSTEMS.filter((id) => id !== system).map((id, i) => <span key={id}>{i > 0 && ' or '}<a href={LINKS[id]}>{NAMES[id]}</a></span>)}, or <a href={LINKS.macIntel}>a Mac with Intel</a>.</p></noscript>}
      <p role="status">{started === system && <b>Your download has started. The steps are below.</b>}</p>
      {NOTES[system] && <p>{NOTES[system]}{OUT && system === 'mac' && <> <a href={LINKS.macIntel} onClick={() => setStarted(system)}>Download for a Mac with Intel</a></>}</p>}
    </article>
  );
}

const ByAgent = () => (
  <article className="site-sheet" data-way="agent">
    <h2>Let your agent do it</h2>
    <p>Paste this to Claude Code, or whichever agent you use. It downloads Flipbook, opens it and connects itself.</p>
    <pre tabIndex={0} aria-label="The prompt">{PROMPT}</pre>
    {OUT ? <Ask>Copy this for your agent</Ask> : <button type="button" className="site-btn" disabled><Copy aria-hidden />Coming soon</button>}
  </article>
);

export function Download({ system: first, way: start = 'you' }: Props) {
  const [system, setSystem] = useState<System>(first ?? 'windows');
  const [way, setWay] = useState<Way>(start);
  useEffect(() => setSystem(first ?? yours()), [first]);
  return (
    <Page now="download">
      <section className="site-open" data-part="ways">
        <Stack />
        <div data-words data-room>
          <h1>{OUT ? 'Two ways to get Flipbook' : 'Flipbook is coming soon'}</h1>
          <p>{OUT ? 'Both are free and need no account.' : 'It will be free for Windows, Mac and Linux, with no account. You’ll get it in one of two ways.'}</p>
        </div>
        <div className="site-ways">
          <Pick label="How to get it" at={way} onPick={setWay} options={WAYS} />
          <div className="site-deck"><Pile ids={WAYS.map((w) => w.id)} at={way} draw={(id) => (id === 'you' ? <Yourself system={system} onSystem={setSystem} /> : <ByAgent />)} /></div>
        </div>
      </section>
      <section className="site-band" data-tone="plain" data-part="steps">
        <h2>{OUT ? 'Then four short steps' : 'Four short steps to start'}</h2>
        <ol className="site-steps">{STEPS.map((id) => { const { name, about } = said(id, system); return <li key={id}><div><h3>{name}</h3><p>{about}</p></div><Draw of={id} system={system} /></li>; })}</ol>
      </section>
      <section className="site-band" data-tone="blue" data-part="need">
        <h2>What you need</h2>
        <dl className="site-need">{NEEDS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </section>
      <section className="site-in site-asked" data-part="questions">
        <h2>Questions</h2>
        <div>{ASKED.map(([q, a, more]) => <details key={q} name="asked"><summary>{q}<ChevronDown aria-hidden /></summary><p>{a}{more && <> <a href={to('changelog')}>{more}</a></>}</p></details>)}</div>
      </section>
    </Page>
  );
}
