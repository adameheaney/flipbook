import { Check, Mail } from 'lucide-react';
import { ExBadge, ExButton, ExField, ExSwitch, ExTabs, Frame, Posts, Settings } from '../shared/Example';
import './Screens.css';

const WEEKS = [38, 46, 42, 58, 55, 70, 66, 84, 100];
const Overview = () => (
  <Frame at="" title="Good morning, Ada" action={<ExButton>New post</ExButton>}>
    <div className="site-ex-stats">{[['Readers', '1,204'], ['Opened', '64%'], ['Replies', '38']].map(([name, n]) => <p key={name}><span>{name}</span><b>{n}</b></p>)}</div>
    <div className="site-ex-card"><h5 role="presentation">New readers each week</h5><div className="site-ex-bars">{WEEKS.map((n, i) => <i key={i} style={{ blockSize: `${n}%` }} />)}</div></div>
  </Frame>
);

const PEOPLE = [['Mara Lindqvist', 'mara@posthouse.example', 'New'], ['Tom Okafor', 'tom@okafor.example', 'Reads every post'], ['Priya Raman', 'priya@raman.example', 'Reads every post'], ['Jonas Weber', 'jonas@weber.example', 'Paused'], ['Elena Costa', 'elena@costa.example', 'New']];
const Readers = () => (
  <Frame at="Readers" title="Readers" action={<ExButton>Add readers</ExButton>}>
    <div className="site-ex-people">{PEOPLE.map(([name, mail, state]) => <p key={name}><i>{name[0]}</i><span><b>{name}</b><small>{mail}</small></span><ExBadge on={state !== 'Paused'}>{state}</ExBadge></p>)}</div>
  </Frame>
);

const Write = () => (
  <div className="site-ex site-ex-write">
    <header><span>Draft, saved just now</span><ExButton quiet>Send a test</ExButton><ExButton>Send to 1,204 readers</ExButton></header>
    <article>
      <h4 role="presentation">A visit to the mill</h4>
      <p>The wheel has turned since 1874, and it still grinds the flour for every loaf we bake.</p>
      <blockquote>“You hear it before you see it.”</blockquote>
      <p>Last week we took the whole team to see where it starts.<i /></p>
    </article>
  </div>
);

const Report = () => (
  <Frame at="Posts" title="Why we moved the shop" action={<ExBadge on>Sent</ExBadge>}>
    <div className="site-ex-report">
      <div className="site-ex-ring"><b>64%</b><span>opened it</span></div>
      <div className="site-ex-links"><h5 role="presentation">What they clicked</h5>{[['Find the new shop', 212, 100], ['See the photos', 148, 70], ['Reply', 38, 22]].map(([name, n, w]) => <p key={name}><b>{name}</b><span>{n}</span><i style={{ inlineSize: `${w}%` }} /></p>)}</div>
    </div>
  </Frame>
);

const SignIn = () => (
  <div className="site-ex site-ex-sign">
    <div><strong>Postcard</strong><h4 role="presentation">Letters people look forward to</h4></div>
    <div><h4 role="presentation">Welcome back</h4><ExField label="Email" value="ada@themill.example" /><ExField label="Password" value="••••••••••" /><ExButton wide>Sign in</ExButton><span>Forgot your password?</span></div>
  </div>
);

const Plans = () => (
  <Frame at="Settings" title="Choose a plan">
    <div className="site-ex-plans">{[['Small', '$0', 'Up to 2,000 readers', '1 newsletter'], ['Growing', '$12', 'Up to 20,000 readers', '3 newsletters']].map(([name, price, ...has], i) => <div className="site-ex-card" key={name} data-on={!!i || undefined}><h5 role="presentation">{name}</h5><strong>{price}<small> a month</small></strong>{has.map((x) => <p key={x}><Check aria-hidden />{x}</p>)}<ExButton wide quiet={!i}>{i ? 'Choose Growing' : 'Your plan'}</ExButton></div>)}</div>
  </Frame>
);

const PLANNED: Record<number, string> = { 3: 'Opening hours', 11: 'Mill visit', 17: 'Recipes', 25: 'Thank you' };
const Calendar = () => (
  <Frame at="Posts" title="June" action={<ExTabs items={['Month', 'Week']} at={0} />}>
    <div className="site-ex-month">{Array.from({ length: 30 }, (_, i) => <span key={i} data-today={i === 9 || undefined}><b>{i + 1}</b>{PLANNED[i] && <i>{PLANNED[i]}</i>}</span>)}</div>
  </Frame>
);

const SignUp = () => (
  <div className="site-ex site-ex-join">
    <div><i><Mail aria-hidden /></i><h4 role="presentation">Letters from the mill</h4><p>Bread, flour and small-town news. Every other Friday.</p></div>
    <div><ExField label="Your email" value="you@example.com" /><ExSwitch label="Tell me about new recipes too" on /><ExButton wide>Sign me up</ExButton></div>
  </div>
);

export const SCREENS = [
  [Plans, Overview, () => <Settings of="c" />, Readers, SignIn],
  [Calendar, Write, Report, SignUp, Posts],
];
