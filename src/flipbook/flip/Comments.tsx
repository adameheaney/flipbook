import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from 'react';
import { designIn } from '../../designs/client';
import type { Spot, Tracked } from '../../designs/wire';
import { Check, Copy, LoaderCircle, MessageSquareText, TriangleAlert, Undo2, X } from '../icons';
import { said } from '../item/useDoing';
import { addressOf, placeOf } from '../shell/address';
import { useCopy, useShortcuts, useTools } from '../shell/context';
import { useAnswer } from '../shell/useAnswer';
import { Button, Field, IconButton, TextLink } from '../ui';
import { NOW, type Card } from './cards';
import { STATE_SAID, countOn, elementName, elementRequest, isGoing, opensLeft, pinsOf, type Comment, type CommentsNow, type Pin } from './pins';

const TEXT_MOST = 2000;
const DRAFT = 'draft';
type Paper = 'light' | 'dark';
type Draft = { variant: string; paper: Paper; spot: Spot; view: Comment['view'] };
type Doing = (what: 'add' | 'reply' | 'stop' | 'back' | 'resolve', body: Record<string, unknown>) => Promise<string>;
type Notes = {
  round: string;
  comments: Comment[];
  agent: CommentsNow['agent'];
  on: boolean;
  setOn: (on: boolean) => void;
  draft: Draft | null;
  setDraft: (draft: Draft | null) => void;
  open: { id: string; paper: Paper; byItself?: boolean } | null;
  setOpen: (open: Notes['open']) => void;
  act: Doing;
};

const NotesContext = createContext<Notes | null>(null);
const NONE: Comment[] = [];

export function useNotes(round: string, can: boolean) {
  const { api } = useTools();
  const { data, load } = useAnswer<CommentsNow>(`comments?run=${encodeURIComponent(round)}`, 'runs');
  const [on, setOn] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState<Notes['open']>(null);
  const sent = useRef(new Map<string, Paper>());
  const comments = can ? (data?.comments ?? NONE) : NONE;
  const act: Doing = async (what, body) => {
    try {
      const { comment } = await api.post<{ comment?: Comment }>(what === 'add' ? 'comments' : `comments/${what}`, { runId: round, ...body });
      if (comment && (what === 'add' || what === 'reply')) sent.current.set(comment.id, draft?.paper ?? open?.paper ?? 'light');
      if (what === 'stop' || what === 'resolve') sent.current.delete(String(body.id));
      await load();
      return '';
    } catch (e) {
      return e instanceof TypeError ? 'Flipbook didn’t answer. Try again in a moment.' : said(e);
    }
  };
  useEffect(() => {
    for (const c of comments) {
      const paper = sent.current.get(c.id);
      if (!paper || isGoing(c)) continue;
      sent.current.delete(c.id);
      if (!open && !draft && !on) setOpen({ id: c.id, paper, byItself: true });
    }
  }, [comments]);
  useEffect(() => {
    if (!can) setOn(false);
  }, [can]);
  const notes: Notes = { round, comments, agent: data?.agent ?? null, on: on && can, setOn, draft, setDraft, open, setOpen, act };
  return {
    notes,
    count: (id: string) => countOn(comments, id),
    busy: comments.some(isGoing),
    clear: () => {
      setOn(false);
      setDraft(null);
      setOpen(null);
    },
  };
}

export const NotesOn = ({ notes, children }: { notes: Notes; children: ReactNode }) => <NotesContext value={notes}>{children}</NotesContext>;

function Leave({ run }: { run: () => void }) {
  const now = useRef(run);
  now.current = run;
  const [keys] = useState(() => [{ keys: 'Escape', label: '', stage: true, run: () => now.current() }]);
  useShortcuts(keys);
  return null;
}

type PinsProps = { card: Card; name: string; example: string; paper: Paper; width: number; waiting: boolean; failed: boolean; box: RefObject<HTMLDivElement | null>; drawn: string };

export function Pins(props: PinsProps) {
  const notes = useContext(NotesContext);
  return notes && props.card.id !== NOW && !props.card.away ? <PinsOn notes={notes} {...props} /> : null;
}

function PinsOn({ notes, card, name, example, paper, width, waiting, failed, box, drawn }: PinsProps & { notes: Notes }) {
  const { on, draft, open, comments } = notes;
  const mine = comments.filter((c) => c.variant === card.id);
  const drafted = draft?.variant === card.id && draft.paper === paper ? draft : null;
  const spots = useMemo(() => [...mine.map((c) => ({ key: c.id, ...c.spot })), ...(drafted ? [{ key: DRAFT, ...drafted.spot }] : [])].map(({ key, path, tag, text, classes }) => ({ key, path, tag, text, classes })), [comments, drafted, card.id]);
  const wanted = JSON.stringify(spots);
  const [seen, setSeen] = useState<Tracked | null>(null);
  const [pins, setPins] = useState<Pin[]>([]);
  const [room, setRoom] = useState(Infinity);
  const frameOf = () => box.current?.querySelector('iframe') ?? null;
  const view = useRef<Comment['view']>({ example, theme: paper, width });
  view.current = { example, theme: paper, width };

  useEffect(() => {
    if (!on || waiting || failed) return;
    return designIn(frameOf())?.point(({ spot }) => {
      notes.setOpen(null);
      notes.setDraft({ variant: card.id, paper, spot, view: view.current });
      notes.setOn(false);
    });
  }, [on, waiting, failed, card.id, paper, drawn]);
  useEffect(() => {
    if (waiting || failed || !spots.length) return;
    return designIn(frameOf())?.track(spots, setSeen);
  }, [waiting, failed, wanted, drawn]);
  const place = () => {
    const frame = frameOf()?.getBoundingClientRect();
    const sheet = box.current?.getBoundingClientRect();
    if (!frame || !sheet) return;
    const stage = box.current!.closest('.fb-stage')?.getBoundingClientRect();
    setRoom((stage?.right ?? window.innerWidth) - sheet.left);
    const at = new Map(seen?.places.map((p) => [p.key, p.rect]));
    setPins(pinsOf(spots.filter((s) => failed || at.has(s.key)).map(({ key }) => ({ key, rect: failed ? null : (at.get(key) ?? null) })), frame, seen?.view ?? { w: 0, h: 0 }, sheet));
  };
  const again = useRef(place);
  again.current = place;
  useLayoutEffect(place, [seen, wanted, failed]);
  useEffect(() => {
    const sizes = new ResizeObserver(() => again.current());
    sizes.observe(box.current!);
    const stage = box.current!.closest('.fb-stage');
    if (stage) sizes.observe(stage);
    return () => sizes.disconnect();
  }, []);

  return (
    <div className="fb-pins" data-on={on || undefined}>
      {on && <Leave run={() => notes.setOn(false)} />}
      {open?.byItself && open.paper === paper && <span className="fb-pins-heard" role="status">{mine.find((c) => c.id === open.id)?.messages.at(-1)?.text}</span>}
      {on && <p className="fb-pins-say" role="status">Click what you want changed</p>}
      {pins.map((pin) => {
        const comment = mine.find((c) => c.id === pin.key);
        if (pin.key !== DRAFT && !comment) return null;
        const shown = pin.key === DRAFT ? Boolean(drafted) : open?.id === pin.key && open.paper === paper;
        const anchor = `--fb-pin-${paper}-${card.id}-${pin.key}`;
        return (
          <div key={pin.key}>
            {shown && pin.area && <i className="fb-pin-area" style={pin.area} aria-hidden="true" />}
            <button
              type="button"
              className="fb-pin"
              style={{ left: pin.x, top: pin.y, anchorName: anchor } as CSSProperties}
              data-state={comment?.state ?? DRAFT}
              aria-expanded={shown}
              aria-label={comment ? `Comment on ${elementName(comment.spot)}. ${STATE_SAID[comment.state]}` : 'New comment'}
              onClick={() => {
                if (!comment) return;
                notes.setDraft(null);
                notes.setOpen(shown ? null : { id: comment.id, paper });
              }}
            >
              <Face state={comment?.state} />
            </button>
            {shown && (
              <Bubble left={opensLeft(pin, room)} quiet={comment ? open?.byItself : false} anchor={anchor} label={comment ? 'Comment' : 'New comment'} close={() => (comment ? notes.setOpen(null) : notes.setDraft(null))}>
                {comment ? <Thread key={comment.id} notes={notes} comment={comment} /> : drafted && <NewOne notes={notes} draft={drafted} name={name} tag={card.tag} />}
              </Bubble>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Face({ state }: { state?: Comment['state'] }) {
  if (state === 'working' || state === 'waiting') return <LoaderCircle className="fb-spin" aria-hidden />;
  if (state === 'failed') return <TriangleAlert aria-hidden />;
  return <MessageSquareText aria-hidden />;
}

function Bubble({ left, quiet, anchor, label, close, children }: { left: boolean; quiet?: boolean; anchor: string; label: string; close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    el.showPopover();
    if (!quiet) (el.querySelector<HTMLElement>('textarea') ?? el).focus({ preventScroll: true });
    const pin = el.parentElement?.querySelector<HTMLElement>('.fb-pin');
    return () => {
      if (el.contains(document.activeElement)) requestAnimationFrame(() => pin?.isConnected && pin.focus({ preventScroll: true }));
    };
  }, []);
  return (
    <div
      ref={box}
      popover="manual"
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      className="fb-bubble"
      data-ground="panel"
      data-side={left ? 'left' : undefined}
      style={{ positionAnchor: anchor } as CSSProperties}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
    >
      <Leave run={close} />
      {children}
    </div>
  );
}

function Write({ label, placeholder, send, children }: { label: string; placeholder: string; send: (text: string) => Promise<string>; children?: (text: string) => ReactNode }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    const wrong = await send(text.trim());
    setBusy(false);
    setError(wrong);
    if (!wrong) setText('');
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void go();
  };
  return (
    <>
      <Field label={label} rows={2} maxLength={TEXT_MOST} placeholder={placeholder} value={text} error={error} onChange={setText} onKeyDown={keys} />
      <div className="fb-bubble-do">
        {children?.(text)}
        <Button look="main" busy={busy} disabled={!text.trim()} onClick={() => void go()}>Send</Button>
      </div>
    </>
  );
}

const SETTINGS = () => addressOf(placeOf('settings', { tab: 'agent' }));

function NewOne({ notes, draft, name, tag }: { notes: Notes; draft: Draft; name: string; tag: string }) {
  const copy = useCopy();
  const [text, setText] = useState('');
  const head = (
    <header>
      <b>{elementName(draft.spot)}</b>
      <IconButton label="Cancel" icon={X} onClick={() => notes.setDraft(null)} />
    </header>
  );
  if (!notes.agent) {
    return (
      <>
        {head}
        <Field label="What should change?" rows={2} maxLength={TEXT_MOST} value={text} onChange={setText} help={<>Connect Claude Code or Codex in <TextLink href={SETTINGS()}>Settings</TextLink> to have it done here.</>} />
        <div className="fb-bubble-do">
          <Button look="main" icon={Copy} disabled={!text.trim()} onClick={() => void copy(elementRequest(name, tag, notes.round, draft.spot, text.trim()))}>Copy request</Button>
        </div>
      </>
    );
  }
  return (
    <>
      {head}
      <Write label="What should change?" placeholder="Make this smaller" send={async (asked) => {
        const wrong = await notes.act('add', { variant: draft.variant, spot: draft.spot, view: draft.view, text: asked });
        if (!wrong) notes.setDraft(null);
        return wrong;
      }} />
    </>
  );
}

function Thread({ notes, comment }: { notes: Notes; comment: Comment }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const { id, state, messages } = comment;
  const going = isGoing(comment);
  const end = useRef<HTMLOListElement>(null);
  useEffect(() => {
    end.current?.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }, [messages.length, state]);
  const act = async (what: Parameters<Doing>[0], body: Record<string, unknown> = {}) => {
    if (busy) return false;
    setBusy(what);
    const wrong = await notes.act(what, { id, ...body });
    setError(wrong);
    setBusy('');
    return !wrong;
  };
  return (
    <>
      <header>
        <b>{elementName(comment.spot)}</b>
        <IconButton label="Resolve" icon={Check} onClick={() => void act('resolve').then((ok) => ok && notes.setOpen(null))} />
        <IconButton label="Close" hint="Esc" icon={X} onClick={() => notes.setOpen(null)} />
      </header>
      <ol ref={end} aria-live="polite">
        {messages.map((m, i) => (
          <li key={`${m.at}-${i}`} data-by={m.by}>{m.text}</li>
        ))}
        {(going || state === 'stopped') && <li data-by="flipbook">{STATE_SAID[state]}</li>}
      </ol>
      {going ? (
        <div className="fb-bubble-do">
          <Button busy={busy === 'stop'} onClick={() => void act('stop')}>Stop</Button>
        </div>
      ) : (
        <>
          {(state === 'failed' || state === 'stopped' || comment.canPutBack) && (
            <div className="fb-bubble-also">
              {comment.canPutBack && <Button icon={Undo2} busy={busy === 'back'} onClick={() => void act('back')}>Put it back</Button>}
              {(state === 'failed' || state === 'stopped') && <Button busy={busy === 'reply'} onClick={() => void act('reply', { text: '' })}>Try again</Button>}
              {state === 'failed' && <TextLink href={SETTINGS()}>Change the model</TextLink>}
            </div>
          )}
          <Write label="Reply" placeholder="Change something about it" send={(text) => notes.act('reply', { id, text })} />
        </>
      )}
      {error && <p className="fb-bubble-bad" role="alert">{error}</p>}
    </>
  );
}
