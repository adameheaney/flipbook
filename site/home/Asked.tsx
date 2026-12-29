import { ChevronDown } from 'lucide-react';
import { to } from '../pages';

const ASKED = [
  ['What makes it different from Figma, Lovable and the rest?', 'Figma is made for designers and design teams. Lovable and v0 are for creating whole apps. Flipbook is only for design done by your agent and guided by you. There’s no canvas to learn: you say how many designs you want, up to four, and you pick one.', 'See how it compares'],
  ['What does Flipbook cost?', 'Nothing. There is no paid plan, no trial and nothing locked. Your agent runs on the plan you already have with whoever makes it.'],
  ['Does it come with an AI?', 'No. You guide the design, and your own agent carries it out. Flipbook draws the designs, checks them and keeps every version.'],
  ['How does my agent connect?', 'For Claude Code, Codex and Antigravity, you press Connect in Flipbook once. For any other agent that can use MCP tools and write files on your computer, Flipbook gives you the settings to paste. Then you ask in your agent’s own chat, and its designs show up in Flipbook.'],
  ['Does it change my app’s code?', 'Linking your app changes none of its files. Flipbook writes to a .flipbook folder inside your project, and your agent builds an approved design into the app when you ask it to.'],
  ['Which apps does it work with?', 'With a React app, designs use your real components. For any other app, your agent makes stand-ins for them. You can also start with no app at all.'],
  ['Does my work leave my computer?', 'Not through Flipbook. It runs on your computer and your designs are plain files there. The app asks GitHub if there’s a newer version or any news, and sends nothing about your work. A design can load pictures and fonts from the web, as any page can. Your agent talks to its own service, as it always does.'],
  ['Can I show a design to someone who doesn’t have Flipbook?', 'Yes. You save it as one file and send it yourself. It opens in any browser, with every example and state working, and nothing is uploaded. A design that uses your app’s components has their code in the file too, so send it only to people who may see that.'],
  ['Which computers does it run on?', 'Windows, Mac and Linux.'],
  ['What does source available mean?', 'You can read all of Flipbook’s code and change your own copy. You can’t share Flipbook itself, changed or not, but what you design with it is yours.'],
];

export const Asked = () => (
  <section className="site-in site-asked" data-part="questions">
    <h2>Questions</h2>
    <div>{ASKED.map(([q, a, more]) => <details key={q} name="asked"><summary>{q}<ChevronDown aria-hidden /></summary><p>{a}{more && <> <a href={to('compare')}>{more}</a></>}</p></details>)}</div>
  </section>
);
