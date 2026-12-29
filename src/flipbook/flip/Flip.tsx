import type { MouseEvent, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { drawnSpec, shellPreviewKey, shellsStamp } from '../../shells';
import { itemDrawKey } from '../../tokenShowcase';
import type { Artifact, Kind, Run, Spec, StaleReason } from '../../types';
import { viewPath } from '../../viewAddress';
import { whatChanged } from '../whatChanged';
import { ArrowRight, Blend, Check, Focus, MessageSquarePlus, RotateCcw, Trash2, X } from '../icons';
import { ExampleTools, SaveExample } from '../item/ExampleTools';
import { ItemDetails } from '../item/ItemDetails';
import { ItemHistory } from '../item/ItemHistory';
import { PartPage, Situations } from '../item/PartPage';
import { PlayPanel } from '../item/PlayPanel';
import { StageChip } from '../item/StageChip';
import { Tune } from '../item/Tune';
import { canSave, savedProps } from '../item/play';
import { putAwayRounds, roundPlace, standIn } from '../item/history';
import { isCurrent, tuningOf } from '../item/tunes';
import { usePlay } from '../item/usePlay';
import { useDoing } from '../item/useDoing';
import type { Version } from '../../versions';
import { useStory, type Story } from '../item/useStory';
import { COMPARE, placeOf, placeOfRound, type Place } from '../shell/address';
import { directionsAsk } from '../shell/asks';
import { useDoor, useLive, useShortcuts, useTools } from '../shell/context';
import { PageHead } from '../shell/Page';
import { roundName, spoken, waitingRounds } from '../shell/places';
import { ChangeLines } from '../shell/PlainLines';
import { MainWait, Trouble, Sheets } from '../shell/States';
import { go } from '../shell/useAddress';
import { useAnswer } from '../shell/useAnswer';
import { Button, Dialog, IconButton, TextLink } from '../ui';
import { Approved } from './Approved';
import { Board } from './Board';
import { NOW, agentsPick, askFor, cardsOf, examplesOf, firstCard, inQuestion, isAgentsPick, isDone, nextLeft, nextUnpicked, othersReady, questionsOf, recordTitle, roundsOfItem, stepCard, type Card } from './cards';
import type { Aim } from './Canvas';
import { Compare } from './Compare';
import { Coming, useComing } from './Coming';
import { NotesOn, useNotes, type Followed } from './Comments';
import { useCrashes, useFailure } from './Cover';
import { Earlier } from './Earlier';
import { UseAnyway } from './UseAnyway';
import { versionTrouble } from './failures';
import { fixAsk, foundOn, oldLine, problems, rulesAsk, withRules, type ItemChecks, type RulesOn } from './found';
import { FoundList, FoundMenu } from './FoundList';
import type { Paper } from './look';
import { goingSaid } from './going';
import { InScenes } from './InScenes';
import { RoundMenu } from './RoundMenu';
import { Share } from './Share';
import { About, Side, TryIt } from './Side';
import { NewerNotice } from './NewerNotice';
import { canCombine, combinedInto, whyCopied } from './picks';
import { newerRound, restingRound } from './newer';
import { approvedDesign, canComment, type Comment } from './pins';
import { Pile, Room, ViewMenu } from './Stage';
import { Strip } from './Strip';
import { useAside, useRoundActions, useSpecs } from './useRound';
import { Change } from './Change';
import { ForAgent, useToAgent } from '../shell/ForAgent';

const TRUST = 'studio.trustNotice';
const trusted = () => {
  try {
    return localStorage.getItem(TRUST) === 'seen';
  } catch {
    return false;
  }
};
const PICK_REST = 260;
const NO_TUNES = {};

type Landing = { run: string; variant: string; comment?: Followed } | null;
let carried: Landing = null;
type FlipProps = { place: Place; run?: Run; artifact?: Artifact; onList?: () => void };

export function Flip({ place, run, artifact, onList }: FlipProps) {
  const { runs, project } = useLive();
  const item = artifact ?? project!.artifacts.find((a) => run && a.kind === run.kind && a.name === run.name);
  const of = item ?? run!;
  const kind = of.kind as Kind;
  const story = useStory(kind, of.name, item);
  const [landing, setLanding] = useState<Landing>(() => carried);
  const [at, setAt] = useState('');
  const [details, setDetails] = useState<HTMLElement | null>(null);
  const [writing, setWriting] = useState(false);
  const { live, look: looks, toasts } = useTools();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const carry = (to: NonNullable<Landing>) => {
    carried = to;
    setLanding(to);
  };
  const land = (r: Run, variant: string) => {
    carry({ run: r.id, variant });
    go(roundPlace(place, r));
  };
  const begun = async ({ id, run: round = '', variant }: Comment, paper: Followed['paper'], from: string) => {
    const here = () => window.location.hash === from;
    const to = { run: round, variant, comment: { id, paper } };
    if (here()) carry(to);
    await live.retry();
    const started = live.get().runs.find((r) => r.id === round);
    if (started && here()) {
      carry(to);
      go(roundPlace(place, started));
    }
    toasts.show({ text: 'Round started from your approved design, which stays as it is' });
  };
  const gone = place.round && !run ? putAwayRounds(story.past?.rounds ?? [], { kind, name: of.name }, runs).find((r) => r.id === place.round) : undefined;
  const lost = !place.version && Boolean(place.round) && !run && !gone;
  const pinned = Boolean(place.version || place.round);
  const held = useRef('');
  const resting = pinned || writing ? undefined : restingRound(runs, { kind, name: of.name }, held.current);
  useEffect(() => {
    held.current = resting?.id ?? '';
  }, [resting?.id]);
  if (place.version ? !story.versions : lost && story.past?.of !== runs) return story.failed ? <Trouble title="Its history didn’t load" line="Your files are fine. Reading them back went wrong." said={story.failed}><Button onClick={() => void story.again()}>Try again</Button></Trouble> : <MainWait text="Opening its history" />;
  const shown = place.version || lost ? undefined : (run ?? gone ?? resting);
  const same = { place, kind, name: of.name, tokens: project!.tokens.hash, story };
  const past = (text: string) => <ItemHistory {...same} text={text} run={shown} at={lost ? '' : at} paper={look.paper === 'dark' ? 'dark' : 'light'} land={land} />;
  const base = { ...same, artifact: item, onList, details, showing: setAt, past };
  return (
    <Room side={(hide) => <Side hide={hide} details={setDetails} />}>
      {place.version === COMPARE ? (
        <Compare {...base} />
      ) : place.version ? (
        <Earlier {...base} />
      ) : lost ? (
        <Trouble quiet title="That round isn’t here" line="It may have been deleted. The rounds that are left are in its history.">
          {past('History')}
          <Button onClick={() => go({ ...place, round: '' })}>Open {spoken(of.name)}</Button>
        </Trouble>
      ) : (
        <Round key={shown?.id ?? 'now'} {...base} run={shown} landing={landing} begun={begun} writing={setWriting} landed={() => {
          carried = null;
          setLanding(null);
        }} />
      )}
    </Room>
  );
}

export type StageProps = { place: Place; artifact?: Artifact; kind: Kind; name: string; tokens: string; story: Story; onList?: () => void; details: HTMLElement | null; showing: (at: string) => void; past: (text: string) => ReactNode };

function Round({ place, run: stored, artifact, kind, name, tokens, story, onList, details, showing, past: history, landing, landed, begun, writing }: StageProps & { run?: Run; landing: Landing; landed: () => void; writing: (on: boolean) => void; begun: Parameters<typeof useNotes>[0]['begun'] }) {
  const { api, live, look: looks, teller, tunes, quiet: silence } = useTools();
  const quiet = useSyncExternalStore(silence.subscribe, silence.get).includes(stored?.id ?? '');
  const { runs, project } = useLive();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const tuned = useSyncExternalStore(tunes.subscribe, tunes.get);
  const toAgent = useToAgent();
  const part = kind === 'component';
  const gone = Boolean(stored?.dismissed);
  const run = useMemo(() => (stored?.dismissed ? standIn(stored) : stored), [stored]);
  const past = useAside(run, story.past);
  const artifacts = project!.artifacts;
  const cards = useMemo(() => {
    const shell = shellsStamp(artifacts, artifact);
    return cardsOf(run, artifact, past).map((c) => ({ ...c, mark: c.id === NOW ? itemDrawKey(artifact!.spec, shellPreviewKey(artifact!.spec, artifacts, kind)) : `${c.mark}-${shell}` }));
  }, [run, artifact, artifacts, past, kind]);
  const specOf = useSpecs(cards, artifact);
  const rounds = run ? roundsOfItem(runs, run) : [];
  const n = run ? rounds.findIndex((r) => r.id === run.id) : -1;
  const act = useRoundActions(run, n + 1, story.again);
  const questions = useMemo(() => questionsOf(run), [run]);
  const wants = landing && landing.run === run?.id ? landing.variant : '';

  const [topic, setTopic] = useState(() => (questions.find((q) => q.options.includes(wants)) ?? nextUnpicked(questions, act.picked) ?? questions[0])?.n ?? 0);
  const question = questions.find((q) => q.n === topic) ?? questions[0];
  const strip = inQuestion(cards, question);
  const [wanted, setWanted] = useState(() => wants || firstCard(strip, run, question && act.picked(question.n)));
  const before = useRef(wanted);
  const touched = useRef(Boolean(wants));
  const card = strip.find((c) => c.id === wanted) ?? strip.find((c) => c.id === firstCard(strip, run));
  const at = card?.id ?? '';
  const several = cards.length > 1 && Boolean(run);
  const [wide, setWide] = useState(false);
  useDoor('one', () => setWide(false));
  const board = wide && several;
  const [aim, setAim] = useState<Aim>(null);
  const point = (to: string, how: 'fit' | 'center' = 'fit') => setAim((a) => ({ to, how, n: (a?.n ?? 0) + 1 }));
  const [epoch, setEpoch] = useState(0);
  const [spotOn, setSpot] = useState(false);
  const [ask, setAsk] = useState<{ card: Card; goes: string; first: boolean; late: boolean } | null>(null);
  const [asking, setAsking] = useState(false);

  const spec = specOf(card) ?? specOf(cards.find((c) => c.state === 'ready')) ?? artifact?.spec ?? null;
  const examples = useMemo(() => examplesOf(spec), [spec]);
  const [tried, setTried] = useState('');
  const playing = usePlay(part ? spec : null);
  const example = part ? playing.play.example : examples.some((x) => x.id === tried) ? tried : (examples[0]?.id ?? '');

  const open = Boolean(run) && !run!.approved && !gone;
  const done = isDone(run);
  const checks = useAnswer<ItemChecks>(`checks?kind=${kind}&name=${encodeURIComponent(name)}`, 'checks', 'artifacts', 'tokens').data;
  const ruled = useAnswer<{ rules: RulesOn }>(`standards/on?kind=${kind}&name=${encodeURIComponent(name)}&run=${encodeURIComponent(run?.id ?? '')}`, 'checks', 'artifacts', 'tokens', 'standards', 'runs').data;
  const { on: rules, rest, all: found } = withRules(card, foundOn(card, checks), ruled?.rules ?? null);
  const changedSince = useAnswer<{ since: Record<string, StaleReason[]> }>(`runs/tokens-since?run=${encodeURIComponent(run?.id ?? '')}`, 'tokens', 'runs').data?.since;
  const failed = useFailure(card?.dir ?? '');
  const crashes = useCrashes(card?.dir ?? '');
  const crashed = crashes.has(example);
  const design = approvedDesign(run, artifact);
  const talk = useNotes({ round: run?.id ?? '', can: open || Boolean(design), design, follow: wants ? landing?.comment : undefined, begun });
  const drafting = Boolean(design && talk.notes.draft);
  useEffect(() => {
    writing(drafting);
    return () => writing(false);
  }, [drafting]);
  const commenting = run?.combine?.state !== 'working' && !combinedInto(runs, run?.id ?? '') && canComment({ card, open, board, design, failed: Boolean(failed) || crashed });
  const drawn = card?.state === 'ready' && !failed;
  const versions = story.versions?.versions;
  const current = versions?.find((v) => v.live);
  const earlierOne = run?.approved && at === run.approved && !isCurrent(card!, artifact, run.id) ? versions?.find((v) => !v.live && v.source.type === 'approved' && v.source.run === run.id && v.source.variant === at) : undefined;
  const trouble = versionTrouble(name, failed, crashes, examples);
  const [warning, setWarning] = useState(false);
  const { busy, doing, back, undoStep } = useDoing(story.again);
  const again = (v: Version) =>
    doing('again', async () => {
      const { step } = await api.post<{ step?: string }>('versions/restore', { kind, name, id: v.id, part: 'all' });
      await live.retry();
      await story.again();
      back(`Version ${v.n} is what you have now`, undoStep(step), undefined, true);
    });
  const labelOf = (cell: string) => (part ? playing.examples : examples).find((x) => x.id === cell)?.label ?? '';
  const tuning = (c: Card) => tuningOf(c, specOf(c), artifact, run?.id, done ? NO_TUNES : tuned);
  const combining = run?.combine?.state === 'working' ? run.combine : null;
  const source = run && combinedInto(runs, run.id);
  const since = open && !combining && !source && card?.state === 'ready' && at !== NOW && !card.away ? (changedSince?.[at] ?? []) : [];
  const awaited = useRef('');
  useEffect(() => {
    if (combining) {
      awaited.current = combining.into;
      return;
    }
    const made = runs.find((r) => r.id === awaited.current);
    awaited.current = '';
    if (made?.variants.some((v) => v.status === 'ready')) go(roundPlace(place, made));
  }, [runs]);
  const combine = () => {
    go(roundPlace(place, run!));
    void act.combine((into) => (awaited.current = into));
  };
  const why = run && talk.notes.known ? whyCopied(run, Boolean(talk.notes.agent)) : '';
  const ending = Boolean(question) && card?.state === 'ready' && act.picked(question.n) === at && !nextUnpicked(questions, act.picked);
  const combines = run && talk.notes.agent && canCombine(run);
  const strips = combining ? `${combining.agent} is putting your picks together in a new round. It opens here when it is ready.` : source ? 'Your picks are being put together here.' : run?.combine?.state === 'failed' ? `Your picks weren’t combined. ${run.combine.said}` : (why || combines) && !ending ? '\u00a0' : why === 'layout' ? 'One of your picks is a layout, so your agent designs it in full from its own chat.' : why === 'agent' ? <>Flipbook can combine these for you with Claude Code or Codex. <TextLink onClick={() => go(placeOf('settings', { tab: 'agent' }))}>Connect one</TextLink></> : combines ? `${talk.notes.agent!.name} makes one design of your picks, in a new round.` : '';
  const say = since.length && (!strips || strips === '\u00a0') ? `Your tokens changed after ${card!.tag} was drawn, so it may look different now.` : open ? strips : '';
  const chosen = (c: Card) => c.id !== NOW && (questions.length ? questions.some((q) => act.picked(q.n) === c.id) : run?.approved === c.id);
  const best = agentsPick(run, question);

  const turning = useRef<ReturnType<typeof setTimeout>>(undefined);
  const still = () => {
    clearTimeout(turning.current);
    turning.current = undefined;
  };
  useEffect(() => still, []);
  const choose = (id: string) => {
    still();
    if (!id) return;
    touched.current = true;
    if (id !== NOW) before.current = id;
    setWanted(id);
  };
  const flipTo = (id: string) => {
    choose(id);
    if (board) point(id, 'center');
  };
  const show = (id: string) => {
    const q = questions.find((x) => x.options.includes(id));
    if (q) setTopic(q.n);
    choose(id);
    if (board) point(id, 'center');
  };
  const coming = useComing(cards, show);
  const flip = useRef(flipTo);
  flip.current = flipTo;
  const openTopic = (q: number) => {
    const next = questions.find((x) => x.n === q);
    still();
    if (!next) return;
    setTopic(q);
    choose(act.picked(q) || firstCard(inQuestion(cards, next).filter((c) => c.id !== NOW), run));
    if (board) point(`q${q}`);
  };
  const pick = (id: string, e: MouseEvent) => {
    if (e.detail > 1 || turning.current) return;
    const had = act.picked(question!.n) === id;
    act.pick(question!.n, had ? '' : id);
    if (had || board) return;
    const next = nextUnpicked(questions, (q) => (q === question!.n ? id : act.picked(q)));
    if (next) turning.current = setTimeout(() => openTopic(next.n), PICK_REST);
  };
  const readSpec = (c: Card) =>
    api.get<{ spec: Spec | null }>(`files?runId=${run!.id}&variant=${c.id}`).then(({ spec }) => spec ?? { states: [] }, () => null);
  const approve = async (c: Card, late = false) => {
    const from = window.location.hash;
    const next = artifact?.hasCode ? (specOf(c) ?? (await readSpec(c))) : null;
    if (window.location.hash !== from) return;
    const goes = artifact?.hasCode ? goingSaid(artifact.spec, next) : '';
    const first = !late && !trusted();
    if (!goes && !first) return void act.approve(c, tuning(c).values, late);
    setAsk({ card: c, goes, first, late });
    setAsking(true);
  };
  const toRound = (r: Run | undefined) => (r ? () => go(roundPlace(place, r)) : undefined);
  const earlier = toRound(n > 0 ? rounds[n - 1] : undefined);
  const later = toRound(n >= 0 ? rounds[n + 1] : undefined);

  useEffect(() => {
    if (!wants) return;
    show(wants);
    landed();
  }, [wants]);
  useEffect(() => {
    if (touched.current || !card || card.state === 'ready') return;
    const ready = strip.find((c) => c.id !== NOW && !c.away && c.state === 'ready');
    if (ready) setWanted(ready.id);
  }, [strip]);
  useEffect(() => {
    if (wanted !== at) setWanted(at);
    showing(at);
    talk.clear();
  }, [at]);
  useEffect(() => {
    teller.holding(run && at !== NOW ? { round: run.id, variant: at } : null);
    return () => teller.holding(null);
  }, [teller, run?.id, at]);

  const press = useRef<(key: string) => void>(() => {});
  press.current = (key) => {
    if (key === 'ArrowRight') return flipTo(stepCard(strip, at, 1));
    if (key === 'ArrowLeft') return flipTo(stepCard(strip, at, -1));
    if (key === 'M') return commenting ? talk.notes.setOn(!talk.notes.on, true) : undefined;
    if (key === '[') return earlier?.();
    if (key === ']') return later?.();
    if (key === 'X') return strip.some((c) => c.id === NOW) && run ? flipTo(at === NOW ? before.current : NOW) : undefined;
    if (/^[A-F]$/.test(key)) {
      const to = strip.find((c) => c.id !== NOW && c.tag.endsWith(key));
      return to && flipTo(to.id);
    }
    if (questions.length) return openTopic(Number(key));
    if (board && part) return examples[Number(key) - 1] && point(`row${key}`);
    const x = (part ? playing.examples : examples)[Number(key) - 1];
    if (x) (part ? playing.tryWith : setTried)(x.id);
  };
  const [keys] = useState(() => ['ArrowRight', 'ArrowLeft', '[', ']', 'X', 'M', ...'ABCDEF', ...'123456789'].map((k) => ({ keys: k, label: '', stage: true, run: () => press.current(k) })));
  useShortcuts(keys);

  const newer = newerRound(runs, run);
  const next = waitingRounds(runs).find((r) => r.id !== run?.id && r.id !== newer?.run.id);
  const paper: Paper = board && look.paper === 'both' ? 'light' : look.paper;
  const width = part ? look.part : look.scene;
  const single = paper === 'dark' ? 'dark' : 'light';
  const href = card?.state === 'ready' ? viewPath({ kind, name, ...(at === NOW ? {} : { runId: run!.id, variant: at }), theme: single, state: example || undefined, width: part ? width || undefined : undefined, vars: tuning(card).vars }) : '';
  const now = at === NOW && Boolean(artifact);
  const parts = questions.some((q) => q.part);
  const shown = { kind, name, tokens };
  const note = gone || (open && card?.away) ? 'Bring it back to keep it like this.' : questions.length ? (open ? 'Your agent hears how you tuned it.' : '') : open ? 'Approving keeps it like this.' : '';
  const reload = () => {
    setAim(null);
    setEpoch(epoch + 1);
  };
  const menu = <RoundMenu title={spoken(name)} artifact={artifact} place={place} again={story.again} busy={Boolean(act.busy)} reload={reload} href={card ? href : undefined} dismiss={open ? act.dismissRound : undefined} remove={done || gone ? act.removeRound : undefined} />;
  const seen = gone ? 'Dismissed round' : run ? `Round ${n + 1}` : current ? `Version ${current.n}` : 'History';
  const see = part ? playing.tryWith : setTried;

  return (
    <>
      {details && createPortal(
        <About title={spoken(name)} card={card} run={run} question={question} best={best}>
          {since.length > 0 && (
            <section>
              <h3>Changed since this was drawn</h3>
              <ChangeLines changes={whatChanged(since)} />
            </section>
          )}
          {drawn && !part && <TryIt examples={examples} example={example} keys={!questions.length} tryWith={setTried} />}
          {drawn && !done && part && !board && <PlayPanel spec={specOf(card)} dir={card.dir} playing={playing} save={now && canSave(spec, playing.play) && <SaveExample artifact={artifact!} props={() => savedProps(spec, playing.play)} tryWith={playing.tryWith} again={story.again} />} />}
          {drawn && !done && <Tune tuning={tuning(card)} kind={kind} name={name} note={note} again={story.again} />}
          {now && drawn && !done && <ExampleTools artifact={artifact!} example={example} again={story.again} />}
          {open && !combining && card?.state === 'ready' && at !== NOW && !card.away && (!question || act.picked(question.n) === at) && <Change key={`${run!.id}/${at}`} tag={card.tag} note={act.noteOf(at)} unsaved={act.unsaved(at)} save={(note) => act.note(at, note)} send={questions.length ? undefined : (text) => act.copyNotes(at, text)} />}
          {open && <Coming coming={coming} quiet={quiet} run={run!} cards={cards} />}
          {card && !done && <ItemDetails artifact={artifact} spec={specOf(card)} now={isCurrent(card, artifact, run?.id)} round={open} design={story.versions?.design} again={story.again} />}
        </About>,
        details,
      )}
      <PageHead
        title={run ? roundName(run) : spoken(name)}
        stage={artifact && <StageChip artifact={artifact} />}
        past={history(seen)}
        found={card && (
          <FoundMenu count={found.length} rules={rules.length > 0} title={at === NOW || !run ? `The checks found ${problems(found.length)}` : `${problems(found.length)} with ${card.tag}`}>
            {(close) => (
              <FoundList found={rest} rules={rules} old={at === NOW ? oldLine(checks) : ''} ask={fixAsk(run, card, name, found, isCurrent(card, artifact, run?.id)) ?? rulesAsk(run, card, name, rules)} labelOf={labelOf} see={(cell) => {
                close();
                setWide(false);
                see(cell);
              }} />
            )}
          </FoundMenu>
        )}
        record={done && <Approved run={run!}>{recordActions()}</Approved>}
        notice={newer && <NewerNotice newer={newer} place={place} />}
        onList={onList}
        menu={menu}
        tools={card && (
          <>
            {parts && <IconButton label={spotOn ? 'Turn off Spotlight' : 'Spotlight the part in question'} icon={Focus} pressed={spotOn} onClick={() => setSpot(!spotOn)} />}
            <ViewMenu kind={kind} spec={artifact && (now ? artifact.spec : drawnSpec(artifact.spec, specOf(card)))} board={board} setBoard={several ? (on) => {
              setAim(null);
              setWide(on);
            } : undefined} />
            <i className="fb-tools-rule" aria-hidden="true" />
            {commenting && <IconButton label={talk.notes.on ? 'Stop commenting' : 'Comment on an element'} hint="M" icon={MessageSquarePlus} pressed={talk.notes.on} onClick={() => talk.notes.setOn(!talk.notes.on)} />}
            {!gone && <Share sharing={{ kind, name, title: spoken(name), runId: run?.id ?? '', cards, choices: strip, at, state: example, theme: single, width, varsOf: (c) => tuning(c).vars }} />}
          </>
        )}
      />
      {!card ? (
        <Trouble quiet art={<Sheets />} title={run ? 'Your agent is getting ready' : 'Nothing drawn yet'} line={run ? 'The first design shows up here by itself.' : 'Ask your agent for a design of it, and it lands here.'}>
          {!run && <ForAgent look="main" onClick={() => void toAgent(directionsAsk(kind, name, false))} />}
        </Trouble>
      ) : board ? (
        <Board key={epoch} {...shown} cards={cards} at={at} paper={single} example={example} examples={examples} questions={questions} question={question} spot={spotOn} chosen={chosen} best={(id) => isAgentsPick(run, id)} aim={aim} varsOf={(c) => tuning(c).vars}
          select={(id) => {
            const q = questions.find((x) => x.options.includes(id));
            if (q) setTopic(q.n);
            choose(id);
          }}
          open={(id) => point(id)}
          focus={(id) => {
            show(id);
            setWide(false);
            requestAnimationFrame(() => document.querySelector<HTMLElement>('.fb-cards [aria-pressed="true"]')?.focus());
          }}
          pick={open && !combining && questions.length ? (id) => {
            const q = questions.find((x) => x.options.includes(id));
            if (!q) return;
            setTopic(q.n);
            choose(id);
            act.pick(q.n, act.picked(q.n) === id ? '' : id);
          } : undefined}
        />
      ) : part && !run ? (
        <NotesOn notes={talk.notes}><PartPage artifact={artifact!} spec={artifact!.spec} card={card} name={name} tokens={tokens} vars={tuning(card).vars} example={example} tryWith={playing.tryWith} played={playing.drawn(artifact!.spec)} epoch={epoch} /></NotesOn>
      ) : (
        <div className="fb-solo">
          <NotesOn notes={talk.notes}><Pile {...shown} cards={strip} at={at} example={example} epoch={epoch} part={question?.part} spotOn={spotOn} others={(id) => othersReady(strip, id)} ask={(c) => askFor(run, c, name, quiet)} varsOf={(c) => tuning(c).vars} playedOf={part ? (c) => playing.drawn(specOf(c)) : undefined} /></NotesOn>
          {part && (
            <div className="fb-beside">
              <Situations card={card} name={name} tokens={tokens} vars={tuning(card).vars} examples={playing.examples} example={example} tryWith={playing.tryWith} />
              {open && at !== NOW && card.state === 'ready' && !card.away && <InScenes key={at} whole={!questions.length} tuned={tuning(card).changed} run={run!.id} card={card} name={name} tokens={tokens} paper={single} />}
            </div>
          )}
        </div>
      )}
      {run && card && (!done || cards.length > 1) && (
        <Strip {...shown} cards={strip} at={at} example={example} spot={spotOn ? question?.part : undefined} paper={single} questions={questions} question={question} picked={act.picked} chosen={chosen} best={(id) => isAgentsPick(run, id)} label="Designs in this round" title={recordTitle(run, cards)} ask={openTopic} choose={flipTo} comments={talk.count} say={say}>
          {gone ? goneActions() : open ? openActions() : doneActions()}
        </Strip>
      )}
      <Dialog open={asking} title={ask?.first ? 'Before you approve generated code' : ask?.late ? 'Use this instead?' : `Approve ${ask?.card.tag}?`} onClose={() => setAsking(false)} actions={
        <>
          <Button onClick={() => setAsking(false)}>Not now</Button>
          <Button look="approve" icon={Check} onClick={() => {
            const { card: c, first, late } = ask!;
            try {
              if (first) localStorage.setItem(TRUST, 'seen');
            } catch {
            }
            setAsking(false);
            void act.approve(c, tuning(c).values, late);
          }}>{ask?.late ? 'Use this instead' : 'Approve'}</Button>
        </>
      }>
        {ask?.goes && <p>{ask.goes} The design you have now stays as an earlier version, with its examples.</p>}
        {ask?.first && (
          <>
            <p>Flipbook runs the code your agent writes on this computer, kept apart from Flipbook and your files. It can still load pictures and fonts from the web. Use agents and workspaces you trust.</p>
            <p>It already ran here when the designs were drawn. Approving puts it into your design system. You’re told this once.</p>
          </>
        )}
      </Dialog>
    </>
  );

  function bin(c: Card) {
    return <IconButton label={`Delete ${c.tag}`} icon={Trash2} aria-disabled={Boolean(act.busy) || undefined} onClick={() => act.remove(c, stepCard(strip, at, 1), (id) => flip.current(id))} />;
  }
  function put(c: Card) {
    return <>{bin(c)}<Button icon={RotateCcw} busy={act.busy === 'restore'} onClick={() => act.restore(c)}>Bring back</Button></>;
  }
  function drop(c: Card) {
    return <Button look="danger" icon={X} busy={act.busy === 'dismiss'} onClick={() => act.dismiss(c, nextLeft(strip, at), (id) => flip.current(id))}>Dismiss {c.tag}</Button>;
  }
  function goneActions() {
    return (
      <>
        {card!.id !== NOW && bin(card!)}
        <Button look="main" icon={RotateCcw} busy={act.busy === 'restore'} onClick={() => act.restoreRound()}>Bring the round back</Button>
      </>
    );
  }
  function openActions() {
    const from = combining ? run : source;
    if (from) return <><Button icon={X} busy={act.busy === 'stop'} onClick={() => act.stopCombine(from.id)}>Stop</Button><Button look="main" busy>Combining</Button></>;
    if (question) {
      const picked = act.picked(question.n);
      const all = !nextUnpicked(questions, act.picked);
      if (at === NOW) return <Button onClick={() => flipTo(before.current)}>Back to {cards.some((c) => c.id === before.current) ? before.current.toUpperCase() : 'the options'}</Button>;
      if (card!.state === 'drawing') return <Button disabled>Not ready yet</Button>;
      if (card!.state !== 'ready') return card!.away ? put(card!) : drop(card!);
      if (picked !== at) return <Button look="approve" icon={Check} onClick={(e) => pick(at, e)}>Pick {card!.tag}</Button>;
      return (
        <>
          <Button onClick={(e) => pick(at, e)}>Clear pick</Button>
          {all && (combines ? <Button look="main" icon={Blend} busy={act.busy === 'combine'} onClick={combine}>Combine my picks</Button> : <ForAgent look="main" onClick={act.copyPicks} />)}
        </>
      );
    }
    if (at === NOW) return <Button busy={act.busy === 'round'} onClick={() => act.dismissRound()}>Keep this one</Button>;
    if (card!.away) return put(card!);
    if (card!.state === 'drawing') return <Button disabled>Not ready yet</Button>;
    return (
      <>
        {drop(card!)}
        {card!.state === 'ready' && talk.busy && <Button disabled>Finishing your change</Button>}
        {card!.state === 'ready' && !talk.busy && <Button look="approve" icon={Check} busy={act.busy === 'approve'} onClick={() => void approve(card!)}>Approve {card!.tag}</Button>}
      </>
    );
  }
  function doneActions() {
    return card!.away && <>{bin(card!)}{card!.state === 'ready' && <Button icon={RotateCcw} busy={act.busy === 'approve'} onClick={() => void approve(card!, true)}>Use this instead</Button>}</>;
  }
  function recordActions() {
    const use = earlierOne && <Button icon={RotateCcw} busy={busy === 'again'} onClick={() => (trouble.broken ? setWarning(true) : void again(earlierOne))}>{trouble.broken ? 'Use it anyway' : 'Use this again'}</Button>;
    return (
      <>
        {use}
        {earlierOne && <UseAnyway version={earlierOne} kind={kind} name={name} trouble={trouble} asking={warning ? 'all' : ''} close={() => setWarning(false)} use={() => void again(earlierOne)} />}
        {artifact && <Button icon={ArrowRight} onClick={() => go({ ...placeOfRound(run!), round: '' })}>Open {spoken(name)}</Button>}
        {next && <Button look="main" onClick={() => go(placeOf('activity', { round: next.id }))}>Next: {roundName(next)}</Button>}
      </>
    );
  }
}
