import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { shellPreviewKey } from '../../shells';
import { findingsByEntry, isDecided, viewLabel } from '../../tokenRound';
import { itemDrawKey } from '../../tokenShowcase';
import type { Artifact, Kind, Run, Theme, Variant } from '../../types';
import { AgentsPick } from '../flip/AgentsPick';
import { NOW, agentsPick, askFor, firstCard, isDone, leftBehind, nextLeft, nowCard, othersReady, recordTitle, roundsOfItem, spokenCard, stepCard, tagOf, type Card } from '../flip/cards';
import { Approved } from '../flip/Approved';
import { Coming, useComing } from '../flip/Coming';
import { problems } from '../flip/found';
import { FoundMenu } from '../flip/FoundList';
import { plainProblem } from '../../plainWords';
import { Exact } from '../shell/PlainLines';
import { Change } from '../flip/Change';
import { Blank, Held, Sheet, Thumb } from '../flip/Design';
import { Deck } from '../flip/Deck';
import { viewSays, widthIn } from '../flip/look';
import { NewerNotice } from '../flip/NewerNotice';
import { newerRound } from '../flip/newer';
import { Side } from '../flip/Side';
import { Room, ThemeRow } from '../flip/Stage';
import { RoundMenu } from '../flip/RoundMenu';
import { useAside, useRoundActions } from '../flip/useRound';
import { ArrowRight, Check, Moon, RotateCcw, Sun, Trash2, X } from '../icons';
import { putAwayRounds, roundPlace, standIn } from '../item/history';
import { useDoing } from '../item/useDoing';
import { useStory, type Story } from '../item/useStory';
import { placeOf, type Place } from '../shell/address';
import { tokensFixAsk } from '../shell/asks';
import { useLive, useReloadKey, useShortcuts, useTools } from '../shell/context';
import { PageHead } from '../shell/Page';
import { roundName, spoken, waitingRounds } from '../shell/places';
import { MainWait, Sheets, Trouble } from '../shell/States';
import { go } from '../shell/useAddress';
import { Button, IconButton, More, Popover, Segments, TextLink } from '../ui';
import { nameOf, niceName } from './sheets';
import { goToTokens } from './landing';
import { tooFaint, worseThan } from './contrast';
import { Face, TokenFonts } from './Face';
import { changesIn, drawVars, tokenCards, valuesOf, variantIn } from './options';
import { painted, sayValue } from './paint';
import { TokenHistory } from './Past';
import { SampleSheet } from './SampleSheet';
import { Swatches } from './Swatches';
import { TokensLost } from './TokensLost';
import { ForAgent, useToAgent } from '../shell/ForAgent';

type PageProps = { place: Place; run?: Run; onList?: () => void };
type Landing = { run: string; variant: string } | null;
let carried: Landing = null;
const TOKENS = { kind: 'tokens' as Kind, name: 'Tokens' };
const MOST = 12;

export function TokenRoundPage({ place, run, onList }: PageProps) {
  const { project, runs } = useLive();
  const { hash, broken } = project!.tokens;
  const story = useStory(TOKENS.kind, TOKENS.name, hash);
  const { again } = story;
  const [details, setDetails] = useState<HTMLElement | null>(null);
  const [landing, setLanding] = useState<Landing>(() => carried);
  const gone = place.round && !run ? putAwayRounds(story.past?.rounds ?? [], TOKENS, runs).find((r) => r.id === place.round) : undefined;
  const shown = run ?? gone;
  if (broken) return <TokensLost story={story} />;
  if (!shown && story.past?.of !== runs) return story.failed ? <Trouble title="Its history didn’t load" line="Your files are fine. Reading them back went wrong." said={story.failed}><Button onClick={() => void again()}>Try again</Button></Trouble> : <MainWait text="Opening its history" />;
  const land = (r: Run, variant: string) => {
    carried = { run: r.id, variant };
    setLanding(carried);
    go(roundPlace(place, r));
  };
  const past = (text: string) => <TokenHistory story={story} place={place} text={text} run={shown?.id} land={land} see={(v) => goToTokens(v.live ? '' : v.id)} />;
  return (
    <Room side={(hide) => <Side label="About your tokens" hide={hide} details={setDetails} />}>
      {shown ? (
        <Round key={shown.id} place={place} stored={shown} story={story} onList={onList} details={details} history={past} wants={landing?.run === shown.id ? landing.variant : ''} landed={() => {
          carried = null;
          setLanding(null);
        }} />
      ) : (
        <Trouble quiet title="That round isn’t here" line="It may have been deleted. The rounds that are left are in its history.">
          {past('History')}
          <Button onClick={() => goToTokens()}>Open your tokens</Button>
        </Trouble>
      )}
    </Room>
  );
}

type Shown = { artifact: Artifact; view: string; why: string; entry: number; card: Card };
type RoundProps = { place: Place; stored: Run; story: Story; onList?: () => void; details: HTMLElement | null; history: (text: string) => ReactNode; wants: string; landed: () => void };

function Round({ place, stored, story, onList, details, history, wants, landed }: RoundProps) {
  const { api, live, look: looks, teller, cheer, quiet: silence } = useTools();
  const quiet = useSyncExternalStore(silence.subscribe, silence.get).includes(stored.id);
  const { runs, project } = useLive();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const { artifacts, tokens } = project!;
  const { flat } = tokens;
  const gone = Boolean(stored.dismissed);
  const run = useMemo(() => (stored.dismissed ? standIn(stored) : stored), [stored]);
  const past = useAside(run, story.past);
  const cards = useMemo(() => tokenCards(run, past, flat), [run, past, flat]);
  const rounds = roundsOfItem(runs, run);
  const n = rounds.findIndex((r) => r.id === run.id);
  const act = useRoundActions(run, n + 1, story.again);
  const { busy, doing, back, undoStep } = useDoing(story.again);
  const paper: Theme = look.paper === 'dark' ? 'dark' : 'light';
  const [wanted, setWanted] = useState(() => wants || firstCard(cards, run));
  const before = useRef(wanted);
  const touched = useRef(Boolean(wants));
  const card = cards.find((c) => c.id === wanted) ?? cards.find((c) => c.id === firstCard(cards, run));
  const at = card?.id ?? '';
  const variant = at && at !== NOW ? variantIn(run, past, at) : null;
  const [wide, setWide] = useState(false);
  const [solo, setSolo] = useState(-1);
  const [epoch, setEpoch] = useState(0);

  const designs = useMemo(() => {
    const drawn = artifacts.filter((a) => a.hasCode);
    const wantedOnes = run.showcase?.length ? run.showcase : drawn.slice(0, 6).map((a) => ({ kind: a.kind, name: a.name, view: '', why: '' }));
    return wantedOnes.flatMap((e, entry): Shown[] => {
      const artifact = drawn.find((a) => a.kind === e.kind && a.name === e.name);
      return artifact ? [{ artifact, view: e.view, why: e.why ?? '', entry, card: { ...nowCard(artifact)!, mark: itemDrawKey(artifact.spec, shellPreviewKey(artifact.spec, artifacts, artifact.kind)) } }] : [];
    });
  }, [artifacts, run.showcase]);
  const missing = (run.showcase?.length ?? 0) - (run.showcase?.length ? designs.length : 0);
  const varsOf = (c: Card) => drawVars(run, c.id === NOW ? null : variantIn(run, past, c.id), paper);
  const sheetOf = (c: Card) => valuesOf(run, c.id === NOW ? null : variantIn(run, past, c.id), flat, paper);
  const ready = cards.filter((c) => c.state === 'ready');
  const board = wide && ready.length > 1;
  const alone = !board ? designs[solo] : undefined;

  const flipTo = (id: string) => {
    if (!id) return;
    touched.current = true;
    if (id !== NOW) before.current = id;
    setWanted(id);
  };
  const flip = useRef(flipTo);
  flip.current = flipTo;
  useEffect(() => {
    if (!wants) return;
    flip.current(wants);
    landed();
  }, [wants]);
  useEffect(() => {
    if (touched.current || !card || card.state === 'ready') return;
    const first = cards.find((c) => c.id !== NOW && !c.away && c.state === 'ready');
    if (first) setWanted(first.id);
  }, [cards]);
  useEffect(() => {
    if (wanted !== at) setWanted(at);
  }, [at]);
  useEffect(() => {
    teller.holding(at && at !== NOW ? { round: run.id, variant: at } : null);
    return () => teller.holding(null);
  }, [teller, run.id, at]);

  const toRound = (r: Run | undefined) => (r ? () => go(roundPlace(place, r)) : undefined);
  const earlier = toRound(n > 0 ? rounds[n - 1] : undefined);
  const later = toRound(n >= 0 ? rounds[n + 1] : undefined);
  const press = useRef<(key: string) => void>(() => {});
  press.current = (key) => {
    if (key === 'ArrowRight') return flipTo(stepCard(cards, at, 1));
    if (key === 'ArrowLeft') return flipTo(stepCard(cards, at, -1));
    if (key === '[') return earlier?.();
    if (key === ']') return later?.();
    if (key === 'X') return cards.some((c) => c.id === NOW) ? flipTo(at === NOW ? before.current : NOW) : undefined;
    if (/^[A-F]$/.test(key)) {
      const to = cards.find((c) => c.id !== NOW && c.tag === key);
      return to && flipTo(to.id);
    }
    const i = Number(key) - 1;
    if (designs[i] && !board) setSolo(i === solo ? -1 : i);
  };
  const [keys] = useState(() => ['ArrowRight', 'ArrowLeft', '[', ']', 'X', ...'ABCDEF', ...'123456789'].map((k) => ({ keys: k, label: '', stage: true, run: () => press.current(k) })));
  useShortcuts(keys);

  const coming = useComing(cards, (id) => flip.current(id));
  const open = !run.approved && !gone;
  const done = isDone(run);
  const working = Boolean(act.busy || busy);
  const approve = (c: Card) =>
    doing('approve', async () => {
      const { step } = await api.post<{ step?: string }>(`token-rounds/${run.id}/approve`, { variant: c.id });
      cheer.now();
      await live.retry();
      await story.again();
      back(`Approved ${c.tag}, ${c.name}. Your designs use it now`, undoStep(step), undefined, true);
    });
  const newer = newerRound(runs, run);
  const next = waitingRounds(runs).find((r) => r.id !== run.id && r.id !== newer?.run.id);
  const best = agentsPick(run, undefined);
  const labelOf = (d: Shown) => `${spoken(d.artifact.name)}${d.view && d.view !== 'default' ? `, ${viewLabel(d.artifact, d.view)}` : ''}`;
  const thumb = (d: Shown, c: Card) => <Thumb card={d.card} kind={d.artifact.kind} name={d.artifact.name} tokens={tokens.hash} example={d.view} paper={paper} vars={varsOf(c)} />;

  const hard = useMemo(() => {
    if (!variant?.vars) return [];
    return (['light', 'dark'] as const).flatMap((theme) => {
      const read = (v: Variant | null) => {
        const values = valuesOf(run, v, flat, theme);
        return tooFaint((p) => painted(values[nameOf(p)] ?? ''), theme === 'dark');
      };
      return worseThan(read(null), read(variant)).map((p) => ({ ...p, theme }));
    });
  }, [run, variant, flat]);
  const found = findingsByEntry(variant?.tokenChecks, run.showcase?.length ?? 0).filter((f) => f.findings.length);
  const hardSays = (p: (typeof hard)[number]) => `${niceName(p.fg)} is hard to read on ${niceName(p.bg)}${p.theme === 'dark' ? ' in dark mode' : ''}.`;
  const hardLine = (p: (typeof hard)[number]) => `${niceName(p.fg)} on ${niceName(p.bg)} in ${p.theme} is ${p.ratio} to 1. Text needs 4.5.`;
  const foundLines = found.flatMap((f) => f.findings.map((x) => {
    const d = designs.find((y) => y.entry === f.entry);
    return { say: `${d ? `${labelOf(d)}${x.theme === 'dark' ? ', in dark mode' : ''}: ` : ''}${plainProblem(x)}`, exact: `${d ? `${labelOf(d)} in ${x.theme}: ` : ''}${x.text}` };
  }));

  return (
    <>
      <TokenFonts href={`/api/tokens.css?v=${encodeURIComponent(tokens.hash)}`} />
      {details && createPortal(
        <About run={run} card={card} variant={variant} best={best}>
          {open && card?.state === 'ready' && at !== NOW && !card.away && <Change key={at} tag={card.tag} note={act.noteOf(at)} unsaved={act.unsaved(at)} save={(note) => act.note(at, note)} send={(text) => act.copyNotes(at, text)} />}
          {open && <Coming coming={coming} quiet={quiet} run={run} cards={cards} />}
        </About>,
        details,
      )}
      <PageHead
        title="Tokens"
        past={history(gone ? 'Dismissed round' : `Round ${n + 1}`)}
        found={card && (
          <FoundMenu count={hard.length + foundLines.length} title={`${problems(hard.length + foundLines.length)} with ${card.tag}`}>
            {() => <TokenProblems hard={hard.map(hardSays)} found={foundLines.map((f) => f.say)} exact={[...hard.map(hardLine), ...foundLines.map((f) => f.exact)]} tag={card.tag} fix={tokensFixAsk(run, card, [...hard.map(hardLine), ...foundLines.map((f) => f.exact)])} />}
          </FoundMenu>
        )}
        record={done && <Approved run={run}>{recordActions()}</Approved>}
        notice={newer && <NewerNotice newer={newer} place={place} />}
        onList={onList}
        menu={<RoundMenu title="Tokens" busy={working} reload={() => setEpoch(epoch + 1)} dismiss={open ? act.dismissRound : undefined} remove={done || gone ? act.removeRound : undefined} />}
        tools={card && (
          <Popover label="View" {...viewSays({ paper, board })} icon={paper === 'dark' ? Moon : Sun} end>
            {(close) => (
              <>
                {ready.length > 1 && (
                  <div className="fb-view-row">
                    <span>Show</span>
                    <Segments label="Show" value={board ? 'board' : 'one'} onChange={(v) => {
                      close();
                      setSolo(-1);
                      setWide(v === 'board');
                    }} options={[{ id: 'one', label: 'One at a time' }, { id: 'board', label: 'All' }]} />
                  </div>
                )}
                <ThemeRow value={paper} set={(to) => looks.set({ paper: to })} ownDark={run.variants.some((v) => Object.keys(v.tokens?.dark ?? {}).length > 0)} />
              </>
            )}
          </Popover>
        )}
      />
      {!card ? (
        <Trouble quiet art={<Sheets />} title="Your agent is getting ready" line="The first option shows up here by itself." />
      ) : board ? (
        <div className="fb-token-shows" key={epoch} data-board style={{ '--fb-cols': ready.length } as CSSProperties}>
          <div className="fb-token-row">
            <span />
            {ready.map((c) => (
              <button key={c.id} type="button" className="fb-token-option" aria-pressed={c.id === at} data-away={c.away || undefined} onClick={() => flipTo(c.id)}>
                <b>{c.tag}</b> {c.id === NOW ? '' : c.name}
              </button>
            ))}
          </div>
          {designs.map((d) => (
            <div key={d.entry} className="fb-token-row">
              <h2>{labelOf(d)}</h2>
              {ready.map((c) => (
                <button key={c.id} type="button" className="fb-tile" aria-label={`${labelOf(d)} with ${c.tag}`} aria-pressed={c.id === at} onClick={() => flipTo(c.id)}>
                  {thumb(d, c)}
                </button>
              ))}
            </div>
          ))}
          <div className="fb-token-row">
            <h2>Sample</h2>
            {ready.map((c) => <SampleSheet key={c.id} values={sheetOf(c)} />)}
          </div>
        </div>
      ) : alone && card.state === 'ready' ? (
        <div className="fb-token-alone">
          <div>
            <TextLink onClick={() => setSolo(-1)}>Show all of them</TextLink>
            <b>{labelOf(alone)}</b>
          </div>
          <Sheet key={`${solo}`} card={alone.card} kind={alone.artifact.kind} name={alone.artifact.name} tokens={tokens.hash} example={alone.view} paper={paper} width={alone.artifact.kind === 'component' ? 0 : widthIn(look, alone.artifact.kind, alone.artifact.spec.size)} epoch={epoch} grow={1} onGrow={() => {}} vars={varsOf(card)} />
        </div>
      ) : (
        <Deck cards={cards} at={at} width={0} both={false} draw={(card) => card.state !== 'ready' ? <Held card={card} others={othersReady(cards, card.id)} ask={askFor(run, card, 'the tokens', quiet)} /> : (
        <div className="fb-token-shows" data-page key={epoch}>
          {designs.map((d, i) => (
            <button key={d.entry} type="button" className="fb-tile" data-wide={d.artifact.kind !== 'component' || undefined} title={d.why || undefined} onClick={() => setSolo(i)}>
              {thumb(d, card)}
              <span>
                <b>{labelOf(d)}</b>
              </span>
            </button>
          ))}
          <figure>
            <SampleSheet values={sheetOf(card)} />
            <figcaption>A sample of everything</figcaption>
          </figure>
          {missing > 0 && <p>{missing === 1 ? 'One design your agent chose isn’t here any more.' : `${missing} designs your agent chose aren’t here any more.`}</p>}
        </div>
        )} />
      )}
      {card && (!done || cards.length > 1) && (
        <footer className="fb-strip">
          {done && <h3>{recordTitle(run, cards)}</h3>}
          <div className="fb-strip-row">
            <div className="fb-where" />
            <div className="fb-cards" role="group" aria-label="Options in this round">
              {cards.map((c) => {
                const won = run.approved === c.id;
                return (
                  <button key={c.id} type="button" className="fb-card" aria-pressed={c.id === at} aria-label={spokenCard(leftBehind(run, c))} data-now={c.id === NOW || undefined} data-away={c.away || undefined} onClick={() => flipTo(c.id)}>
                    {c.state !== 'ready' ? <div className="fb-thumb"><Blank card={c} /></div> : designs[0] ? thumb(designs[0], c) : <Swatches values={sheetOf(c)} />}
                    <span data-ok={won || undefined}>
                      {won && <Check aria-hidden />}
                      {tagOf(leftBehind(run, c))}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="fb-act">{gone ? goneActions(card) : open ? openActions(card) : card.away && bin(card)}</div>
          </div>
        </footer>
      )}
    </>
  );

  function bin(c: Card) {
    return <IconButton label={`Delete ${c.tag}`} icon={Trash2} aria-disabled={working || undefined} onClick={() => act.remove(c, stepCard(cards, at, 1), (id) => flip.current(id))} />;
  }
  function goneActions(c: Card) {
    return (
      <>
        {c.id !== NOW && bin(c)}
        <Button look="main" icon={RotateCcw} busy={act.busy === 'restore'} onClick={() => act.restoreRound()}>Bring the round back</Button>
      </>
    );
  }
  function openActions(c: Card) {
    if (c.id === NOW) return <Button busy={act.busy === 'round'} onClick={() => act.dismissRound()}>Keep these</Button>;
    if (c.away) return <>{bin(c)}<Button icon={RotateCcw} busy={act.busy === 'restore'} onClick={() => act.restore(c)}>Bring back</Button></>;
    if (c.state === 'drawing') return <Button disabled>Not ready yet</Button>;
    return (
      <>
        <Button look="danger" icon={X} aria-disabled={working || undefined} busy={act.busy === 'dismiss'} onClick={() => act.dismiss(c, nextLeft(cards, at), (id) => flip.current(id))}>Dismiss {c.tag}</Button>
        {c.state === 'ready' && <Button look="approve" icon={Check} aria-disabled={working || undefined} busy={busy === 'approve'} onClick={() => approve(c)}>Approve {c.tag}</Button>}
      </>
    );
  }
  function recordActions() {
    return (
      <>
        <Button icon={ArrowRight} onClick={() => goToTokens()}>Open your tokens</Button>
        {next && <Button look="main" onClick={() => go(placeOf('activity', { round: next.id }))}>Next: {roundName(next)}</Button>}
      </>
    );
  }
}

function TokenProblems({ hard, found, exact, tag, fix }: { hard: string[]; found: string[]; exact: string[]; tag: string; fix: string | null }) {
  const toAgent = useToAgent();
  return (
    <>
      {([['Harder to read than now', hard], ['Found in your designs', found]] as const).map(([title, lines]) => lines.length > 0 && (
        <section key={title}>
          <h3>{title}</h3>
          <ul className="fb-token-hard">
            {lines.map((line, i) => (
              <li key={`${i}|${line}`}>
                <p>{line}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {fix && <ForAgent onClick={() => void toAgent(fix)}>{`Ask it to fix ${tag}`}</ForAgent>}
      <Exact lines={exact} />
    </>
  );
}

type AboutProps = { run: Run; card?: Card; variant: Variant | null; best: { variant: string; why: string } | null; children: ReactNode };

function About({ run, card, variant, best, children }: AboutProps) {
  const { project } = useLive();
  const { flat } = project!.tokens;
  const [all, setAll] = useState(false);
  const now = card?.id === NOW;
  const changes = useMemo(() => (variant?.vars ? changesIn(run, variant, flat) : []), [run, variant, flat]);
  return (
    <>
      <h2>{!card ? 'Tokens' : card.name}</h2>
      {now ? <p>{isDecided(run) ? 'Your tokens before this round was approved.' : 'Your tokens as they are, to compare against.'}</p> : card?.idea && <More key={card.id} lines={3}>{card.idea}</More>}
      {best && card?.id === best.variant && (
        <AgentsPick why={best.why} />
      )}
      {variant?.vars && (
        <section>
          <h3>{changes.length === 1 ? 'It changes 1 token' : changes.length ? `It changes ${changes.length} tokens` : 'It changes nothing you have now'}</h3>
          <ul className="fb-token-changes">
            {(all ? changes : changes.slice(0, MOST)).map((c) => {
              const says = (v: Record<string, string>) => sayValue(c.type, v.light) || 'Not set';
              return (
                <li key={c.name} title={`${niceName(c.name)}: ${says(c.before)} to ${says(c.after)}`}>
                  <b>{niceName(c.name)}</b>
                  {c.before.light ? <Face path={c.name} type={c.type} light={c.before.light} dark={c.before.dark} /> : <small>New</small>}
                  <ArrowRight aria-hidden />
                  <Face path={c.name} type={c.type} light={c.after.light} dark={c.after.dark} />
                  <span className="fb-sr">
                    {says(c.before)} to {says(c.after)}
                  </span>
                </li>
              );
            })}
          </ul>
          {changes.length > MOST && <TextLink onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${changes.length}`}</TextLink>}
        </section>
      )}
      {children}
    </>
  );
}
