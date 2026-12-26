import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from 'react';
import { designIn } from '../../designs/client';
import type { Spot, Tracked } from '../../designs/wire';
import { Check, LoaderCircle, MessageSquareText, TriangleAlert, Undo2, X } from '../icons';
import { said } from '../item/useDoing';
import { addressOf, placeOf } from '../shell/address';
import { useShortcuts, useTools } from '../shell/context';
import { useAnswer } from '../shell/useAnswer';
import { Button, Field, IconButton, TextLink } from '../ui';
import type { Card } from './cards';
import { STATE_SAID, countOn, designRequest, elementName, elementRequest, isGoing, newComment, opensLeft, pinsOf, takesPins, type Comment, type CommentsNow, type Design, type Pin } from './pins';
import { ForAgent, useToAgent } from '../shell/ForAgent';

const TEXT_MOST = 2000;
const DRAFT = 'draft';
type Paper = 'light' | 'dark';
export type Followed = { id: string; paper: Paper };
type Draft = { variant: string; paper: Paper; spot: Spot; view: Comment['view'] };
type Asked = { variant: string; spot: Spot; view: Comment['view']; text: string };
type Doing = (what: 'reply' | 'stop' | 'back' | 'resolve', body: Record<string, unknown>) => Promise<string>;
type Notes = {
  round: string;
  design: Design | null;
  comments: Comment[];
  agent: CommentsNow['agent'];
  known: boolean;
  on: boolean;
  setOn: (on: boolean, byKey?: boolean) => void;
  from: RefObject<HTMLElement | null>;
  keyed: boolean;
  draft: Draft | null;
  setDraft: (draft: Draft | null) => void;
  open: { id: string; paper: Paper; byItself?: boolean } | null;
  setOpen: (open: Notes['open']) => void;
  add: (asked: Asked) => Promise<string>;
  act: Doing;
};

const NotesContext = createContext<Notes | null>(null);
const NONE: Comment[] = [];

type NotesFor = { round: string; can: boolean; design: Design | null; follow?: Followed; begun: (comment: Comment, paper: Paper, from: string) => Promise<void> };

export function useNotes({ round, can, design, follow, begun }: NotesFor) {
  const { api } = useTools();
  const { data, load } = useAnswer<CommentsNow>(`comments?run=${encodeURIComponent(round)}`, 'runs');
  const [on, setPicking] = useState(false);
  const [keyed, setKeyed] = useState(false);
  const from = useRef<HTMLElement | null>(null);
  const setOn: Notes['setOn'] = (next, byKey) => {
    if (next) {
      const held = document.activeElement as HTMLElement | null;
      from.current = held && held !== document.body ? held : document.querySelector<HTMLElement>('.fb-main');
      setKeyed(byKey || Boolean(held?.matches(':focus-visible')));
    }
    setPicking(next);
  };
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState<Notes['open']>(null);
  const sent = useRef(new Map<string, Paper>());
  const comments = can ? (data?.comments ?? NONE) : NONE;
  const trying = async (run: () => Promise<void>) => {
    try {
      await run();
      return '';
    } catch (e) {
      return e instanceof TypeError ? 'Flipbook didn’t answer. Try again in a moment.' : said(e);
    }
  };
  const add: Notes['add'] = (asked) =>
    trying(async () => {
      const paper = draft?.paper ?? 'light';
      const from = window.location.hash;
      const { comment } = await api.post<{ comment: Comment }>('comments', newComment(design, round, asked));
      if (design) return begun(comment, paper, from);
      sent.current.set(comment.id, paper);
      await load();
    });
  const act: Doing = (what, body) =>
    trying(async () => {
      const { comment } = await api.post<{ comment?: Comment }>(`comments/${what}`, { runId: round, ...body });
      if (comment && what === 'reply') sent.current.set(comment.id, open?.paper ?? 'light');
      if (what === 'stop' || what === 'resolve') sent.current.delete(String(body.id));
      await load();
    });
  useEffect(() => {
    if (follow) sent.current.set(follow.id, follow.paper);
  }, [follow]);
  useEffect(() => {
    for (const c of comments) {
      const paper = sent.current.get(c.id);
      if (!paper || isGoing(c)) continue;
      sent.current.delete(c.id);
      if (!open && !draft && !on) setOpen({ id: c.id, paper, byItself: true });
    }
  }, [comments, follow]);
  useEffect(() => {
    if (!can) setOn(false);
  }, [can]);
  const notes: Notes = { round, design, comments, agent: data?.agent ?? null, known: Boolean(data), on: on && can, setOn, from, keyed, draft, setDraft, open, setOpen, add, act };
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
  return notes && takesPins(props.card, notes.design) ? <PinsOn notes={notes} {...props} /> : null;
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
  const entered = useRef(false);
  useEffect(() => {
    if (!on) entered.current = false;
    if (!on || waiting || failed || entered.current || document.activeElement?.tagName === 'IFRAME') return;
    entered.current = true;
    frameOf()?.focus({ preventScroll: true });
  }, [on, waiting, failed]);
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
      {on && <Leave run={() => { notes.setOn(false); notes.from.current?.focus({ preventScroll: true }); }} />}
      {open?.byItself && open.paper === paper && <span className="fb-pins-heard" role="status">{mine.find((c) => c.id === open.id)?.messages.at(-1)?.text}</span>}
      {on && <p className="fb-pins-say" role="status">{notes.keyed ? 'Arrow keys move, Enter picks what you want changed' : 'Click what you want changed'}</p>}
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
              <Bubble left={opensLeft(pin, room)} quiet={comment ? open?.byItself : false} anchor={anchor} label={comment ? 'Comment' : 'New comment'} from={notes.from} close={() => (comment ? notes.setOpen(null) : notes.setDraft(null))}>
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

function Bubble({ left, quiet, anchor, label, from, close, children }: { from: RefObject<HTMLElement | null>; left: boolean; quiet?: boolean; anchor: string; label: string; close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    el.showPopover();
    if (!quiet) (el.querySelector<HTMLElement>('textarea') ?? el).focus({ preventScroll: true });
    const pin = el.parentElement?.querySelector<HTMLElement>('.fb-pin');
    return () => {
      if (el.contains(document.activeElement)) requestAnimationFrame(() => (pin?.isConnected ? pin : from.current)?.focus({ preventScroll: true }));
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

function Write({ label, placeholder, help, send, children }: { label: string; placeholder: string; help?: string; send: (text: string) => Promise<string>; children?: (text: string) => ReactNode }) {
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
      <Field label={label} rows={2} maxLength={TEXT_MOST} placeholder={placeholder} help={help} value={text} error={error} onChange={setText} onKeyDown={keys} />
      <div className="fb-bubble-do">
        {children?.(text)}
        <Button look="main" busy={busy} disabled={!text.trim()} onClick={() => void go()}>Send</Button>
      </div>
    </>
  );
}

const AS_NEW = 'Your change is drawn as a new option. This design stays as it is until you approve it.';
const SETTINGS = () => addressOf(placeOf('settings', { tab: 'agent' }));

function NewOne({ notes, draft, name, tag }: { notes: Notes; draft: Draft; name: string; tag: string }) {
  const toAgent = useToAgent();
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
        <Field label="What should change?" rows={2} maxLength={TEXT_MOST} value={text} onChange={setText} help={<>{notes.design && `${AS_NEW} `}Connect Claude Code or Codex in <TextLink href={SETTINGS()}>Settings</TextLink> to have it done here.</>} />
        <div className="fb-bubble-do">
          <ForAgent look="main" disabled={!text.trim()} onClick={() => void toAgent(notes.design ? designRequest(name, draft.spot, text.trim()) : elementRequest(name, tag, notes.round, draft.spot, text.trim()))} />
        </div>
      </>
    );
  }
  return (
    <>
      {head}
      <Write label="What should change?" placeholder="Make this smaller" help={notes.design ? AS_NEW : undefined} send={async (asked) => {
        const wrong = await notes.add({ variant: draft.variant, spot: draft.spot, view: draft.view, text: asked });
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
