import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Pile, byArrows } from '../shared/Pile';
import { Get, Page } from '../shared/Page';
import { Pick } from '../shared/Pick';
import { Stack } from '../shared/Stack';
import './pricing.css';

export type Plan = 'free' | 'pro' | 'business' | 'enterprise';
export type Props = { plan?: Plan; chosen?: Plan };

const IDS: Plan[] = ['free', 'pro', 'business', 'enterprise'];
const PLANS: Record<Plan, { name: string; about: string }> = {
  free: { name: 'Free', about: 'All of Flipbook. There is only one version, and this is it.' },
  pro: { name: 'Pro', about: 'The same as Free, with a more serious name.' },
  business: { name: 'Business', about: 'The same as Pro, for when somebody has to approve the budget.' },
  enterprise: { name: 'Enterprise', about: 'This is where it usually says “Contact sales”. We don’t have any.' },
};
const HAS = ['Every feature', 'Every version kept', 'Your own agent', 'No account'];
const ASKED = [
  ['Is there a trial that runs out?', 'No. Nothing runs out and nothing is locked.'],
  ['Do I need a card or an account?', 'Neither. You download Flipbook and open it.'],
  ['Can I use it at work?', 'Yes, for your company and for clients. What you design is yours. The license only rules out passing on Flipbook itself, or offering it as a service.'],
  ['Will it cost something later?', 'No. It’s completely free, and there’s nothing to pay later.'],
];

export function Pricing({ plan = 'free', chosen: first }: Props) {
  const [at, setAt] = useState<Plan>(first ?? plan);
  const [chosen, setChosen] = useState<Plan | undefined>(first);
  return (
    <Page now="pricing">
      <section className="site-open" data-part="plans">
        <Stack />
        <div data-words data-room>
          <h1>Pick a plan, any&nbsp;plan</h1>
          <p>There are four. Flip through them and see which one fits your budget.</p>
        </div>
        <div className="site-plans" data-at={at}>
          <Pick label="Plan" at={at} onPick={setAt} options={IDS.map((id) => ({ id, name: PLANS[id].name }))} />
          <div className="site-deck" onKeyDown={byArrows(IDS, at, setAt)}>
            <Pile ids={IDS} at={at} draw={(id) => (
              <article className="site-sheet" data-plan={id}>
                <h2>{PLANS[id].name}</h2>
                <p>$0</p>
                <p>{PLANS[id].about}</p>
                <ul>{HAS.map((x) => <li key={x}><i><Check aria-hidden /></i>{x}</li>)}</ul>
                <button type="button" aria-pressed={chosen === id} onClick={() => setChosen(id)}>{chosen === id ? <><Check aria-hidden />You picked {PLANS[id].name}</> : `Choose ${PLANS[id].name}`}</button>
              </article>
            )} />
          </div>
          <p role="status">{chosen && `You picked ${PLANS[chosen].name}. That’s $0, so there’s nothing to pay.`}</p>
        </div>
      </section>
      <section className="site-band" data-tone="green" data-part="why">
        <h2>Why it’s free</h2>
        <p>Flipbook runs on your computer, and your own agent does the designing. There’s no AI bill for us to pass on to you.</p>
        <p>Your agent runs on the plan you already have with Claude, ChatGPT or whoever makes it. That stays between you and them.</p>
        <Get />
      </section>
      <section className="site-in site-asked" data-part="questions">
        <h2>Questions</h2>
        <div>{ASKED.map(([q, a]) => <details key={q} name="asked"><summary>{q}<ChevronDown aria-hidden /></summary><p>{a}</p></details>)}</div>
      </section>
    </Page>
  );
}
