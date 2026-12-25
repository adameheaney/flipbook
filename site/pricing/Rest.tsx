import { ChevronDown } from 'lucide-react';

const ASKED = [
  ['Is there a trial that runs out?', 'No. Nothing runs out and nothing is locked.'],
  ['Do I need a card or an account?', 'Neither. You download Flipbook and open it.'],
  ['Can I use it at work?', 'Yes, for your company and for clients. What you design is yours. The license only rules out passing on Flipbook itself, or offering it as a service.'],
  ['Will it cost something later?', 'No. It’s completely free, and there’s nothing to pay later.'],
];

export const Why = () => (
  <section className="site-in site-why" data-part="why">
    <h2>Why it’s free</h2>
    <div>
      <p>Flipbook runs on your computer, and your own agent does the designing. There’s no AI bill for us to pass on to you.</p>
      <p><b>What you might already pay for.</b> Your agent runs on the plan you have with Claude, ChatGPT or whoever makes it. That stays between you and them.</p>
    </div>
  </section>
);

export const Asked = () => (
  <section className="site-in site-asked" data-part="questions">
    <h2>Questions</h2>
    <div>{ASKED.map(([q, a]) => <details key={q} name="asked"><summary>{q}<ChevronDown aria-hidden /></summary><p>{a}</p></details>)}</div>
  </section>
);
