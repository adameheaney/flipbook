import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { shareStructure } from '../../shareStructure';
import { itemDrawKey } from '../../tokenShowcase';
import { shellPreviewKey } from '../../shells';
import type { Artifact, Run } from '../../types';
import { examplesOf, nowCard } from '../flip/cards';
import { Thumb } from '../flip/Design';
import { Check } from '../icons';
import { useDoing } from '../item/useDoing';
import { useBegin } from '../setup/useSetup';
import { addressOf, itemPlace, placeOf } from '../shell/address';
import { lookAgainAsk } from '../shell/asks';
import { useTools } from '../shell/context';
import { Group, Head, None } from '../shell/ListParts';
import { drawingRounds, roundLine, roundName, settledRounds, spoken, waitingRounds, type Data, type Shown } from '../shell/places';
import { Button, IconButton, Row, TextLink } from '../ui';
import { ASKED, stillAsked, type Asked } from './asked';
import { FirstSteps } from './FirstSteps';
import { HardToRead } from './HardToRead';
import { NextSteps } from './NextSteps.tsx';
import { drawingLine, earlierPlace, secondLooks, topCards } from './rounds';
import { sharedChanges, whyLook } from '../whatChanged';
import { ChangeLines } from '../shell/PlainLines';
import { RoundThumb, type Paper } from './RoundThumb';
import { firstStep, inSetup, stepRows } from './steps';
import { ForAgent, useToAgent } from '../shell/ForAgent';

const FEW = 5;
const none = async () => {};
const hrefOf = (run: Run) => addressOf(placeOf('activity', { round: run.id }));

export function Activity({ shown, data }: { shown: Shown; data: Data }) {
  const { look: looks, quiet: silence, drafts } = useTools();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const quiet = useSyncExternalStore(silence.subscribe, silence.get);
  const paper: Paper = look.paper === 'dark' ? 'dark' : 'light';
  const { runs, project } = data;
  const kept = useSyncExternalStore(drafts.subscribe, () => drafts.get<Asked>(ASKED));
  const asked = stillAsked(kept, runs);
  const waiting = waitingRounds(runs);
  const drawing = drawingRounds(runs);
  const settled = settledRounds(runs);
  const looked = useRef<Artifact[]>([]);
  const again = (looked.current = shareStructure(looked.current, secondLooks(project.artifacts, runs)));
  const itemOf = (r: Run) => project.artifacts.find((a) => a.kind === r.kind && a.name === r.name);
  const current = (r: Run) => (shown.run === r ? 'page' : undefined);
  const landed = Boolean(kept && !asked);
  const setupShown = inSetup(useBegin(), project, runs) && shown.empty;
  const step = setupShown ? null : firstStep(project, runs);
  const steps = step && <FirstSteps rows={stepRows(step, project.artifacts, runs, Boolean(asked))} />;
  const hard = !setupShown && <HardToRead />;
  const next = !setupShown && !steps && <NextSteps project={project} folded={Boolean(shown.run)} />;
  const first = !steps && asked && shown.empty && !(project.artifacts.length && settled.length) && <FirstRound />;
  useEffect(() => {
    if (landed) drafts.set(ASKED, null);
  }, [drafts, landed]);
  if (!waiting.length && !drawing.length && !settled.length && !again.length) {
    return (
      <>
        <Head title="Activity" />
        {steps || (first ? (
          <Group title="Waiting for you">{first}</Group>
        ) : (
          <None>Rounds from your agent land here, newest first.</None>
        ))}
        {hard}
        {next}
      </>
    );
  }
  return (
    <>
      <Head title="Activity" />
      {steps}
      {(waiting.length > 0 || drawing.length > 0 || (!again.length && !steps)) && (
        <Group title="Waiting for you" count={waiting.length || !drawing.length ? waiting.length : undefined}>
          {drawing.map((r) => (
            <a key={r.id} className="fb-busy" href={hrefOf(r)} aria-current={current(r)} data-quiet={quiet.includes(r.id) || undefined}>
              <i aria-hidden="true" />
              <span>
                <b>{roundName(r)}</b>
                <small>{drawingLine(r, runs, quiet.includes(r.id))}</small>
              </span>
            </a>
          ))}
          {waiting.map((r) => {
            const cards = topCards(r, itemOf(r));
            return (
              <a key={r.id} className="fb-job" href={hrefOf(r)} aria-current={current(r)}>
                <span className="fb-fan" aria-hidden="true">
                  {cards.toReversed().map((c) => <RoundThumb key={c.id} run={r} card={c} artifact={itemOf(r)} data={data} paper={paper} />)}
                </span>
                <b>{roundName(r)}</b>
                <small>{roundLine(r, quiet.includes(r.id))}</small>
              </a>
            );
          })}
          {first}
          {!first && !waiting.length && !drawing.length && <None>Nothing right now.</None>}
        </Group>
      )}
      {again.length > 0 && <SecondLooks items={again} data={data} paper={paper} />}
      {hard}
      {next}
      {settled.length > 0 && (
        <Group title="Earlier">
          {settled.map((r) => {
            const card = topCards(r, itemOf(r), 1)[0];
            return <Row key={r.id} title={roundName(r)} note={roundLine(r)} face={card && <RoundThumb run={r} card={card} artifact={itemOf(r)} data={data} paper={paper} />} href={addressOf(earlierPlace(r, itemOf(r), runs))} current={shown.run === r} />;
          })}
        </Group>
      )}
    </>
  );
}

const FirstRound = () => (
  <a className="fb-busy" href={addressOf(placeOf('activity'))} aria-current="page">
    <i aria-hidden="true" />
    <span>
      <b>Your first round</b>
      <small>Waiting for your agent</small>
    </span>
  </a>
);

function SecondLooks({ items, data, paper }: { items: Artifact[]; data: Data; paper: Paper }) {
  const { api, live } = useTools();
  const { busy, doing, back, undoStep } = useDoing(none);
  const toAgent = useToAgent();
  const [all, setAll] = useState(false);
  const { artifacts, tokens } = data.project;
  const pressed = useRef(-1);
  const box = useRef<HTMLElement | null>(null);
  const keepFocus = () => {
    const list = box.current;
    if (!list || document.activeElement !== document.body) return;
    const ticks = [...list.querySelectorAll<HTMLElement>('.fb-row-action button')];
    (ticks[Math.min(pressed.current, ticks.length - 1)] ?? list.querySelector<HTMLElement>('a'))?.focus();
  };
  const fine = (which: Artifact[], from: HTMLElement, at = 0) => {
    box.current = from.closest<HTMLElement>('.fb-list');
    pressed.current = at;
    return doing('fine', async () => {
      const named = which.map(({ kind, name }) => ({ kind, name }));
      const { step } = await (which.length === 1 ? api.post<{ step?: string }>('review', named[0]) : api.post<{ step?: string }>('review/all', { items: named }));
      await live.retry();
      back(which.length === 1 ? `${spoken(which[0].name)} marked as fine` : `${which.length} designs marked as fine`, undoStep(step), undefined, true);
      requestAnimationFrame(keepFocus);
    });
  };
  const shared = useMemo(() => sharedChanges(items), [items]);
  return (
    <Group title="Worth another look" count={items.length}>
      {shared.length > 0 && <ChangeLines changes={shared} />}
      {(all ? items : items.slice(0, FEW)).map((a, i) => {
        const card = nowCard(a)!;
        return (
          <Row
            key={`${a.kind}/${a.name}`}
            title={spoken(a.name)}
            note={whyLook(a.stale, shared)}
            face={<Thumb card={{ ...card, mark: itemDrawKey(a.spec, shellPreviewKey(a.spec, artifacts, a.kind)) }} kind={a.kind} name={a.name} tokens={tokens.hash} example={examplesOf(a.spec)[0]?.id ?? ''} paper={paper} />}
            href={addressOf(itemPlace(a.kind, a.name)!)}
            action={<IconButton label={`${spoken(a.name)} looks fine`} icon={Check} aria-disabled={busy === 'fine' || undefined} onClick={(e) => void fine([a], e.currentTarget, i)} />}
          />
        );
      })}
      <div className="fb-list-end">
        {items.length > 1 && <Button icon={Check} busy={busy === 'fine'} onClick={(e) => void fine(items, e.currentTarget)}>All {items.length} look fine</Button>}
        <ForAgent onClick={() => void toAgent(lookAgainAsk(items))} />
        {items.length > FEW && <TextLink onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show them all'}</TextLink>}
      </div>
    </Group>
  );
}
