import { useEffect, useState } from 'react';
import type { Run, Token } from '../../types';
import type { Version } from '../../versions';
import { NOW } from '../flip/cards';
import { standIn, type HistoryRound } from '../item/history';
import { HistoryMenu } from '../item/HistoryMenu';
import type { Story } from '../item/useStory';
import type { Place } from '../shell/address';
import { directionsAsk } from '../shell/asks';
import { useLive, useTools } from '../shell/context';
import { TextLink } from '../ui';
import { readSaid } from '../ui/failed';
import { tokenCards } from './options';

type Props = { story: Story; place: Place; text: string; run?: string; version?: string; land?: (run: Run, id: string) => void; see: (v: Version) => void };

export function TokenHistory({ story, land, ...rest }: Props) {
  const { project } = useLive();
  const picks = ({ run, gone }: HistoryRound, close: () => void) => {
    const aside = story.past?.rounds.find((r) => r.id === run.id)?.variants ?? [];
    const cards = tokenCards(gone ? standIn(run) : run, aside, project!.tokens.flat).filter((c) => c.id !== NOW);
    return land && (
      <ul className="fb-links">
        {cards.map((c) => (
          <li key={c.id}>
            <TextLink onClick={() => {
              close();
              land(run, c.id);
            }}>
              {c.tag}, {c.name}
            </TextLink>
          </li>
        ))}
      </ul>
    );
  };
  return <HistoryMenu {...rest} story={story} picks={picks} none={{ line: 'Nothing here yet. Ask your agent for a few directions for your colors or type, and they’re kept here.', ask: directionsAsk('tokens', '', true) }} />;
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

