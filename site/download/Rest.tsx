import { ChevronDown } from 'lucide-react';
import { SPACE } from '../release';

const NEEDS = [
  ['Computer', 'Windows, Mac, or Linux based on Ubuntu or Debian.'],
  ['Agent', 'Claude Code, Codex, Antigravity, or any other that can use MCP tools and write files on your computer.'],
  ['Space', SPACE],
  ['Account', 'None. There’s no card or API key to enter either.'],
];
const ASKED = [
  ['What does beta mean?', 'Flipbook is new, so expect rough edges, and things may change between versions. It has mostly been used on Windows. If something goes wrong, report it on GitHub.'],
  ['Why does my computer warn me?', 'Windows and Mac warn about apps from makers they don’t know, and Flipbook isn’t signed yet. The code is on GitHub if you want to read it before you open the app.'],
  ['Do I need an app already?', 'No. You can link one you have, or start something new.'],
  ['How do I update it?', 'Close Flipbook, then download the new version and install it over the old one. It doesn’t update itself yet. Your designs stay.'],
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
