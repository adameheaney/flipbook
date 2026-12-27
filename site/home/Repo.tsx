import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { Component, Link2, SwatchBook } from 'lucide-react';
import { ExButton, ExSwitch, Posts } from '../shared/Example';
import { Back } from '../shared/Back';
import './Tour.css';

const ease = (t: number) => 1 - (1 - t) ** 3;
const FROM = [[-90, 520, 60], [120, 460, -70], [-140, 560, 90], [90, 620, -60]];
const SWATCHES = ['#2f5bd8', '#1c2430', '#525c69', '#e3e6ea', '#f3f5f7'];
const Piece = ({ file, icon, children }: { file: string; icon: ReactNode; children: ReactNode }) => <div className="site-piece"><p>{icon}{file}<span><Link2 />Linked</span></p><div>{children}</div></div>;

export function Repo({ still, box }: { still: boolean; box: Ref<HTMLElement> }) {
  const room = useRef<HTMLDivElement>(null);
  const floats = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (still) return;
    const view = room.current!.ownerDocument.defaultView!;
    const move = () => {
      const r = room.current!.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (view.innerHeight * 0.75 - r.top) / (r.height - view.innerHeight * 0.35)));
      const calm = view.matchMedia('(prefers-reduced-motion: reduce)').matches;
      [...floats.current!.children].forEach((el, i) => {
        const t = calm ? 1 : Math.min(1, Math.max(0, (p - i * 0.09) / 0.68));
        const e = ease(t);
        const [x, y, bend] = FROM[i].map((far) => (view.innerWidth < 1000 ? far * 0.12 : far));
        (el as HTMLElement).style.transform = `translate(${x * (1 - e) + bend * Math.sin(Math.PI * e)}px, ${y * (1 - e)}px)`;
        (el as HTMLElement).style.opacity = String(Math.min(1, t * 5));
      });
    };
    move();
    view.addEventListener('scroll', move, { capture: true, passive: true });
    view.addEventListener('resize', move);
    return () => {
      view.removeEventListener('scroll', move, { capture: true });
      view.removeEventListener('resize', move);
    };
  }, [still]);
  return (
    <section className="site-repo" data-still={still || undefined} data-part="repo" ref={box}>
      <div ref={room}>
        <div className="site-repo-view">
          <div className="site-floats" ref={floats} inert aria-hidden="true">
            <div><Back of="color" /><Piece file="src/ui/Button.tsx" icon={<Component />}><ExButton>New post</ExButton><ExButton quiet>Cancel</ExButton></Piece></div>
            <div><Back of="board" /><Piece file="src/styles/theme.css" icon={<SwatchBook />}>{SWATCHES.map((hex) => <i key={hex} style={{ background: hex }} />)}</Piece></div>
            <div><Piece file="src/pages/Posts.tsx" icon={<Component />}><span className="site-shot"><span><Posts /></span></span></Piece></div>
            <div><Back of="make" /><Piece file="src/ui/Switch.tsx" icon={<Component />}><ExSwitch label="Send me a copy" on /><ExSwitch label="Weekly report" /></Piece></div>
          </div>
          <div className="site-said">
            <h2>Works with<br />your existing repo</h2>
            <p>Link the folder your React app is in. Flipbook draws your components from your own files and copies nothing.</p>
            <p>Your app’s menu is always in place too. Your agent only has to design the new part, so it’s quicker.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
