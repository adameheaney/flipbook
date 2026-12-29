import { useRef, useState, type ReactNode, type Ref } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import '@fontsource-variable/figtree/index.css';
import '@fontsource-variable/outfit/index.css';
import '@fontsource-variable/newsreader/opsz.css';
import '../../src/flipbook/tokens.generated.css';
import { to, type PageId } from '../pages';
import { LICENSE, OUT, PROMPT, REPO } from '../release';
import { Flippy, type FlippyHandle } from './Flippy';
import { Intro } from './Intro';
import { Notes } from './Notes';
import { Tiles } from './Tiles';
import './shared.css';

const GitHub = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8" /></svg>
);

const SOON = 'Download, coming soon';
const here = (id: PageId, now: PageId) => (id === now ? ('page' as const) : id === 'docs' && now.startsWith('docs') ? ('true' as const) : undefined);
const go = (id: PageId, now: PageId) => ({ href: to(id), 'data-to': id, 'aria-current': here(id, now) });

const Top = ({ now, logo, arriving }: { now: PageId; logo: Ref<FlippyHandle>; arriving: boolean }) => (
  <header className="site-top" data-part="header">
    <nav aria-label="Main">
      <a href={to('home')} className="site-logo" aria-label="Flipbook beta, home page" data-hidden={arriving || undefined}><Flippy ref={logo} awake={false} /><b>flipbook</b><small>Beta</small></a>
      <a {...go('compare', now)}>Compare</a>
      <a {...go('docs', now)}>Docs</a>
    </nav>
    <nav aria-label="Get Flipbook">
      <a href={REPO} aria-label="GitHub"><GitHub /><span>GitHub</span></a>
      <a {...go('download', now)} data-main>{OUT ? 'Download' : <><span>{SOON}</span><i aria-hidden="true">Coming soon</i></>}</a>
    </nav>
  </header>
);

export function Ask({ children }: { children: ReactNode }) {
  const [copied, setCopied] = useState<boolean>();
  const text = useRef<HTMLTextAreaElement>(null);
  const copy = async (button: HTMLButtonElement) => {
    try {
      await navigator.clipboard.writeText(PROMPT);
    } catch {
      text.current?.select();
      const done = document.execCommand('copy');
      button.focus();
      if (!done) return setCopied(false);
    }
    setCopied(true);
  };
  return (
    <>
      <button type="button" className="site-btn" onClick={(e) => copy(e.currentTarget)}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? 'Copied. Paste it to your agent' : copied === false ? 'Couldn’t copy. Try again' : children}</button>
      <textarea ref={text} readOnly tabIndex={-1} aria-hidden="true" value={PROMPT} />
    </>
  );
}

export const Get = () => (
  <div className="site-get" data-part="get">
    <a href={to('download')} className="site-btn" data-main><Download aria-hidden />{OUT ? 'Download' : SOON}</a>
    {OUT && <Ask>Ask your agent to get started</Ask>}
  </div>
);

function Foot({ now }: { now: PageId }) {
  const [front, setFront] = useState('flippy');
  return (
    <footer className="site-foot" data-front={front} data-part="footer">
      <div>
        <div className="site-in">
          <div>
            <h2>Source available.<br />Read it, change your own&nbsp;copy.</h2>
            <a href={REPO} className="site-btn" data-main><GitHub />See the code</a>
          </div>
          <nav aria-label="Footer">
            <div><p>Flipbook</p><a {...go('compare', now)}>Compare</a><a {...go('pricing', now)}>Pricing</a><a {...go('download', now)}>Download</a></div>
            <div><p>Learn</p><a {...go('docs', now)}>Docs</a><a {...go('changelog', now)}>Changelog</a></div>
            <div><p>Code</p><a href={REPO}>GitHub</a><a href={LICENSE}>License</a></div>
          </nav>
          <p>Flipbook {import.meta.env.FLIPBOOK_VERSION} beta for Windows, Mac and Linux</p>
        </div>
      </div>
      <div className="site-name"><Tiles front={front} /><div data-words><Notes onFront={setFront} /><b aria-hidden="true">flipbook</b></div></div>
    </footer>
  );
}

export function Page({ now, children }: { now: PageId; children: ReactNode }) {
  const [arriving, setArriving] = useState(true);
  const logo = useRef<FlippyHandle>(null);
  return (
    <>
      <div className="site">
        <Top now={now} logo={logo} arriving={arriving} />
        <main>{children}</main>
        <Foot now={now} />
      </div>
      <Intro guide={logo} onDone={() => setArriving(false)} />
    </>
  );
}
