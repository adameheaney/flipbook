import { memo, useEffect, useRef } from 'react';
import { CaughtUp } from '../activity/CaughtUp';
import { FIRST_ASKS, FirstAsk, type FirstKind } from '../activity/FirstAsk';
import { firstStep, inSetup } from '../activity/steps';
import { needsLook } from '../setup/look';
import { Setup } from '../setup/Setup';
import { useBegin } from '../setup/useSetup';
import { Blank } from './Blank';
import { DocPage } from '../direction/DocPage';
import { ExploreIdeas } from '../direction/ExploreIdeas';
import { ExploreRules } from '../direction/ExploreRules';
import { MoodPage } from '../direction/MoodPage';
import { RulesPage } from '../direction/RulesPage';
import { Flip } from '../flip/Flip';
import { FlowPage } from '../flow/FlowPage';
import { roundPlace } from '../item/history';
import type { Run } from '../../types';
import { HelpPage, type HelpTab } from '../help/Help';
import { SettingsPage, type SettingsTab } from '../settings/Settings';
import { Button } from '../ui';
import { usable } from '../system/saved';
import { useSystems } from '../system/useSystems';
import { SavedPage } from '../system/SavedPage';
import { TokenRoundPage } from '../tokens/TokenRoundPage';
import { TokensPage } from '../tokens/TokensPage';
import { ROOM_NAMES, placeOf } from './address';
import { useLive, useTools } from './context';
import { TOKEN_GROUPS, type Shown } from './places';
import { Trouble } from './States';
import { go } from './useAddress';

const roundAt = ({ place, artifact }: Shown, runs: Run[]) => (place.round ? runs.find((r) => r.id === place.round && r.kind === artifact?.kind && r.name === artifact.name) : undefined);

function useBackToPicks({ place }: Shown, runs: Run[]) {
  const from = useRef(new Map<string, string>());
  useEffect(() => {
    for (const { id } of runs) from.current.delete(id);
    for (const { id, combine } of runs) if (combine?.state === 'working') from.current.set(combine.into, id);
    const picks = runs.some((r) => r.id === place.round) ? undefined : runs.find((r) => r.id === from.current.get(place.round));
    if (picks) go(roundPlace(place, picks));
  }, [runs]);
}

function LookFirst({ kind }: { kind: 'tokens' | Exclude<FirstKind, 'activity'> }) {
  const { setup } = useTools();
  const saved = usable(useSystems().data?.systems).length > 0;
  const choose = () => {
    if (setup.get().path !== 'app') setup.set({ path: 'new', step: 4 });
    go(placeOf('activity'));
  };
  const about = kind === 'tokens' ? { title: 'No tokens yet', line: 'Tokens are your colors, type, spacing and motion. Your agent draws three looks, and the one you pick becomes your tokens.' } : { title: FIRST_ASKS[kind].title, line: `${FIRST_ASKS[kind].line} Everything is made from your colors and type, so a look comes first.` };
  return (
    <Blank kind={kind} {...about}>
      <Button look="main" onClick={choose}>Choose a look</Button>
      {saved && <Button onClick={() => go(placeOf('saved'))}>Use a saved design system</Button>}
    </Blank>
  );
}

export const Main = memo(function Main({ shown, onList }: { shown: Shown; onList?: () => void }) {
  const { place, run, artifact, flow, lost, empty } = shown;
  const { runs, project } = useLive();
  const begin = useBegin();
  useBackToPicks(shown, runs);
  const needs = needsLook(project!, runs);
  const linking = inSetup(begin, project!, runs);
  if (lost) return (
    <Trouble quiet title={`${lost} isn’t here`} line={`It may have been ${place.room === 'activity' ? 'dismissed' : 'dismissed, renamed'} or deleted. What’s there now is in the ${ROOM_NAMES[place.room]} list.`}>
      <Button onClick={() => go(placeOf(place.room, { tab: place.tab }))}>Open {ROOM_NAMES[place.room]}</Button>
    </Trouble>
  );
  if (place.room === 'activity' && (empty ? needs || linking : needs && begin.path !== 'app' && run?.kind === 'tokens')) return <Setup full={false} run={run} />;
  if (place.room === 'saved') return <SavedPage at={place.item} />;
  if (needs && place.room === 'scenes') return <LookFirst kind="scenes" />;
  if (needs && place.room === 'system' && !place.round) return <LookFirst kind={place.tab as 'components' | 'shells' | 'tokens'} />;
  if (empty && place.room === 'activity' && project!.artifacts.length) return firstStep(project!, runs) ? <FirstAsk kind="activity" linked /> : <CaughtUp onList={onList} />;
  if (flow) return <FlowPage flow={flow} onList={onList} />;
  if (empty) return <FirstAsk kind={(place.tab || place.room) as FirstKind} />;
  if (artifact || (run && run.kind !== 'tokens')) return <Flip key={artifact ? `${artifact.kind}/${artifact.name}` : `${run!.kind}/${run!.name}`} place={place} run={run ?? roundAt(shown, runs)} artifact={artifact} onList={onList} />;
  if (run || (place.tab === 'tokens' && place.round)) return <TokenRoundPage key={place.round} place={place} run={run ?? runs.find((r) => r.id === place.round && r.kind === 'tokens')} onList={onList} />;
  if (place.room === 'system') return <TokensPage place={place} sheet={place.item || TOKEN_GROUPS[0]} onList={onList} />;
  if (place.tab === 'product' || place.tab === 'brief') return <DocPage id={place.tab} onList={onList} />;
  if (place.tab === 'rules') return place.item === 'explore' ? <ExploreRules /> : <RulesPage at={place.item} onList={onList} />;
  if (place.tab === 'mood') return place.item === 'explore' ? <ExploreIdeas /> : <MoodPage onList={onList} />;
  if (place.room === 'settings') return <SettingsPage tab={place.tab as SettingsTab} onList={onList} />;
  return <HelpPage tab={place.tab as HelpTab} at={place.item} onList={onList} />;
});
