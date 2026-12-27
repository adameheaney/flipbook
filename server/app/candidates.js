import { flipbookPartName } from '../scan/compounds.js';

const BLOCK = 'building block';
const PART = 'page part';
const JOB = 'one job';
const ORDER = ['app shell', BLOCK, PART, JOB];

const UI_FOLDER = /^(?:ui|common|shared|core|base|primitives|atoms|molecules|elements|kit|design-system)$/i;
const NO_FEATURE = /^(?:src|source|apps?|packages|libs?|components?|widgets|client|frontend|web|\(.*\)|\[.*\]|@.*)$/i;
const BASIC = /(?:Button|Link|Input|Field|Select|Checkbox|Radio|Switch|Toggle|Slider|Text[Aa]rea|Combobox|Picker|Tabs?|Dialog|Modal|Drawer|Popover|Tooltip|Toast|Menu|Dropdown|Card|Badge|Chip|Tag|Avatar|Table|List|Row|Alert|Banner|Callout|Skeleton|Spinner|Progress|Divider|Separator|Accordion|Breadcrumbs?|Pagination|Icon|Logo|Kbd)$/;
const ONE_JOB = /(?:Dialog|Modal|Drawer|Popover|Form|Wizard|Step)$/;

const placesOf = (c) => Math.max(c.usage ?? 0, c.seen ?? 0);
const nameOf = (id, names) => names.get(id) ?? id.split('#')[1];

function pointsOf(c, inFile) {
  const folders = c.file.split('/').slice(0, -1);
  const generic = folders.some((f) => UI_FOLDER.test(f));
  const places = placesOf(c);
  const main = c.file.split('/').at(-1).replace(/\.[^.]+$/, '').toLowerCase();
  const beside = inFile.get(c.file) > 1 && main !== c.name.toLowerCase() && main !== 'index';
  return (
    (generic ? 4 : folders.some((f) => !NO_FEATURE.test(f) && f.toLowerCase() !== c.name.toLowerCase()) ? -1 : 0) +
    (places >= 8 ? 2 : places >= 3 ? 1 : 0) +
    (BASIC.test(c.name) ? 1 : 0) +
    (c.knows?.length ? -3 : 1) -
    (beside && !generic ? 2 : 0) -
    (c.uses.length >= 4 ? 1 : 0)
  );
}

function rankedCandidates(now) {
  const inFile = new Map();
  for (const c of now.scan.components) inFile.set(c.file, (inFile.get(c.file) ?? 0) + 1);
  const names = new Map(now.scan.components.map((c) => [c.id, c.name]));
  const hintOf = (e, points) => {
    if (e.kind === 'shell') return ORDER[0];
    if (points >= 2) return BLOCK;
    return ONE_JOB.test(e.component.name) || e.component.uses.some((id) => ONE_JOB.test(nameOf(id, names))) ? JOB : PART;
  };
  return now.entries
    .filter((e) => !e.item && !e.why && (e.kind === 'component' || e.kind === 'shell'))
    .map((entry) => {
      const points = pointsOf(entry.component, inFile);
      return { entry, points, hint: hintOf(entry, points), places: placesOf(entry.component) };
    })
    .sort((a, b) => ORDER.indexOf(a.hint) - ORDER.indexOf(b.hint) || b.points - a.points || b.places - a.places || a.entry.component.id.localeCompare(b.entry.component.id));
}

const MOST_PROPS = 9;
const CHOICES = /^\s*\|?\s*(?:'[^']*'|"[^"]*"|\d+)(?:\s*\|\s*(?:'[^']*'|"[^"]*"|\d+))+\s*$/;
const propWords = (p) => `${p.name}${p.optional ? '?' : ''}${CHOICES.test(p.type ?? '') && p.type.length <= 60 ? ` ${p.type.trim()}` : ''}`;
function propsOf(c) {
  const props = c.props.filter((p) => !/^(?:className|style|id|ref|key)$/.test(p.name));
  return `${props.slice(0, MOST_PROPS).map(propWords).join(', ')}${props.length > MOST_PROPS ? ` and ${props.length - MOST_PROPS} more` : ''}`;
}

function lineOf({ entry, hint, places }, names) {
  const c = entry.component;
  const few = (list, most) => `${list.slice(0, most).join(', ')}${list.length > most ? ', ...' : ''}`;
  const full = hint === BLOCK || hint === ORDER[0];
  const parts = (c.parts ?? []).map((p) => flipbookPartName(c.name, p));
  return [
    `${c.name}: ${c.file}, ${places} ${places === 1 ? 'place' : 'places'}`,
    ...(entry.needsStandIn ? ['not React, needs a stand-in'] : []),
    ...(entry.passedOver ? ['left out'] : []),
    ...(full && parts.length ? [`with ${few(parts, 6)}`] : []),
    ...(full && c.uses.length ? [`built from ${few(c.uses.map((id) => nameOf(id, names)), 4)}`] : []),
    ...(c.knows?.length ? [`uses the app's ${few(c.knows, full ? 4 : 2)}`] : []),
    ...(full && c.props.length ? [`props ${propsOf(c)}`] : []),
  ].join('; ');
}

const MOST_TEXT = 11000;

export function candidateList(now, from = 0) {
  const names = new Map(now.scan.components.map((c) => [c.id, c.name]));
  const all = rankedCandidates(now);
  const start = Math.min(Math.max(0, Math.round(Number(from) || 0)), all.length);
  const groups = {};
  let size = 0;
  let at = start;
  for (; at < all.length; at += 1) {
    const line = lineOf(all[at], names);
    if (at > start && size + line.length > MOST_TEXT) break;
    size += line.length;
    (groups[all[at].hint] ??= []).push(line);
  }
  return {
    count: all.length,
    groups,
    ...(at < all.length ? { more: `${all.length - at} less likely ones are not listed here. Call this again with from: ${at} for them, before you add any.` } : {}),
  };
}

export function hasPicked({ entries }) {
  const own = entries.filter((e) => e.kind === 'component' || e.kind === 'shell');
  const settled = own.filter((e) => e.item || (e.passedOver && !e.why)).length;
  return settled >= own.filter((e) => e.state === 'new').length;
}

export function leftOutList(now) {
  const picked = hasPicked(now);
  return rankedCandidates(now)
    .filter((c) => !c.entry.needsStandIn)
    .map(({ entry, hint, places }) => ({ id: entry.component.id, name: entry.component.name, file: entry.component.file, hint, places, fresh: picked && !entry.passedOver }));
}
