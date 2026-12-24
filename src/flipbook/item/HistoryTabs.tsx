import { useMemo } from 'react';
import type { Kind, Run } from '../../types';
import { versionPreviewDir } from '../../versions';
import { Check } from '../icons';
import { AskRound } from './AskRound';
import { addressOf, itemPlace, type Place } from '../shell/address';
import { directionsAsk } from '../shell/asks';
import { useLive } from '../shell/context';
import { go } from '../shell/useAddress';
import { PickMark } from '../flip/AgentsPick';
import { cardsOf, isAgentsPick, questionsOf, type Card } from '../flip/cards';
import { Thumb } from '../flip/Design';
import { dayOf, roundPlace, roundSays, standIn, versionTitle, type HistoryRound } from './history';
import { SideWait } from '../shell/States';
import type { Story } from './useStory';

type PanelProps = { story: Story; place: Place; kind: Kind; name: string; run?: Run; at: string; paper: 'light' | 'dark'; tokens: string; land: (run: Run, variant: string) => void };

const MOST = 6;

export function Rounds({ story, place, kind, name, run, at, paper, tokens, land }: PanelProps) {
  const { runs, project } = useLive();
  const versions = story.versions?.versions ?? [];
  if (!story.rounds.length && !story.past) return story.failed ? null : <SideWait />;
  if (!story.rounds.length) return <AskRound line="No rounds yet. Ask your agent for a few directions, and they’re kept here." ask={directionsAsk(kind, name, project!.artifacts.some((a) => a.kind === kind && a.name === name && a.hasCode))} />;
  const one = (row: HistoryRound) => {
    const open = row.run.id === run?.id;
    const day = dayOf(row.run.createdAt);
    return (
      <section key={row.run.id} className="fb-past">
        <a href={addressOf(roundPlace(place, row.run))} aria-current={open || undefined}>
          <b>{row.gone ? day : `Round ${row.n}`}</b>
          <small>{row.gone ? 'Dismissed' : day}</small>
        </a>
        {row.run.brief && <p>{row.run.brief}</p>}
        <Minis row={row} past={story.past?.rounds ?? []} at={open ? at : ''} name={name} paper={paper} tokens={tokens} land={(id) => land(row.run, id)} />
        {!row.gone && <small data-wait={roundSays(row, runs, versions) === 'Waiting for you' || undefined}>{roundSays(row, runs, versions)}</small>}
      </section>
    );
  };
  const kept = story.rounds.filter((r) => !r.gone);
  const gone = story.rounds.filter((r) => r.gone);
  return (
    <>
      {kept.map(one)}
      {gone.length > 0 && (
        <>
          <h3 className="fb-past-gone">Dismissed</h3>
          {gone.map(one)}
        </>
      )}
    </>
  );
}

function Minis({ row, past, at, name, paper, tokens, land }: { row: HistoryRound; past: Run[]; at: string; name: string; paper: 'light' | 'dark'; tokens: string; land: (id: string) => void }) {
  const { run, gone } = row;
  const cards = useMemo(() => {
    const aside = past.find((r) => r.id === run.id)?.variants ?? [];
    return cardsOf(gone ? standIn(run) : run, undefined, aside).slice(0, questionsOf(run).length ? 3 : MOST);
  }, [run, past, gone]);
  if (!cards.length) return null;
  const won = (c: Card) => run.approved === c.id || Object.values(run.chosen ?? {}).includes(c.id);
  return (
    <div className="fb-minis">
      {cards.map((c) => (
        <button key={c.id} type="button" className="fb-card" aria-label={`${c.tag}, ${c.name}${won(c) ? ', chosen' : ''}${isAgentsPick(run, c.id) ? ', your agent’s pick' : ''}`} aria-pressed={c.id === at} data-away={(c.away && !gone) || undefined} onClick={() => land(c.id)}>
          <Thumb card={c} kind={run.kind as Kind} name={name} tokens={tokens} example="" paper={paper} />
          <span data-ok={won(c) || undefined}>
            {won(c) && <Check aria-hidden />}
            {isAgentsPick(run, c.id) && <PickMark />}
            {c.tag}
          </span>
        </button>
      ))}
    </div>
  );
}

export function Versions({ story, place, kind, name, at, paper, tokens }: PanelProps) {
  const list = story.versions?.versions;
  if (!list) return story.failed ? null : <SideWait />;
  if (!list.length) return <p className="fb-side-none">No versions yet. The first one is kept when you approve a design.</p>;
  const item = itemPlace(kind, name)!;
  return (
    <div className="fb-versions">
      {list.map((v) => (
        <button key={v.id} type="button" className="fb-row" aria-current={(place.version && at === (v.live ? 'now' : v.id)) || undefined} onClick={() => go({ ...item, version: v.id })}>
          <span className="fb-row-face">
            <Thumb card={{ id: v.id, tag: '', name: '', idea: '', state: 'ready', dir: versionPreviewDir(kind, name, v.id), mark: v.hash, away: '', error: '' }} kind={kind} name={name} tokens={tokens} example={v.view ?? ''} paper={paper} />
          </span>
          <span className="fb-row-text">
            <b>
              Version {v.n}
              <em>{v.live ? 'Now' : dayOf(v.at)}</em>
            </b>
            <small>{versionTitle(v)}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
