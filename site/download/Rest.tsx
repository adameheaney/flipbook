import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { to } from '../pages';
import { SPACE } from '../release';

const NEEDS = [
  ['Computer', 'Windows, Mac, or Linux based on Ubuntu or Debian.'],
  ['Agent', 'Claude Code, Codex, Antigravity, or any other that can use MCP tools and write files on your computer.'],
  ['Space', SPACE],
  ['Account', 'None. There’s no card or API key to enter either.'],
];
const ASKED: [string, ReactNode][] = [
  ['What does beta mean?', 'Flipbook is new, so expect rough edges, and things may change between versions. It has mostly been used on Windows. If something goes wrong, report it on GitHub.'],
  ['Why does my computer warn me?', 'Windows and Mac warn about apps from makers they don’t know, and Flipbook isn’t signed yet. The code is on GitHub if you want to read it before you open the app.'],
  ['Do I need an app already?', 'No. You can link one you have, or start something new.'],
  ['How do I update it?', <>When a new version is out, a button at the top of Flipbook downloads it and checks that it’s the real one. Then you install it over the old one. Your designs stay. The <a href={to('changelog')}>changelog</a> lists what changed.</>],
  ['How do I remove it?', 'Disconnect your agent in Flipbook’s settings, then uninstall Flipbook like any other app. Your designs stay in your app’s folder until you delete them.'],
];

export const Need = () => (
  <section className="site-in site-need" data-part="need">
    <h2>What you need</h2>
    <dl>{NEEDS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  </section>
);

export const Asked = () => (
  <section className="site-in site-asked" data-part="questions">
    <h2>Questions</h2>
    <div>{ASKED.map(([q, a]) => <details key={q} name="asked"><summary>{q}<ChevronDown aria-hidden /></summary><p>{a}</p></details>)}</div>
  </section>
);
