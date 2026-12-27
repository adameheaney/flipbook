import { Component, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Copy, RefreshCw } from '../icons';
import { Button, Field, Note } from '../ui';
import { useCopy, useLive, useTools } from './context';
import { ForAgent, useToAgent } from './ForAgent';
import { useAnswer } from './useAnswer';
import { fixAsk, unreadSays, type Unread } from './unread';

const START = 'npm start';

export function useSlow(ms = 5000) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return slow;
}

export const Torn = () => (
  <svg className="fb-torn" viewBox="0 0 120 112" aria-hidden="true">
    <path className="fb-torn-paper" d="M20 14h80v44l-13 8-13-9-14 9-13-9-14 9-13-8z" />
    <path d="M36 32h38M36 44h24" />
    <g transform="rotate(7 60 90) translate(3 5)">
      <path className="fb-torn-paper" d="M20 69l13 8 14-9 13 9 14-9 13 9 13-8v28H20z" />
    </g>
  </svg>
);

export const Sheets = () => (
  <div className="fb-sheets" aria-hidden="true">
    {['a', 'b', 'c'].map((x) => (
      <span key={x}>
        <i />
      </span>
    ))}
  </div>
);

type TroubleProps = { title: string; line: ReactNode; where?: string; said?: string; art?: ReactNode; quiet?: boolean; children?: ReactNode };

export function Trouble({ title, line, where, said, art, quiet, children }: TroubleProps) {
  return (
    <div className="fb-state">
      <section className="fb-trouble" role={quiet ? undefined : 'alert'}>
        {art ?? <Torn />}
        <h1>{title}</h1>
        <p>{line}</p>
        {where && <code>{where}</code>}
        {children && <div className="fb-trouble-do">{children}</div>}
        {said && (
          <details>
            <summary>What the error said</summary>
            <pre>{said}</pre>
          </details>
        )}
      </section>
    </div>
  );
}

export function TryAgain({ then, main = true }: { then: () => unknown; main?: boolean }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    await Promise.all([then(), new Promise((done) => setTimeout(done, 400))]).catch(() => {});
    setBusy(false);
  };
  return (
    <Button look={main ? 'main' : 'plain'} icon={RefreshCw} busy={busy} onClick={run}>
      {busy ? 'Trying' : 'Try again'}
    </Button>
  );
}

function StartIt() {
  const copy = useCopy();
  return (
    <Button icon={Copy} onClick={() => copy(START, 'Copied. Run it in Flipbook’s folder')}>
      <code>{START}</code>
    </Button>
  );
}

export function StopBar() {
  const { live } = useTools();
  const { phase, stopped, error } = useLive();
  if (phase !== 'ready' || (!stopped && !error)) return null;
  return (
    <div className="fb-stop-bar" role="alert" data-ground="panel">
      <i />
      <p>
        <b>{stopped ? 'Flipbook stopped.' : 'Your latest changes couldn’t be read.'}</b> {stopped ? 'You can still look around, but nothing you change is saved.' : error}
      </p>
      {stopped && <StartIt />}
      <TryAgain then={live.retry} />
    </div>
  );
}

const UNREAD_AGAIN_MS = 5000;

export function UnreadBar({ off }: { off: string[] }) {
  const { phase, workspace } = useLive();
  const toAgent = useToAgent();
  const { data, load } = useAnswer<{ files: Unread[] }>('unreadable', 'tokens', 'standards', 'artifacts', 'runs', 'board');
  const root = workspace?.current.root;
  useEffect(() => void (phase === 'ready' && load()), [load, phase, root]);
  const told = (data?.files ?? []).filter((f) => !off.includes(f.file));
  const shown = phase === 'ready' && told.length > 0;
  useEffect(() => {
    if (!shown) return;
    const again = setInterval(() => void load(), UNREAD_AGAIN_MS);
    return () => clearInterval(again);
  }, [shown, load]);
  if (!shown) return null;
  const { title, line } = unreadSays(told);
  return (
    <div className="fb-stop-bar" role="alert" data-ground="panel">
      <i />
      <p>
        <b>{title}</b> {line}
      </p>
      <ForAgent onClick={() => void toAgent(fixAsk(told))} />
    </div>
  );
}

export function Closed() {
  const { live } = useTools();
  return (
    <Trouble art={<Note size={92} asleep />} title="Flipbook isn’t running" line="Start it in its folder, and this page opens by itself.">
      <StartIt />
      <TryAgain then={live.retry} />
    </Trouble>
  );
}

export function Lost() {
  const { live } = useTools();
  const { error } = useLive();
  return (
    <Trouble title="Your workspace didn’t load" line="Flipbook is running, but it couldn’t read your designs." said={error}>
      <TryAgain then={live.retry} />
    </Trouble>
  );
}

export function FolderGone() {
  const { live, toasts, setup } = useTools();
  const { workspace } = useLive();
  const gone = workspace?.missing ?? { path: workspace?.current.path ?? '', name: workspace?.current.name ?? '' };
  const [path, setPath] = useState(gone.path);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const open = async (to: string | null) => {
    setBusy(to === null ? 'sample' : 'folder');
    setError('');
    setup.stay();
    try {
      await live.switchTo(to);
      toasts.show({ text: to === null ? 'This is the sample' : 'Found it' });
    } catch (e) {
      setError(e instanceof TypeError ? 'Flipbook didn’t answer. Try again in a moment.' : (e as Error).message);
    }
    setBusy('');
  };
  return (
    <Trouble title={`${gone.name} isn’t where it was`} line="Its folder was moved, renamed or deleted. Flipbook hasn’t touched anything.">
      <Field label="Where is it now?" value={path} spellCheck={false} error={error} onChange={(v) => { setPath(v); setError(''); }} onEnter={() => path.trim() && open(path)} />
      <Button look="main" busy={busy === 'folder'} disabled={!path.trim()} onClick={() => open(path)}>
        Open folder
      </Button>
      <Button busy={busy === 'sample'} onClick={() => open(null)}>
        Open the sample
      </Button>
    </Trouble>
  );
}

const Bar = ({ w }: { w: string }) => <i className="fb-sk" style={{ width: w }} />;

export const SideWait = () => (
  <div className="fb-wait-rows" role="status" aria-label="Loading">
    {['a', 'b', 'c'].map((x) => (
      <div key={x}>
        <i className="fb-sk" />
        <span>
          <Bar w="52%" />
          <Bar w="76%" />
        </span>
      </div>
    ))}
  </div>
);

export function ListWait({ title, rows, small }: { title: string; rows: boolean; small?: boolean }) {
  return (
    <div aria-hidden="true">
      <header>
        <h2>{title}</h2>
      </header>
      <div className={rows ? 'fb-wait-rows' : 'fb-wait-tiles'} data-small={small || undefined}>
        {Array.from({ length: rows ? 4 : small ? 8 : 3 }, (_, i) => (
          <div key={i}>
            <i className="fb-sk" />
            <span>
              <Bar w="52%" />
              {rows && <Bar w="76%" />}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const LINES = [['46%', '72%'], ['58%', '54%'], ['38%', '84%'], ['52%', '63%']];
export const DocWait = () => (
  <div className="fb-doc-wait" role="status" aria-label="Opening your workspace">
    <i className="fb-sk" />
    {LINES.map(([a, b]) => (
      <div key={a}>
        <Bar w={a} />
        <span>
          <Bar w="100%" />
          <Bar w={b} />
        </span>
      </div>
    ))}
  </div>
);

export function MainWait({ text = 'Opening your workspace' }: { text?: string }) {
  const slow = useSlow();
  return (
    <div className="fb-main-wait" role="status">
      <Bar w="210px" />
      <div>
        <Sheets />
        <p>{text}</p>
        <small>{slow && 'Still going. A big workspace takes longer the first time.'}</small>
      </div>
    </div>
  );
}

type SafeProps = { name: string; at?: string; children: ReactNode };
export class Safe extends Component<SafeProps, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }
  componentDidUpdate(before: SafeProps) {
    if (before.at !== this.props.at && this.state.error) this.setState({ error: null });
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <Trouble title={`${this.props.name} didn’t load`} line="Everything else still works." said={error.message}>
        <TryAgain then={() => this.setState({ error: null })} />
      </Trouble>
    );
  }
}
