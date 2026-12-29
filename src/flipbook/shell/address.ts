export type Room = 'activity' | 'scenes' | 'system' | 'direction' | 'help' | 'settings';
export type Place = { room: Room; tab: string; item: string; round: string; version: string; flow: string };

export const TABS: Record<Room, string[]> = {
  activity: [],
  scenes: [],
  system: ['components', 'shells', 'tokens', 'saved'],
  direction: ['product', 'brief', 'rules', 'mood'],
  help: ['how', 'together', 'told', 'fix', 'words', 'keys'],
  settings: ['agent', 'app', 'space'],
};
export const ROOM_NAMES: Record<Room, string> = { activity: 'Activity', scenes: 'Scenes', system: 'System', direction: 'Direction', help: 'Help', settings: 'Settings' };
const isRoom = (x: string): x is Room => Object.hasOwn(TABS, x);
const designs = (room: Room, tab: string) => room === 'scenes' || (room === 'system' && tab !== 'tokens' && tab !== 'saved');

export const COMPARE = 'design';
export const placeOf = (room: Room, more: Partial<Place> = {}): Place => ({ room, tab: TABS[room][0] ?? '', item: '', round: '', version: '', flow: '', ...more });

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const FLOW = 'flow';
const partsOf = (hash: string) => hash.replace(/^#?\/?/, '').split('?')[0].split('/').map(decode).filter(Boolean);

export function addressOf(p: Place): string {
  if (p.flow) return `#/scenes/${FLOW}/${encodeURIComponent(p.flow)}`;
  const parts: string[] = [p.room];
  if (TABS[p.room].length && (p.tab !== TABS[p.room][0] || p.item || p.round || p.version)) parts.push(p.tab);
  if (p.item) parts.push(p.item);
  if (p.room === 'activity' && p.round) parts.push(p.round);
  else if (p.round) parts.push('round', p.round);
  else if (p.version) parts.push('version', p.version);
  return `#/${parts.map(encodeURIComponent).join('/')}`;
}

export function parsePlace(hash: string): { place: Place; unknown: string } {
  const parts = partsOf(hash);
  const said = parts.join('/');
  const [room, ...rest] = parts;
  if (!room) return { place: placeOf('activity'), unknown: '' };
  if (!isRoom(room)) return { place: placeOf('activity'), unknown: said };
  if (room === 'activity') return { place: placeOf(room, { round: rest[0] ?? '' }), unknown: rest.length > 1 ? said : '' };
  if (room === 'scenes' && rest[0] === FLOW) return rest[1] ? { place: placeOf(room, { flow: rest[1] }), unknown: rest.length > 2 ? said : '' } : { place: placeOf(room), unknown: said };
  let tab = '';
  if (TABS[room].length && rest.length) {
    tab = rest.shift()!;
    if (!TABS[room].includes(tab)) return { place: placeOf(room), unknown: said };
  }
  const base = placeOf(room, tab ? { tab } : {});
  if (base.tab === 'tokens' && rest[0] === 'round' && rest.length === 2) return { place: { ...base, round: rest[1] }, unknown: '' };
  const item = rest.shift() ?? '';
  const at = { ...base, item };
  if (!rest.length) return { place: at, unknown: '' };
  const [what, id] = rest;
  if (!designs(room, base.tab) || rest.length !== 2 || (what !== 'round' && what !== 'version')) return { place: at, unknown: said };
  return { place: { ...at, [what]: id }, unknown: '' };
}

export function fromToday(hash: string): Place | null {
  const [section = '', item = '', sub = '', id = ''] = partsOf(hash);
  if (section === 'home' || section === 'inbox') return placeOf('activity');
  if (section === 'components' || section === 'shells' || (section === 'scenes' && (sub === 'versions' || sub === 'play'))) {
    const where = section === 'scenes' ? placeOf('scenes') : placeOf('system', { tab: section });
    return { ...where, item, round: sub === 'round' ? id : '', version: sub === 'versions' ? id : '' };
  }
  if (section === 'standards') {
    if (item === 'tokens') return placeOf('system', { tab: 'tokens', round: sub === 'round' ? id : '' });
    return item === 'rules' ? placeOf('direction', { tab: 'rules', item: sub }) : placeOf('direction');
  }
  if (section === 'board') return placeOf('direction', { tab: 'mood' });
  if (section === 'inspiration') return placeOf('direction', { tab: 'mood', item: 'explore' });
  if (section === 'help' && item === 'agent') return placeOf('help', { tab: 'told' });
  if (section === 'help' && (item === 'activity' || item === 'troubleshooting')) return placeOf('help', { tab: 'fix' });
  if (section === 'settings' && item === 'workspace') return placeOf('settings', { tab: 'space' });
  return null;
}

type Target = { kind?: unknown; name?: unknown; round?: unknown; screen?: unknown; flow?: unknown };
const str = (x: unknown) => (typeof x === 'string' ? x : '');
export const itemPlace = (kind: string, name: string, round = '') =>
  kind === 'page' || kind === 'scene' ? placeOf('scenes', { item: name, round }) : kind === 'component' || kind === 'shell' ? placeOf('system', { tab: `${kind}s`, item: name, round }) : null;

export function placeOfTarget(target: unknown): Place | null {
  if (!target || typeof target !== 'object') return null;
  const t = target as Target;
  const round = /^[\w-]{1,40}$/.test(str(t.round)) ? str(t.round) : '';
  if (/^[a-z0-9][a-z0-9-]{0,40}$/.test(str(t.flow))) return placeOf('scenes', { flow: str(t.flow) });
  if (typeof t.screen === 'string') {
    if (t.screen === 'tokens') return placeOf('system', { tab: 'tokens', round });
    if (t.screen === 'saved') return placeOf('system', { tab: 'saved' });
    if (t.screen === 'rules') return placeOf('direction', { tab: 'rules' });
    if (t.screen === 'standards') return placeOf('direction');
    return t.screen === 'home' ? placeOf('activity') : null;
  }
  return str(t.name) ? itemPlace(str(t.kind), str(t.name), round) : null;
}

export const placeOfRound = (run: { id: string; kind: string; name: string }): Place => (run.kind === 'tokens' ? placeOf('system', { tab: 'tokens', round: run.id }) : itemPlace(run.kind, run.name, run.id) ?? placeOf('activity', { round: run.id }));

const SCREENS: Record<string, string> = { 'direction/product': 'product', 'direction/brief': 'product', 'direction/rules': 'rules', 'direction/mood': 'board', 'system/tokens': 'tokens', 'system/components': 'components', 'system/shells': 'shells', 'system/saved': 'saved' };
export type Told = { kind: string; name: string; round?: string } | { screen: string; round?: string } | { flow: string };

export function toldOf(p: Place, run?: { id: string; kind: string; name: string }): Told {
  if (p.room === 'activity') return !run ? { screen: 'home' } : run.kind === 'tokens' ? { screen: 'tokens', round: run.id } : { kind: run.kind, name: run.name, round: run.id };
  if (p.flow) return { flow: p.flow };
  const round = p.round ? { round: p.round } : {};
  if (p.item && p.room === 'scenes') return { kind: 'page', name: p.item, ...round };
  if (p.item && designs(p.room, p.tab)) return { kind: p.tab.slice(0, -1), name: p.item, ...round };
  return { screen: SCREENS[`${p.room}/${p.tab}`] ?? p.room, ...(p.tab === 'tokens' ? round : {}) };
}
