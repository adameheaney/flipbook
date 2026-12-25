import { ChevronDown, Download, LogIn, Package, Play } from 'lucide-react';
import { Mark } from '../../.flipbook/components/FlipbookSymbol/FlipbookSymbol';
import { Logo, Say } from '../shared/Logos';
import { to } from '../pages';

const Chip = ({ children }: { children: string }) => <span className="site-chip">{children}</span>;

export const Have = () => (
  <section className="site-in site-have" data-part="have">
    <h2>Use what you already have</h2>
    <div>
      <article>
        <div aria-hidden="true">
          <div><p><Logo of="Claude" /><b>Your Claude plan</b><small>Signed in</small></p></div>
          <Chip>Your agent designs</Chip>
          <div><p><Mark /><b>Settings</b><small>3 designs</small></p></div>
        </div>
        <h3>Use your subscriptions</h3>
        <p><Say>Flipbook works through your own agent, on the plan you already pay for, such as Claude or ChatGPT. You don’t need an API key.</Say></p>
      </article>
      <article>
        <div aria-hidden="true">
          <div>{['Claude Code', 'T3', 'Hermes', 'Antigravity'].map((x) => <p key={x}><Logo of={x} /><b>{x}</b></p>)}</div>
          <Chip>MCP</Chip>
          <div><p><Mark /><b>Flipbook</b></p></div>
        </div>
        <h3>Any harness</h3>
        <p><Say>Claude Code, T3, Hermes, Antigravity, or any other that can use MCP tools and write files on your computer.</Say></p>
      </article>
      <article>
        <div aria-hidden="true">
          <div>{[['Mobbin', 'MCP server'], ['craftwork.design', 'MCP server'], ['Impeccable', 'Skill'], ['Taste', 'Skill']].map(([x, kind]) => <p key={x}><Logo of={x} /><b>{x}</b><small>{kind}</small></p>)}</div>
          <Chip>Your agent uses them</Chip>
          <div><p><Mark /><b>Settings</b><small>3 designs</small></p></div>
        </div>
        <h3>Your own skills and MCP servers</h3>
        <p>Flipbook is one more MCP server in your agent, so the skills and servers you already have keep working beside it.</p>
      </article>
      <article>
        <div aria-hidden="true">
          <div><p><Download /><b>Download it</b></p><p><Package /><b>Install it</b></p><p><Play /><b>Open Flipbook</b></p></div>
          <div data-gone><p><LogIn /><b>Sign up</b></p></div>
        </div>
        <h3>No account</h3>
        <p>There is no sign-up and no login. You download it, install it and open it.</p>
      </article>
    </div>
  </section>
);

const ASKED = [
  ['What makes it different from Figma, Lovable and the rest?', 'Figma is made for designers and design teams. Lovable and v0 are for creating whole apps. Flipbook is only for design done by your agent and guided by you. There’s no canvas to learn: you ask, it designs up to four versions, and you pick one.', 'See how it compares'],
  ['What does Flipbook cost?', 'Nothing. There is no paid plan, no trial and nothing locked.'],
  ['Does it come with an AI?', 'No. You guide the design, and your own agent carries it out. Flipbook draws the designs, checks them and keeps every version.'],
  ['Does it change my app’s code?', 'Linking your app changes none of its files. Flipbook writes to a .flipbook folder inside your project, and your agent builds an approved design into the app when you ask it to.'],
  ['Which apps does it work with?', 'React apps. You can also start a new design system with no app at all.'],
  ['Does my work leave my computer?', 'Not through Flipbook. It runs on your computer and your designs are plain files there. The app asks GitHub if there’s a newer version or any news, and sends nothing about your work. Your agent talks to its own service, as it always does.'],
  ['Which computers does it run on?', 'Windows, Mac and Linux.'],
  ['Can I read the code?', 'Yes. You can read it and change your own copy. You can’t share Flipbook itself, changed or not, but what you design with it is yours.'],
];

export const Asked = () => (
  <section className="site-in site-asked" data-part="questions">
    <h2>Questions</h2>
    <div>{ASKED.map(([q, a, more]) => <details key={q} name="asked"><summary>{q}<ChevronDown aria-hidden /></summary><p>{a}{more && <> <a href={to('compare')}>{more}</a></>}</p></details>)}</div>
  </section>
);
