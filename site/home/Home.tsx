import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { Component, Folder, SwatchBook } from 'lucide-react';
import { Page } from '../shared/Page';
import { AgentLogo } from '../shared/AgentLogos';
import { ExButton, ExSwitch, Posts } from '../shared/Example';
import './home.css';
import { Asked } from './Asked';
import { Desk, useShow } from './Desk';
import { unit } from '../shared/unit';
import { STILL } from './still';
import { Everywhere } from './Everywhere';
import { Hero } from './Hero';
import { States } from './States';

export type Props = { at?: number };

const SWATCHES = ['#2f5bd8', '#1c2430', '#525c69', '#e3e6ea', '#f3f5f7'];
const Shot = () => <span className="site-shot"><span><Posts /></span></span>;
const Piece = ({ file, icon, children }: { file: string; icon: ReactNode; children: ReactNode }) => <div className="site-piece"><p>{icon}{file}</p><div>{children}</div></div>;

function Show({ from, to, seconds, still }: { from: number; to: number; seconds: number; still: boolean }) {
  const { desk, box } = useShow(from, to, seconds, still);
  return <div className="site-home-show" ref={box}><Desk ref={desk} at={still ? to : from} /></div>;
}

const Parts = () => (
  <div className="site-home-parts" inert aria-hidden="true">
    <Piece file="src/pages/Posts.tsx" icon={<Component />}><Shot /></Piece>
    <Piece file="src/ui/Button.tsx" icon={<Component />}><ExButton>New post</ExButton><ExButton quiet>Cancel</ExButton></Piece>
    <Piece file="src/styles/theme.css" icon={<SwatchBook />}>{SWATCHES.map((hex) => <i key={hex} style={{ background: hex }} />)}</Piece>
    <Piece file="src/ui/Switch.tsx" icon={<Component />}><ExSwitch label="Send me a copy" on /><ExSwitch label="Weekly report" /></Piece>
  </div>
);

const Files = () => (
  <div className="site-home-files" aria-hidden="true">
    <div><b>tokens.json</b><span>{SWATCHES.map((hex) => <i key={hex} style={{ background: hex }} />)}</span></div>
    <div><b>components/</b><span><ExButton>New post</ExButton></span></div>
    <div><b>pages/</b><Shot /></div>
    <div><b>standards.json</b><p>One main button on a screen.</p></div>
    <div><b>product.md</b><p>Postcard sends a newsletter to the people who like your shop.</p></div>
    <strong><Folder />.flipbook</strong>
  </div>
);

const NOTES: { id: string; title: string; about: string; object: (still: boolean) => ReactNode }[] = [
  { id: 'parts', title: 'It uses what’s already in your app', about: 'Your own colors, buttons and screens, drawn from your React project’s files.', object: () => <Parts /> },
  { id: 'agent', title: 'Your own agent works in it', about: 'Claude Code, Codex, T3, Hermes, Antigravity or another, with the skills you’ve already given it.', object: (still) => <Show from={3.1} to={4.96} seconds={9} still={still} /> },
  { id: 'words', title: 'There’s no canvas', about: 'Click what you want changed, and say how. You don’t need to know design software.', object: (still) => <Show from={6.15} to={6.98} seconds={6} still={still} /> },
  { id: 'files', title: 'It’s a folder in your project', about: 'Your designs are ordinary files you can read, commit and take with you. Every version is kept, so you can always go back.', object: () => <Files /> },
];

function Notes({ still }: { still: boolean }) {
  const pile = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (still) return;
    const all = pile.current!;
    const view = all.ownerDocument.defaultView!;
    const move = () => {
      const calm = view.matchMedia(STILL).matches;
      const tall = Math.min(view.innerHeight, 1088 * unit());
      const hero = all.previousElementSibling as HTMLElement;
      hero.style.insetBlockStart = `${Math.min(0, view.innerHeight - hero.offsetHeight)}px`;
      const tops = [...all.children].map((el) => el.getBoundingClientRect().top);
      const came = [...all.children].map((_, i) => Math.min(1, Math.max(0, (1 - tops[i] / tall) / 0.8)));
      hero.toggleAttribute('data-covered', !calm && tops[0] <= 1);
      [...all.children].forEach((el, i) => {
        el.toggleAttribute('data-covered', !calm && tops[i + 1] <= 1);
        const sheet = el.firstElementChild as HTMLElement;
        if (calm) return void (sheet.style.transform = '');
        const t = came[i];
        const under = came[i + 1] ?? 0;
        const side = i % 2 ? -1 : 1;
        sheet.style.transform = `translateX(${side * 7 * Math.sin(Math.PI * t)}cqi) rotate(${side * 5 * (1 - t) - side * 2.5 * under}deg) scale(${1 - under * 0.06})`;
      });
    };
    const hero = pile.current!.previousElementSibling!;
    const back = () => hero.hasAttribute('data-covered') && view.scrollTo({ top: 0 });
    move();
    hero.addEventListener('focusin', back);
    view.addEventListener('scroll', move, { capture: true, passive: true });
    view.addEventListener('resize', move);
    return () => {
      hero.removeEventListener('focusin', back);
      view.removeEventListener('scroll', move, { capture: true });
      view.removeEventListener('resize', move);
    };
  }, [still]);
  return (
    <div className="site-home-notes" ref={pile} data-still={still || undefined} data-part="facts">
      {NOTES.map(({ id, title, about, object }) => (
        <section key={id} data-note={id}>
          <div>
            <h2>{title}</h2>
            <p>{about}</p>
            {id === 'agent' && <ul>{['Claude Code', 'ChatGPT', 'T3', 'Hermes', 'Antigravity'].map((x) => <li key={x}><AgentLogo of={x} /></li>)}</ul>}
            <div>{object(still)}</div>
          </div>
        </section>
      ))}
    </div>
  );
}

export function Home({ at }: Props) {
  const still = at !== undefined;
  return (
    <Page now="home">
      <div className="site-home-pile" data-still={still || undefined}>
        <Hero still={still} />
        <Notes still={still} />
      </div>
      <States />
      <Everywhere still={still} />
      <Asked />
    </Page>
  );
}
