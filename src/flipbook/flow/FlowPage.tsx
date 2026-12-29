import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Flow, Spec } from '../../types';
import { goingSaid } from '../flip/going';
import { TrustNotice, trust, trusted } from '../flip/trust';
import { Check, Ellipsis, Play, Trash2 } from '../icons';
import { useDoing } from '../item/useDoing';
import { placeOf } from '../shell/address';
import { useLive, useTools } from '../shell/context';
import { ForAgent, useToAgent } from '../shell/ForAgent';
import { PageHead } from '../shell/Page';
import { go } from '../shell/useAddress';
import { Button, Dialog, Menu } from '../ui';
import { fixAsk } from './asks';
import { FlowMap } from './FlowMap';
import { flowSays, picksOf, shownPages, type Pick } from './pages';
import { Remembers } from './Remembers';
import { ShareFlow } from './ShareFlow';
import { Walk } from './Walk';
import type { Kept } from '../../flowSteps';

const none = async () => {};
const pagesSaid = (n: number) => `${n} ${n === 1 ? 'page' : 'pages'}`;

export function FlowPage({ flow, onList }: { flow: Flow; onList?: () => void }) {
  const { api, live, tunes, look, cheer } = useTools();
  const { project, runs } = useLive();
  const toAgent = useToAgent();
  const paper = useSyncExternalStore(look.subscribe, look.get).paper === 'dark' ? 'dark' : 'light';
  const tuned = useSyncExternalStore(tunes.subscribe, tunes.get);
  const { busy, doing, back, undoStep } = useDoing(none);
  const [kept, setKept] = useState<Kept>(flow.sample);
  const [from, setFrom] = useState('');
  const [ask, setAsk] = useState<{ picks: Pick[]; goes: string[]; first: boolean } | null>(null);
  const [asking, setAsking] = useState(false);
  const sample = JSON.stringify(flow.sample);
  const seen = useRef(sample);
  useEffect(() => {
    if (seen.current === sample) return;
    seen.current = sample;
    setKept(flow.sample);
  }, [sample]);
  const pages = useMemo(() => shownPages(flow, { project: project!, runs }), [flow, project, runs]);
  const picks = picksOf(pages, tuned);
  const behind = useRef(kept);
  if (!from) behind.current = kept;
  const tokens = project!.tokens.hash;

  const approve = (which: Pick[]) =>
    doing('approve', async () => {
      const { step } = await api.post<{ step?: string }>('flow/approve', { id: flow.id, picks: which.map(({ runId, variant }) => ({ runId, variant })) });
      cheer.now();
      await live.retry();
      back(which.length === 1 ? `Approved ${which[0].label}` : `Approved ${pagesSaid(which.length)}`, undoStep(step), undefined, true);
    });
  const check = () =>
    doing('approve', async (here) => {
      const goes = await Promise.all(
        picks.map(async ({ runId, variant, artifact, label }) => {
          if (!artifact.hasCode) return '';
          const next = await api.get<{ spec: Spec | null }>(`files?runId=${runId}&variant=${variant}`).then(({ spec }) => spec ?? { states: [] }, () => null);
          const said = goingSaid(artifact.spec, next);
          return said && `${label}: ${said}`;
        }),
      );
      if (window.location.hash !== here) return;
      setAsk({ picks, goes: goes.filter(Boolean), first: !trusted() });
      setAsking(true);
    });
  const straight = trusted() && picks.every((p) => !p.artifact.hasCode);
  const remove = () =>
    doing('delete', async (here) => {
      const { step } = await api.post<{ step?: string }>('flow/delete', { id: flow.id });
      if (window.location.hash === here) go(placeOf('scenes'));
      await live.retry();
      back(`Deleted the flow ${flow.name}. Its scenes are still here`, undoStep(step), () => go(placeOf('scenes', { flow: flow.id })), true);
    });

  return (
    <>
      <PageHead
        title={flow.name}
        about={flowSays(flow)}
        onList={onList}
        notice={
          flow.problems && (
            <div className="fb-newer">
              <p>Part of this flow can’t be read. {flow.problems[0]}</p>
              <div><ForAgent onClick={() => void toAgent(fixAsk(flow, flow.problems!))} /></div>
            </div>
          )
        }
        tools={
          <>
            <ShareFlow flow={flow} pages={pages} kept={kept} paper={paper} />
            {picks.length > 0 && <Button look="approve" icon={Check} busy={busy === 'approve'} onClick={() => void (straight ? approve(picks) : check())}>Approve {pagesSaid(picks.length)}</Button>}
            {pages.length > 0 && <Button look="main" icon={Play} onClick={() => setFrom(flow.pages[0].path)}>Walk through</Button>}
          </>
        }
        menu={<Menu label="More about this flow" icon={Ellipsis} end items={[{ id: 'delete', label: 'Delete this flow', sub: 'Its scenes stay', icon: Trash2, danger: true, run: () => void remove() }]} />}
      />
      <div className="fb-flow">
        <FlowMap flow={flow} pages={pages} tokens={tokens} paper={paper} remembers={behind.current} onWalk={setFrom} />
        <Remembers sample={flow.sample} kept={kept} onChange={setKept} />
      </div>
      {from && pages.length > 0 && <Walk flow={flow} pages={pages} tokens={tokens} paper={paper} from={from} kept={kept} setKept={setKept} onClose={() => setFrom('')} />}
      <Dialog open={asking} title={ask?.first ? 'Before you approve generated code' : `Approve ${pagesSaid(ask?.picks.length ?? 0)}?`} onClose={() => setAsking(false)} actions={
        <>
          <Button onClick={() => setAsking(false)}>Not now</Button>
          <Button look="approve" icon={Check} onClick={() => {
            if (ask!.first) trust();
            setAsking(false);
            void approve(ask!.picks);
          }}>Approve</Button>
        </>
      }>
        <p>This approves {ask?.picks.map((p) => p.label).join(', ')}.</p>
        {ask?.goes.map((line) => <p key={line}>{line}</p>)}
        {ask?.first && <TrustNotice />}
      </Dialog>
    </>
  );
}
