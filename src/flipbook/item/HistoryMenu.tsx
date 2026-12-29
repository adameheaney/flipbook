import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { scrollRootOf, watchView } from '../../nearView';
import { Check, History } from '../icons';
import { addressOf, type Place } from '../shell/address';
import { openPopover, useDoor, useLive } from '../shell/context';
import { SideWait } from '../shell/States';
import { More, Popover, TextLink } from '../ui';
import { AskRound } from './AskRound';
import type { Version } from '../../versions';
import { becameLine, dayOf, roundPlace, roundSays, timelineOf, unsettledIn, versionTitle, type HistoryRound } from './history';
import type { Story } from './useStory';

export type HistoryProps = {
  story: Story;
  place: Place;
  text: string;
  run?: string;
  version?: string;
  none: { line: string; ask: string };
  picks: (row: HistoryRound, close: () => void) => ReactNode;
  face?: (version: Version) => ReactNode;
  see: (version: Version) => void;
};

export function HistoryMenu(props: HistoryProps) {
  useDoor('history', () => openPopover('History'));
  return (
    <Popover label="History" text={props.text} icon={History} wide>
      {(close) => <Timeline {...props} close={close} />}
    </Popover>
  );
}

const READY_AT_ONCE = 8;
const NEAR_PX = 600;
const ROUND_PX = 150;

function WhenNear({ now, tall, children }: { now: boolean; tall?: number; children: () => ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const [near, setNear] = useState(now);
  useEffect(() => {
    const el = box.current;
    if (near || !el) return;
    return watchView(el, (here) => here && setNear(true), { root: scrollRootOf(el), rootMargin: `${NEAR_PX}px` });
  }, [near]);
  return near ? children() : <i ref={box} className="fb-far" style={{ blockSize: tall ?? '100%' }} />;
}

function Timeline({ story, place, run, version, none, picks, face, see, close }: HistoryProps & { close: () => void }) {
  const { runs } = useLive();
  const versions = useMemo(() => story.versions?.versions ?? [], [story.versions]);
  const reading = !story.failed && (!story.versions || !story.past);
  const moments = useMemo(() => timelineOf(story.rounds, versions), [story.rounds, versions]);
  const unsettled = useMemo(() => unsettledIn(runs), [runs]);
  const gone = story.rounds.filter((r) => r.gone);
  const show = (v: Version) => {
    close();
    see(v);
  };
  const round = (row: HistoryRound, made: Version[], now: boolean) => {
    const open = row.run.id === run;
    const here = open || made.some((v) => v.id === version);
    const says = roundSays(row, unsettled, versions);
    const day = dayOf(row.run.createdAt);
    return (
      <section key={row.run.id} className="fb-moment" data-open={here || undefined} data-state={made.some((v) => v.live) ? 'now' : says === 'Waiting for you' ? 'wait' : undefined}>
        <a href={addressOf(roundPlace(place, row.run))} aria-current={open || undefined} onClick={close}>
          <b>{row.gone ? day : `Round ${row.n}`}</b>
          <small>{row.gone ? 'Dismissed' : day}</small>
        </a>
        <WhenNear now={now || here} tall={ROUND_PX}>
          {() => (
            <>
              {row.run.brief && <More lines={open ? 6 : 2}>{row.run.brief}</More>}
              {picks(row, close)}
            </>
          )}
        </WhenNear>
        {made.map((v) => (
          <p key={v.id} className="fb-became" data-live={v.live || undefined}>
            {v.live && <Check aria-hidden />}
            <TextLink aria-current={v.id === version || undefined} onClick={() => show(v)}>{becameLine(v)}</TextLink>
          </p>
        ))}
        {!row.gone && !made.length && <small>{says}</small>}
      </section>
    );
  };
  return (
    <>
      {story.failed && (
        <p className="fb-side-none">
          This didn’t load. {story.failed} <TextLink onClick={() => void story.again()}>Try again</TextLink>
        </p>
      )}
      {reading && <SideWait />}
      {!reading && moments.map((m, i) =>
        'row' in m ? round(m.row, m.made, i < READY_AT_ONCE) : (
          <section key={m.id} className="fb-moment" data-open={m.version.id === version || undefined} data-state={m.version.live ? 'now' : undefined}>
            <button type="button" className="fb-row" aria-current={m.version.id === version || undefined} onClick={() => show(m.version)}>
              {face && <span className="fb-row-face"><WhenNear now={i < READY_AT_ONCE}>{() => face(m.version)}</WhenNear></span>}
              <span className="fb-row-text">
                <b>
                  Version {m.version.n}
                  <em>{m.version.live ? 'Now' : dayOf(m.version.at)}</em>
                </b>
                <small>{versionTitle(m.version)}</small>
              </span>
            </button>
          </section>
        ),
      )}
      {!reading && !story.failed && !story.rounds.length && <AskRound line={versions.length ? 'No rounds yet. Ask your agent for a few directions, and they’re kept here.' : none.line} ask={none.ask} />}
      {!reading && gone.length > 0 && (
        <details className="fb-gone" open={gone.some((r) => r.run.id === run) || undefined}>
          <summary>{gone.length === 1 ? '1 dismissed round' : `${gone.length} dismissed rounds`}</summary>
          {gone.map((row) => round(row, [], false))}
        </details>
      )}
    </>
  );
}
