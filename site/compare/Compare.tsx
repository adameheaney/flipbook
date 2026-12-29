import { useState } from 'react';
import { Logo } from '../shared/Logos';
import { PICKS, PLANS, Settings, type Pick as Design } from '../shared/Example';
import { Pile } from '../shared/Pile';
import { Get, Page } from '../shared/Page';
import { Pick } from '../shared/Pick';
import { Stack } from '../shared/Stack';
import { OURS, ROWS, TOOLS } from './Tools';
import './compare.css';

export type Props = { tool?: number };

const IDS = TOOLS.map(([, name]) => name as string);
const CANT = [
  ['Draw by hand', 'There are no drawing tools. You ask, compare and comment.'],
  ['Work as a team', 'It’s for one person on one computer. You can send a design as a file, but not work on it together.'],
  ['Run your app', 'It doesn’t build, host or publish anything.'],
  ['Link components that aren’t React', 'For other apps, your agent makes stand-ins.'],
];

function Sheet({ name }: { name: string }) {
  const [, , theirs, instead] = TOOLS[IDS.indexOf(name)];
  return (
    <div className="site-sheet">
      <table>
        <thead><tr><td /><th scope="col"><span><Logo of={name} />{name}</span></th><th scope="col" data-ours>Flipbook</th></tr></thead>
        <tbody>{ROWS.map((row, i) => <tr key={row}><th scope="row">{row}</th><td data-of={name}>{theirs[i]}</td><td data-of="Flipbook" data-ours>{OURS[i]}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan={2}><b>Stay with {name} if</b> {instead}</td><td data-ours><b>Pick Flipbook if</b> you want to see a few designs of your own app, and choose one before any code changes.</td></tr></tfoot>
      </table>
    </div>
  );
}

const Shot = ({ of }: { of: Design }) => <span className="site-shot"><span><Settings of={of} /></span></span>;

function Kept() {
  const [at, setAt] = useState<Design>('c');
  return (
    <section className="site-band" data-tone="pink" data-part="your-app">
      <h2>Your app is already in it</h2>
      <p>Buttons, fields and menus come from your own files, so your agent only designs what’s new. Switch designs and watch the menu stay put.</p>
      <Pick label="Design" at={at} onPick={setAt} options={PICKS.map((id) => ({ id, name: PLANS[id].name }))} />
      <div className="site-kept" aria-hidden="true">
        <div inert><Shot of="a" /><div><Pile ids={PICKS} at={at} draw={(id) => <Shot of={id} />} /></div></div>
        <p><span>Already there</span><span>What your agent designs</span></p>
      </div>
    </section>
  );
}

export function Compare({ tool = 0 }: Props) {
  const [at, setAt] = useState(IDS[tool]);
  return (
    <Page now="compare">
      <section className="site-open" data-part="tools">
        <Stack />
        <div data-words data-room>
          <h1>What makes Flipbook different</h1>
          <p>Figma is made for designers and design teams. Lovable and v0 are for creating whole apps. Flipbook is only for design: your own agent does the work, and you choose.</p>
        </div>
        <div className="site-tools">
          <p>What do you use now?</p>
          <Pick label="Compare Flipbook with" at={at} onPick={setAt} options={IDS.map((id) => ({ id, name: id, icon: <Logo of={id} /> }))} />
          <div className="site-deck"><Pile ids={IDS} at={at} draw={(id) => <Sheet name={id} />} /></div>
        </div>
      </section>
      <Kept />
      <section className="site-band" data-tone="green" data-part="limits">
        <h2>What it can’t do</h2>
        <ul className="site-cant">{CANT.map(([what, why]) => <li key={what}><h3>{what}</h3><p>{why}</p></li>)}</ul>
        <Get />
      </section>
    </Page>
  );
}
