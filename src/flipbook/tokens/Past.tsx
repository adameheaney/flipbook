import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { Run, Token } from '../../types';
import type { Version } from '../../versions';
import { NOW } from '../flip/cards';
import type { Tab } from '../flip/look';
import { PanelRightClose } from '../icons';
import { dayOf, roundPlace, roundSays, standIn, versionTitle } from '../item/history';
import { AskRound } from '../item/AskRound';
import type { Story } from '../item/useStory';
import { addressOf, type Place } from '../shell/address';
import { directionsAsk } from '../shell/asks';
import { useLive, useTools } from '../shell/context';
import { IconButton, Segments, TextLink } from '../ui';
import { readSaid } from '../ui/failed';

import { tokenCards } from './options';

type SideProps = { story: Story; first: string; hide?: () => void; children: Record<Tab, ReactNode>; details?: (box: HTMLElement | null) => void };

export function TokenSide({ story, first, hide, children, details }: SideProps) {
  const { look: looks } = useTools();
  const { tab } = useSyncExternalStore(looks.subscribe, looks.get);
  const panel = useId();
  return (
    <aside className="fb-side" aria-label="About your tokens" data-ground="panel">
      <header>
        <Segments label="Panel" panel={panel} value={tab} onChange={(to) => looks.set({ tab: to })} options={[{ id: 'details', label: first }, { id: 'rounds', label: 'Rounds', count: story.rounds.length }, { id: 'versions', label: 'Versions', count: story.versions?.versions.length ?? 0 }]} />
        {hide && <IconButton label="Hide panel" icon={PanelRightClose} onClick={hide} />}
      </header>
      <div key={tab} ref={tab === 'details' ? details : undefined} id={panel} role="tabpanel" aria-labelledby={`${panel}-${tab}`} tabIndex={-1}>
        {tab !== 'details' && story.failed && (
          <p className="fb-side-none">
            This didn’t load. {story.failed} <TextLink onClick={() => void story.again()}>Try again</TextLink>
          </p>
        )}
        {children[tab]}
      </div>
    </aside>
  );
}

export function TokenRounds({ story, place, at, land }: { story: Story; place: Place; at: string; land?: (run: Run, id: string) => void }) {
  const { runs, project } = useLive();
  const versions = story.versions?.versions ?? [];
  if (!story.rounds.length) return story.failed ? null : <AskRound line="No rounds yet. Ask your agent for a few directions for your colors or type, and they’re kept here." ask={directionsAsk('tokens', '', true)} />;
  return story.rounds.map((row) => {
    const { run, gone, n } = row;
    const day = dayOf(run.createdAt);
    const says = roundSays(row, runs, versions);
    const aside = story.past?.rounds.find((r) => r.id === run.id)?.variants ?? [];
    const cards = tokenCards(gone ? standIn(run) : run, aside, project!.tokens.flat).filter((c) => c.id !== NOW);
    return (
      <section key={run.id} className="fb-past">
        <a href={addressOf(roundPlace(place, run))} aria-current={run.id === at || undefined}>
          <b>{gone ? day : `Round ${n}`}</b>
          <small>{gone ? 'Dismissed' : day}</small>
        </a>
        {run.brief && <p>{run.brief}</p>}
        {land && (
          <ul className="fb-links">
            {cards.map((c) => (
              <li key={c.id}>
                <TextLink onClick={() => land(run, c.id)}>
                  {c.tag}, {c.name}
                </TextLink>
              </li>
            ))}
          </ul>
        )}
        {!gone && <small data-wait={says === 'Waiting for you' || undefined}>{says}</small>}
      </section>
    );
  });
}

export function TokenVersions({ story, at, choose }: { story: Story; at: string; choose: (v: Version) => void }) {
  const list = story.versions?.versions;
  if (!list) return null;
  if (!list.length) return <p className="fb-side-none">No versions yet. One is kept each time your tokens change.</p>;
  return (
    <div className="fb-versions">
      {list.map((v) => (
        <button key={v.id} type="button" className="fb-row" aria-current={v.id === at || undefined} onClick={() => choose(v)}>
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

export function useTokensAt(id: string) {
  const { api } = useTools();
  const [got, setGot] = useState<{ id: string; flat: Token[] | null; failed: string }>({ id: '', flat: null, failed: '' });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!id) return;
    let on = true;
    setGot({ id, flat: null, failed: '' });
    api.get<{ flat: Token[] }>(`versions/tokens?id=${encodeURIComponent(id)}`).then(
      ({ flat }) => on && setGot({ id, flat, failed: '' }),
      (e) => on && setGot({ id, flat: null, failed: readSaid(e) }),
    );
    return () => {
      on = false;
    };
  }, [api, id, turn]);
  return { ...(got.id === id ? got : { id, flat: null, failed: '' }), retry: () => setTurn((n) => n + 1) };
}

