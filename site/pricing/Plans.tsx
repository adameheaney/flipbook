import { useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { Back } from '../shared/Back';
import { Pile, beside, byArrows } from '../shared/Pile';

export type Plan = 'free' | 'pro' | 'business' | 'enterprise';
const IDS: Plan[] = ['free', 'pro', 'business', 'enterprise'];
const PLANS: Record<Plan, { name: string; about: string }> = {
  free: { name: 'Free', about: 'All of Flipbook. There is only one version, and this is it.' },
  pro: { name: 'Pro', about: 'The same as Free, with a more serious name.' },
  business: { name: 'Business', about: 'The same as Pro, for when somebody has to approve the budget.' },
  enterprise: { name: 'Enterprise', about: 'This is where it usually says “Contact sales”. We don’t have any.' },
};
const HAS = ['Up to four designs each time you ask', 'Every version kept', 'Your app’s own components', 'Your own agent, skills and MCP servers', 'No account'];

export function Plans({ plan = 'free', chosen: first }: { plan?: Plan; chosen?: Plan }) {
  const [at, setAt] = useState<Plan>(first ?? plan);
  const [chosen, setChosen] = useState<Plan | undefined>(first);
  return (
    <section className="site-open" data-part="plans">
      <Back of="price" />
      <div className="site-in">
        <div>
          <h1>Pick a plan, any plan</h1>
          <p>There are four. Flip through them and see which one fits your budget.</p>
          <p role="status">{chosen && <b>You picked {PLANS[chosen].name}. That’s $0. Nothing to pay, so just download it.</b>}</p>
        </div>
        <div className="site-plans" onKeyDown={byArrows(IDS, at, setAt)}>
          <div data-at={at}>
            <Pile ids={IDS} at={at} draw={(id) => (
              <article data-plan={id}>
                <h2>{PLANS[id].name}</h2>
                <p>$0</p>
                <p>{PLANS[id].about}</p>
                <ul>{HAS.map((x) => <li key={x}><Check aria-hidden />{x}</li>)}</ul>
                <button type="button" aria-pressed={chosen === id} onClick={() => setChosen(id)}>{chosen === id ? <><Check aria-hidden />You picked {PLANS[id].name}</> : `Choose ${PLANS[id].name}`}</button>
              </article>
            )} />
          </div>
          <div>
            <button type="button" aria-label="Previous plan" onClick={() => setAt(beside(IDS, at, -1))}><ChevronLeft aria-hidden /></button>
            <p aria-live="polite">{PLANS[at].name}, {IDS.indexOf(at) + 1} of 4</p>
            <button type="button" aria-label="Next plan" onClick={() => setAt(beside(IDS, at, 1))}><ChevronRight aria-hidden /></button>
          </div>
        </div>
      </div>
    </section>
  );
}

export const Same = () => (
  <section className="site-in site-same" data-part="same">
    <h2>Compare the plans</h2>
    <table>
      <thead><tr><td />{IDS.map((id) => <th key={id} scope="col">{PLANS[id].name}</th>)}</tr></thead>
      <tbody>
        {HAS.slice(0, 4).map((x) => <tr key={x}><th scope="row">{x}</th>{IDS.map((id) => <td key={id}><Check aria-label="Yes" /></td>)}</tr>)}
        <tr><th scope="row">Account</th>{IDS.map((id) => <td key={id}>No</td>)}</tr>
        <tr><th scope="row">Price</th>{IDS.map((id) => <td key={id}>$0</td>)}</tr>
      </tbody>
    </table>
  </section>
);
