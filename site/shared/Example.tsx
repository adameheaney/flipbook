import { useState, type ReactNode } from 'react';
import './Example.css';

export type Pick = 'a' | 'b' | 'c';
export const PICKS: Pick[] = ['a', 'b', 'c'];
export const PLANS: Record<Pick, { name: string; about: string }> = {
  a: { name: 'One page', about: 'Every setting on one page, in the order people look for them.' },
  b: { name: 'Side menu', about: 'Settings in groups, one group at a time. Pick it if you will add many more.' },
  c: { name: 'With a preview', about: 'The form beside the email it changes, so nobody has to send a test.' },
};

export const ExButton = ({ children, quiet, wide, part }: { children: ReactNode; quiet?: boolean; wide?: boolean; part?: string }) => <span className="site-ex-button" data-quiet={quiet || undefined} data-wide={wide || undefined} data-at={part}>{children}</span>;
export const ExField = ({ label, value }: { label: string; value: string }) => <span className="site-ex-field"><b>{label}</b><i>{value}</i></span>;
export const ExBadge = ({ children, on }: { children: ReactNode; on?: boolean }) => <span className="site-ex-badge" data-on={on || undefined}>{children}</span>;
export const ExTabs = ({ items, at }: { items: string[]; at: number }) => <span className="site-ex-tabs">{items.map((x, i) => <b key={x} data-on={i === at || undefined}>{x}</b>)}</span>;
export function ExSwitch({ label, on: first = false }: { label: string; on?: boolean }) {
  const [on, setOn] = useState(first);
  return (
    <span className="site-ex-switch" role="switch" tabIndex={0} aria-label={label} aria-checked={on} onClick={() => setOn(!on)} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setOn(!on); } }}>
      <span>{label}</span><i />
    </span>
  );
}

export const Frame = ({ at, title, action, children }: { at: string; title: string; action?: ReactNode; children: ReactNode }) => (
  <div className="site-ex">
    <div className="site-ex-nav"><strong>Postcard</strong>{['Posts', 'Readers', 'Settings'].map((x) => <span key={x} data-on={x === at || undefined}>{x}</span>)}</div>
    <div className="site-ex-page"><header><h4 role="presentation">{title}</h4>{action}</header>{children}</div>
  </div>
);

const POSTS = [['Why we moved the shop', 'Sent', '1,204'], ['Five things we learned in May', 'Sent', '1,187'], ['The new opening hours', 'Draft', ''], ['A visit to the mill', 'Draft', ''], ['Thank you for 1,000 readers', 'Sent', '1,022']];
export const Posts = () => (
  <Frame at="Posts" title="Posts" action={<ExButton>New post</ExButton>}>
    <ExTabs items={['All', 'Sent', 'Drafts']} at={0} />
    <div className="site-ex-rows">{POSTS.map(([name, state, readers]) => <p key={name}><b>{name}</b><ExBadge on={state === 'Sent'}>{state}</ExBadge><span>{readers && `${readers} readers`}</span></p>)}</div>
  </Frame>
);

const Names = () => <><ExField label="Newsletter name" value="Letters from the mill" /><ExField label="Replies go to" value="hello@themill.example" /></>;
const Switches = () => <><ExSwitch label="Send me a copy" on /><ExSwitch label="Weekly report" /></>;

export function Settings({ of, wide }: { of: Pick; wide?: boolean }) {
  const save = <ExButton wide={wide} part="save">Save changes</ExButton>;
  if (of === 'a') return (
    <Frame at="Settings" title="Settings">
      <section><h5 role="presentation">Newsletter</h5><div><Names /></div></section>
      <section><h5 role="presentation">Emails to you</h5><div><Switches /></div></section>
      <section><h5 role="presentation" /><div>{save}</div></section>
    </Frame>
  );
  if (of === 'b') return (
    <Frame at="Settings" title="Settings">
      <div className="site-ex-split">
        <nav>{['Newsletter', 'Your emails', 'Team', 'Domain'].map((x, i) => <span key={x} data-on={!i || undefined}>{x}</span>)}</nav>
        <div className="site-ex-card"><h5 role="presentation">Newsletter</h5><Names /><Switches />{save}</div>
      </div>
    </Frame>
  );
  return (
    <Frame at="Settings" title="Settings">
      <div className="site-ex-preview">
        <div><Names /><Switches />{save}</div>
        <figure><b>Letters from the mill</b><h5 role="presentation">The new opening hours</h5><p>From Monday we open at seven, so you can pick up bread on your way to work.</p><ExButton>Read the post</ExButton></figure>
      </div>
    </Frame>
  );
}
