import { useSyncExternalStore } from 'react';
import type { Flow } from '../../types';
import { Thumb } from '../flip/Design';
import { addressOf, itemPlace, placeOf } from '../shell/address';
import { useTools } from '../shell/context';
import { Group } from '../shell/ListParts';
import type { Data, Shown as At } from '../shell/places';
import { Row } from '../ui';
import { shownPages, waitingIn, type Shown } from './pages';
import { deviceFor } from './plan';

const STACK = 3;

export function FlowList({ flows, shown, data }: { flows: Flow[]; shown: At; data: Data }) {
  const { look } = useTools();
  const paper = useSyncExternalStore(look.subscribe, look.get).paper === 'dark' ? 'dark' : 'light';
  const scene = shown.artifact?.name ?? '';
  const open = shown.flow ?? flows.find((f) => f.pages.some((p) => p.scene === scene));
  const face = (flow: Flow, s: Shown) => (
    <span key={s.page.path} className="fb-flow-face" data-size={flow.size}>
      {s.card ? <Thumb card={s.card} kind="page" name={s.page.scene} tokens={data.project.tokens.hash} example={s.example} paper={paper} width={deviceFor(flow.size).width} remembers={flow.sample} /> : <i />}
    </span>
  );
  return (
    <Group title="Flows" count={flows.length}>
      {flows.map((flow) => {
        const pages = shownPages(flow, data);
        const waiting = waitingIn(pages);
        const count = `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`;
        return (
          <div key={flow.id} className="fb-flow-one">
            <Row title={flow.name} note={waiting ? `${count}, ${waiting} waiting for you` : count} face={<span className="fb-flow-stack">{pages.slice(0, STACK).map((s) => face(flow, s))}</span>} href={addressOf(placeOf('scenes', { flow: flow.id }))} current={shown.flow?.id === flow.id} />
            {flow === open && (
              <div className="fb-flow-inside">
                {pages.map((s) => (
                  <Row key={s.page.path} title={s.label} note={s.said} face={face(flow, s)} href={addressOf(s.artifact ? itemPlace('page', s.page.scene)! : placeOf('scenes', { flow: flow.id }))} current={s.page.scene === scene} />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </Group>
  );
}
