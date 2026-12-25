import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Combine } from '../../types';
import { ArrowUp, Copy, LoaderCircle, X } from '../icons';
import { addressOf, placeOf } from '../shell/address';
import { useTools } from '../shell/context';
import { useAnswer } from '../shell/useAnswer';
import { Button, Field, Menu, TextLink } from '../ui';
import { NOTE_MOST } from './picks';

const REST = 700;
const COUNTS = [1, 2, 3];
const inWords = (n: number) => (n === 1 ? '1 option' : `${n} options`);
type JobAgents = { now: string; agents: { id: string; name: string }[] };
type Working = Extract<Combine, { state: 'working' }>;

export type AskWay = { by: 'agent'; busy: boolean; ask: (text: string, count: number) => void } | { by: 'copy'; copy: () => void; connect: boolean } | { by: 'picks' };
type AskProps = { tag: string; note: string; unsaved: string | null; save: (note: string) => Promise<string>; way: AskWay; failed?: string };

const HELP = { agent: '', copy: 'Your agent draws it from its own chat.', picks: 'Goes along with your picks.' };

export function Ask({ tag, note, unsaved, save, way, failed }: AskProps) {
  const { toasts } = useTools();
  const [text, setText] = useState(unsaved ?? note);
  const [error, setError] = useState('');
  const kept = useRef(note);
  const latest = useRef({ text, save });
  latest.current = { text, save };
  const gone = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const now = latest.current.text.trim();
    if (now === kept.current) return;
    const was = kept.current;
    kept.current = now;
    const wrong = await latest.current.save(now);
    if (wrong && kept.current === now) kept.current = was;
    if (wrong && gone.current) toasts.show({ text: `What you wrote about ${tag} isn’t saved. ${wrong}`, bad: true });
    setError(wrong && `This isn’t saved yet. ${wrong}`);
  }, [toasts, tag]);
  useEffect(() => {
    gone.current = false;
    void flush();
    return () => {
      gone.current = true;
      void flush();
    };
  }, [flush]);
  useEffect(() => {
    if (note === kept.current || latest.current.text.trim() !== kept.current) return;
    kept.current = note;
    setText(note);
  }, [note]);
  const [count, setCount] = useState(1);
  const says = useId();
  const send = () => {
    const said = latest.current.text.trim();
    void flush();
    if (way.by === 'agent' && !way.busy && said) way.ask(said, count);
  };
  const title = way.by === 'picks' ? `Change something in ${tag}` : `Ask for a change to ${tag}`;
  const none = !text.trim();
  const wrong = error || (failed && `It wasn’t drawn. ${failed}`);
  const help = way.by === 'copy' && way.connect ? <>Claude Code or Codex can draw this for you. <TextLink href={addressOf(placeOf('settings', { tab: 'agent' }))}>Connect one</TextLink></> : HELP[way.by];
  return (
    <section className="fb-ask" onBlur={() => void flush()}>
      <h3>{title}</h3>
      <div className="fb-ask-box">
        <Field label={title} rows={3} maxLength={NOTE_MOST} placeholder="Make the header calmer" value={text} aria-invalid={wrong ? true : undefined} aria-describedby={wrong || help ? says : undefined} onEnter={send} onChange={(next) => {
          latest.current.text = next;
          setText(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void flush(), REST);
        }} />
        {way.by !== 'picks' && (
          <div className="fb-ask-do">
            {way.by === 'agent' ? (
              <>
                <Menu label="How many to draw" text={inWords(count)} ticks items={COUNTS.map((n) => ({ id: String(n), label: inWords(n), checked: n === count, run: () => setCount(n) }))} />
                <WhichAgent />
                <Button look="main" icon={ArrowUp} busy={way.busy} disabled={none} onClick={send}>Ask</Button>
              </>
            ) : (
              <Button icon={Copy} disabled={none} onClick={way.copy}>Copy for your agent</Button>
            )}
          </div>
        )}
      </div>
      {wrong ? <p id={says} data-bad role="alert">{wrong}</p> : help && <p id={says}>{help}</p>}
    </section>
  );
}

function WhichAgent() {
  const { api } = useTools();
  const known = useAnswer<{ comments: JobAgents }>('agents/jobs');
  const jobs = known.data?.comments;
  if (!jobs || jobs.agents.length < 2) return null;
  const choose = (agent: string) => void api.put('agents/jobs', { job: 'comments', agent }).then(known.load, known.load);
  return <Menu label="Who draws it" text={jobs.agents.find((a) => a.id === jobs.now)?.name ?? ''} ticks items={jobs.agents.map((a) => ({ id: a.id, label: a.name, checked: a.id === jobs.now, run: () => choose(a.id) }))} />;
}

export function Asking({ working, asked, fresh, here, stopping, stop }: { working: Working; asked: string; fresh: boolean; here: boolean; stopping: boolean; stop: () => void }) {
  const { agent, tried = 0, of = 1 } = working;
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (fresh) head.current?.focus();
  }, []);
  return (
    <section className="fb-asking" aria-live="polite">
      <h3 ref={head} tabIndex={-1}><LoaderCircle className="fb-spin" aria-hidden />{agent} is drawing {of > 1 ? `option ${Math.min(tried + 1, of)} of ${of}` : 'your change'}</h3>
      {asked && <q>{asked}</q>}
      {!here && <p>It opens here when it is ready.</p>}
      <div className="fb-side-do">
        <Button icon={X} busy={stopping} onClick={stop}>Stop</Button>
      </div>
    </section>
  );
}
