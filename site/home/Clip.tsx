import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Maximize, Pause, Play } from 'lucide-react';
import light from './film/app.mp4';
import lightFirst from './film/app.jpg';
import dark from './film/app-dark.mp4';
import darkFirst from './film/app-dark.jpg';

const PARTS = [
  { name: 'Set the direction', from: 0 },
  { name: 'Your components', from: 3.2 },
  { name: 'Your colors', from: 6.9 },
  { name: 'Ask your agent', from: 12.9 },
  { name: 'Pick a design', from: 25.1 },
  { name: 'Build it', from: 32.3 },
];

export function Clip({ still }: { still: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [wanted, setWanted] = useState(!still);
  const [part, setPart] = useState(0);
  const [film, setFilm] = useState<string>();
  const time = useRef(0);
  useEffect(() => {
    const root = document.documentElement;
    const follow = () => {
      time.current = video.current!.currentTime;
      setFilm(root.dataset.theme === 'dark' ? dark : light);
    };
    follow();
    const theme = new MutationObserver(follow);
    theme.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => theme.disconnect();
  }, []);
  useEffect(() => {
    if (film) video.current!.currentTime = time.current;
  }, [film]);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) setWanted(false);
  }, []);
  useEffect(() => {
    const el = video.current!;
    let frame = 0;
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const at = PARTS.findLastIndex((x) => el.currentTime >= x.from - 0.05);
      const to = PARTS[at + 1]?.from ?? (el.duration || 60);
      setPart(at);
      bar.current!.style.setProperty('--ds-done', String((el.currentTime - PARTS[at].from) / (to - PARTS[at].from)));
    };
    if (!wanted || !film) return el.pause();
    const hero = el.closest('section')!;
    let seen = false;
    const run = () => {
      cancelAnimationFrame(frame);
      if (!seen || hero.hasAttribute('data-covered')) return el.pause();
      el.play().catch(() => {});
      follow();
    };
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      run();
    });
    const cover = new MutationObserver(run);
    sight.observe(el);
    el.addEventListener('webkitendfullscreen', run);
    cover.observe(hero, { attributes: true, attributeFilter: ['data-covered'] });
    return () => {
      sight.disconnect();
      el.removeEventListener('webkitendfullscreen', run);
      cover.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [wanted, film]);
  const jump = (i: number) => {
    video.current!.currentTime = PARTS[i].from;
    setPart(i);
    setWanted(true);
  };
  const enlarge = async () => {
    const el = video.current! as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
    setWanted(true);
    if ('webkitSupportsPresentationMode' in el && el.webkitEnterFullscreen && el.readyState) return el.webkitEnterFullscreen();
    await el.requestFullscreen?.().catch(() => {});
    await (screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> }).lock?.('landscape').catch(() => {});
  };
  return (
    <figure className="site-home-clip" data-part="app">
      <div>
        <img src={lightFirst} alt="" loading="lazy" />
        <img src={darkFirst} alt="" loading="lazy" data-dark />
        <video ref={video} src={film} muted loop playsInline preload="metadata" aria-label="Flipbook in use: a mood board and a design brief, the app’s components, the main color changing to green, a request typed to Claude Code, three designs arriving in Flipbook, one of them approved, and Claude Code building it in the app." />
      </div>
      <div ref={bar} data-parts style={{ '--ds-done': 0 } as CSSProperties}>
        {PARTS.map(({ name }, i) => <button key={name} type="button" aria-current={i === part || undefined} onClick={() => jump(i)}>{name}</button>)}
        <span>
          <button type="button" aria-label={wanted ? 'Pause' : 'Play'} onClick={() => setWanted(!wanted)}>{wanted ? <Pause aria-hidden /> : <Play aria-hidden />}</button>
          <button type="button" data-enlarge onClick={enlarge}><Maximize aria-hidden />Full screen</button>
        </span>
      </div>
    </figure>
  );
}
