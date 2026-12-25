import { useMemo } from 'react';
import type { Kind, Run } from '../../types';
import { versionPreviewDir } from '../../versions';
import { Check } from '../icons';
import { itemPlace, type Place } from '../shell/address';
import { directionsAsk } from '../shell/asks';
import { useLive } from '../shell/context';
import { go } from '../shell/useAddress';
import { PickMark } from '../flip/AgentsPick';
import { cardsOf, isAgentsPick, questionsOf, type Card } from '../flip/cards';
import { Thumb } from '../flip/Design';
import { standIn, type HistoryRound } from './history';
import { HistoryMenu } from './HistoryMenu';
import type { Story } from './useStory';

type Props = { story: Story; place: Place; kind: Kind; name: string; text: string; run?: Run; at: string; paper: 'light' | 'dark'; tokens: string; land: (run: Run, variant: string) => void };

const MOST = 6;

export function ItemHistory({ story, place, kind, name, text, run, at, paper, tokens, land }: Props) {
  const { project } = useLive();
  const hasCode = project!.artifacts.some((a) => a.kind === kind && a.name === name && a.hasCode);
  return (
    <HistoryMenu
      story={story}
      place={place}
      text={text}
      run={run?.id}
      version={place.version}
      none={{ line: 'Nothing here yet. Ask your agent for a few directions, and they’re kept here.', ask: directionsAsk(kind, name, hasCode) }}
      see={(v) => go({ ...itemPlace(kind, name)!, version: v.id })}
      face={(v) => <Thumb card={{ id: v.id, tag: '', name: '', idea: '', state: 'ready', dir: versionPreviewDir(kind, name, v.id), mark: v.hash, away: '', error: '' }} kind={kind} name={name} tokens={tokens} example={v.view ?? ''} paper={paper} />}
      picks={(row, close) => (
        <Minis row={row} past={story.past?.rounds ?? []} at={row.run.id === run?.id ? at : ''} name={name} paper={paper} tokens={tokens} land={(id) => {
          close();
          land(row.run, id);
        }} />
      )}
    />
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
