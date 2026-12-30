import type { Artifact, Kind } from '../../types';
import { placeOf, type Place } from '../shell/address.ts';

type Holds = { artifacts: Pick<Artifact, 'kind'>[]; standards: unknown[]; tokens: { flat: unknown[] } };
export type InsideTab = { id: string; label: string; place: Place };

const has = (project: Holds, kind: Kind) => project.artifacts.some((a) => a.kind === kind);

export function tabsInside(project: Holds): InsideTab[] {
  const tabs: (InsideTab & { on: boolean })[] = [
    { id: 'components', label: 'Components', place: placeOf('system'), on: has(project, 'component') },
    { id: 'shells', label: 'App shells', place: placeOf('system', { tab: 'shells' }), on: has(project, 'shell') },
    { id: 'scenes', label: 'Scenes', place: placeOf('scenes'), on: has(project, 'page') },
    { id: 'tokens', label: 'Tokens', place: placeOf('system', { tab: 'tokens' }), on: project.tokens.flat.length > 0 },
    { id: 'rules', label: 'Rules', place: placeOf('direction', { tab: 'rules' }), on: project.standards.length > 0 },
  ];
  const held = tabs.filter((t) => t.on).map(({ id, label, place }) => ({ id, label, place }));
  return held.length ? held : [{ id: 'components', label: 'Components', place: placeOf('system') }];
}

export const tabAt = (p: Place) => (p.room === 'scenes' ? 'scenes' : p.room === 'system' || (p.room === 'direction' && p.tab === 'rules') ? p.tab : '');

export const placeInside = (asked: Place, project: Holds | null) => (tabAt(asked) ? asked : project ? tabsInside(project)[0].place : placeOf('system'));

export const ofProject = (asked: Place) => !tabAt(asked) && ['direction', 'help', 'settings'].includes(asked.room);
