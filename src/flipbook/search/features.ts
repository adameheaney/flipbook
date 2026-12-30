import { DEVICES } from '../../devices.ts';
import type { Artifact, Kind, Run, ScreenSize } from '../../types';
import { pickWidth, type Look } from '../flip/look.ts';
import { itemPlace, placeOf, type Place } from '../shell/address.ts';
import type { Door } from '../shell/doors.ts';
import { itemsOf, spoken, waitingRounds, type Data, type Shown } from '../shell/places.ts';
import type { Entry } from './find.ts';

export type Feature = Entry & { place: Place; list?: boolean; door?: Door; look?: Partial<Look>; told?: string };
type Target = { name: string; kind: Kind; place: Place; whole: Place | null };

const drawn = (run: Run | undefined) => Boolean(run?.variants.some((v) => v.status === 'ready' && !v.dropped && !v.dismissed));
const same = (a: { kind: string; name: string }, b: { kind: string; name: string }) => a.kind === b.kind && a.name === b.name;

function onScreen({ project, runs }: Data, shown: Shown | null): Target | null {
  if (!shown || shown.lost || shown.empty) return null;
  const of = shown.artifact ?? shown.run;
  if (!of || of.kind === 'tokens') return null;
  const { kind, name } = of as Pick<Artifact, 'kind' | 'name'>;
  const hasCode = Boolean(project.artifacts.find((a) => same(a, of))?.hasCode);
  const waits = drawn(waitingRounds(runs).find((r) => same(r, of)));
  const { place } = shown;
  const run = shown.run ?? (place.round ? runs.find((r) => r.id === place.round && same(r, of)) : undefined);
  const bare = hasCode || waits ? itemPlace(kind, name) : null;
  if (place.version) return bare && { name, kind, place, whole: bare };
  if (!place.round) return bare && { name, kind, place, whole: place };
  if (run && !run.dismissed && (drawn(run) || hasCode)) return { name, kind, place, whole: place };
  if (run && drawn(run)) return { name, kind, place, whole: bare };
  return bare && { name, kind, place: bare, whole: bare };
}

function lookAt({ project, runs }: Data, at: Target, width: number): Partial<Look> {
  const artifact = project.artifacts.find((a) => same(a, at));
  const run = at.place.round ? runs.find((r) => r.id === at.place.round) : waitingRounds(runs).find((r) => same(r, at));
  const sizes: (ScreenSize | undefined)[] = at.place.version ? [undefined, ...DEVICES.map((d) => d.id)] : [...(run?.variants.map((v) => v.size) ?? []), ...(artifact?.hasCode ? [artifact.spec.size] : [])];
  const picks = (sizes.length ? sizes : [undefined]).map((size) => pickWidth(at.kind, size, width));
  const sized = Object.assign({}, ...picks.map((p) => p.sized));
  return { ...Object.assign({}, ...picks), ...(Object.keys(sized).length ? { sized } : {}) };
}

function firstScene(data: Data): Target | null {
  const { waiting, rest } = itemsOf(data, 'page');
  const open = waitingRounds(data.runs);
  const scene = [...waiting, ...rest].find((a) => a.hasCode || drawn(open.find((r) => same(r, a))));
  const place = scene && itemPlace('page', scene.name);
  return place ? { name: scene.name, kind: 'page', place, whole: place } : null;
}

const SIZES: Record<(typeof DEVICES)[number]['id'], string> = { phone: 'mobile small narrow iphone android', tablet: 'mobile ipad', laptop: 'desktop computer', monitor: 'desktop computer large wide' };
const SIZED = 'responsive screen size width device breakpoint preview view';

export function featuresOf(data: Data | null, shown: Shown | null): Feature[] {
  if (!data) return [];
  const feature = (id: string, label: string, note: string, more: string, place: Place, does: Partial<Feature>): Feature => ({ id: `feature:${id}`, group: 'Do', label, note, more, aside: true, place, ...does });
  const at = shown?.place;
  const scenes = at?.room === 'scenes' ? at : placeOf('scenes');
  const components = at?.room === 'system' && at.tab === 'components' ? at : placeOf('system', { tab: 'components' });
  const made = [
    feature('new-scene', 'New scene', 'Say what you need, for your agent', 'create add make design page screen', scenes, { door: 'new-scene', list: true }),
    feature('new-component', 'New component', 'Say what you need, for your agent', 'create add make design part', components, { door: 'new-component', list: true }),
    feature('new-rule', 'New rule', 'What your agent must always do', 'create add make always never must brand guideline', placeOf('direction', { tab: 'rules' }), { door: 'new-rule' }),
  ];
  const seen = onScreen(data, shown);
  const target = seen ?? firstScene(data);
  const whole = seen?.whole ?? firstScene(data)?.whole;
  const sharing = seen?.whole ? seen : firstScene(data);
  const tokens = at?.room === 'system' && at.tab === 'tokens' && data.project.tokens.flat.length > 0 && !shown?.lost;
  const past = tokens ? { place: at, name: 'Tokens' } : target && { place: target.place, name: spoken(target.name) };
  const savable = data.project.artifacts.length > 0 || data.project.tokens.flat.length > 0;
  return [
    ...made,
    ...(savable ? [feature('save-system', 'Save as a design system', 'To use in other projects', 'reuse export share template kit library', placeOf('saved'), { door: 'save-system' })] : []),
    ...(whole && sharing ? [feature('share', 'Share', spoken(sharing.name), 'export send download save file picture png html developer handoff hand off code build implement', whole, { door: 'share' })] : []),
    ...(past ? [feature('versions', 'Earlier versions', past.name, 'history restore old previous rounds go back changes', past.place, { door: 'history' })] : []),
    ...(target ? DEVICES.map((d) => feature(d.id, `See it on a ${d.id}`, spoken(target.name), `${SIZES[d.id]} ${SIZED}`, target.place, { door: 'one', look: lookAt(data, target, d.width), told: `Shown on a ${d.id}, ${d.width} wide` })) : []),
    ...(target ? (['dark', 'light'] as const).map((paper) => feature(paper, `See it in ${paper}`, spoken(target.name), 'theme mode color scheme preview view', target.place, { look: { paper }, told: `Shown in ${paper}` })) : []),
  ];
}
