import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { FLAVORS, FLAVOR_GROUPS } from './flavorData.js';
import { LIBRARIES, LIBRARY_KINDS } from './libraryData.js';
import { REFERENCES, REFERENCE_GROUPS } from './referenceData.js';
import { PATTERNS, PATTERN_USES } from './patternData.js';
import { SITES, SITE_NEEDS } from './siteData.js';
import { isDecisionRound, letterOf } from '../rounds/decisions.js';
import { PROJECT } from '../packagePaths.js';

export const MAX_FLAVORS = 3;
const MAX_OWN = 40;

const TYPES = {
  flavor: { file: 'flavors.json', key: 'flavors', prefix: 'y', noun: 'flavor', plural: 'flavors' },
  library: { file: 'libraries.json', key: 'libraries', prefix: 'yl', noun: 'library', plural: 'libraries' },
  reference: { file: 'references.json', key: 'references', prefix: 'yr', noun: 'reference', plural: 'references' },
  pattern: { file: 'patterns.json', key: 'patterns', prefix: 'yp', noun: 'pattern', plural: 'patterns' },
};
const typeOf = (type) => {
  const t = Object.hasOwn(TYPES, type || 'flavor') ? TYPES[type || 'flavor'] : null;
  if (!t) throw new S.HttpError(400, 'A type is "flavor", "library", "reference" or "pattern".');
  return t;
};

const typed = (list, type) => list.map((e) => ({ ...e, type }));
const BUILT_IN = { flavor: typed(FLAVORS, 'flavor'), library: typed(LIBRARIES, 'library'), reference: typed(REFERENCES, 'reference'), pattern: typed(PATTERNS, 'pattern') };
const BUILT_IN_IDS = new Set([...FLAVORS, ...LIBRARIES, ...REFERENCES, ...PATTERNS].map((e) => e.id));
const PATTERN_IDS = new Set(PATTERNS.map((p) => p.id));

const publicDir = (name) => path.join(PROJECT, process.env.NODE_ENV === 'production' ? 'dist' : 'public', name);
const has = (dir, id) => fs.existsSync(path.join(publicDir(dir), `${id}.webp`));
const withPicture = (kind) => (e) => ({
  ...e,
  ...(has(`${kind}-pictures`, e.id) ? { image: `/${kind}-pictures/${e.id}.webp` } : {}),
  ...(has(`${kind}-logos`, e.id) ? { logo: `/${kind}-logos/${e.id}.webp` } : {}),
});
let pictured = null;
const builtInPictured = () => (pictured ||= { library: BUILT_IN.library.map(withPicture('library')), reference: BUILT_IN.reference.map(withPicture('reference')), site: SITES.map(withPicture('site')) });

const file = (type) => path.join(S.getRoot(), typeOf(type).file);
const words = (text) => String(text || '').trim().split(/\s+/).filter(Boolean);
const oneLine = (text, max) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, max);
const slug = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);

export function cleanLink(link) {
  const text = String(link || '').trim();
  if (!text) return '';
  try {
    const url = new URL(text);
    return /^https?:$/.test(url.protocol) && text.length <= 300 ? text : null;
  } catch {
    return null;
  }
}

export function readOwn(type = 'flavor') {
  const t = typeOf(type);
  const data = S.readJson(file(type), null);
  const list = Array.isArray(data?.[t.key]) ? data[t.key] : [];
  const seen = new Set(BUILT_IN_IDS);
  const out = [];
  for (const f of list) {
    if (!f || typeof f !== 'object' || typeof f.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(f.id) || seen.has(f.id)) continue;
    if (type !== 'flavor' && !f.id.startsWith(`${t.prefix}-`)) continue;
    const name = oneLine(f.name, 40);
    const guidance = String(f.guidance || '').trim().slice(0, 2000);
    if (!name || !guidance) continue;
    seen.add(f.id);
    const link = type === 'flavor' ? null : cleanLink(f.link) || '';
    out.push({ id: f.id, name, group: 'Yours', line: oneLine(f.line, 140) || oneLine(guidance, 90), guidance, ...(link === null ? {} : { link }), own: true, type });
    if (out.length >= MAX_OWN) break;
  }
  return out;
}

function writeOwn(type, list) {
  const t = typeOf(type);
  S.writeJson(file(type), { [t.key]: list.map(({ id, name, line, guidance, link }) => (type === 'flavor' ? { id, name, line, guidance } : { id, name, link: link || '', line, guidance })) });
}

export const allDirections = () => [...BUILT_IN.flavor, ...readOwn('flavor'), ...BUILT_IN.library, ...readOwn('library'), ...BUILT_IN.reference, ...readOwn('reference'), ...BUILT_IN.pattern, ...readOwn('pattern')];

export function saveOwn(type = 'flavor', { id, name, line, guidance, link } = {}) {
  const t = typeOf(type);
  const A = t.noun === 'library' ? 'A library' : `A ${t.noun}`;
  const cleanName = oneLine(name, 40);
  const text = String(guidance || '').trim();
  if (!cleanName) throw new S.HttpError(400, `${A} needs a name.`);
  if (words(text).length < 3) throw new S.HttpError(400, `Say what the ${t.noun} means in a sentence or more.`);
  if (text.length > 2000) throw new S.HttpError(400, 'Keep the guidance under 2,000 characters: it is sent with every request that uses it.');
  const cleanedLink = type === 'flavor' ? '' : cleanLink(link);
  if (cleanedLink === null) throw new S.HttpError(400, 'A link starts with http:// or https://, and is under 300 characters.');
  S.assertParses(file(type));
  const own = readOwn(type);
  const all = allDirections();
  const at = id ? own.findIndex((f) => f.id === id) : -1;
  if (id && at < 0) throw new S.HttpError(404, `That ${t.noun} is not in this workspace.`);
  const clash = all.find((f) => f.id !== id && f.name.toLowerCase() === cleanName.toLowerCase());
  if (clash) throw new S.HttpError(400, `There is already a ${TYPES[clash.type || 'flavor'].noun} named ${clash.name}.`);
  if (at < 0 && own.length >= MAX_OWN) throw new S.HttpError(400, `A workspace keeps at most ${MAX_OWN} ${t.plural} of its own.`);
  let newId = id;
  if (!newId) {
    const base = `${t.prefix}-${slug(cleanName) || t.noun}`;
    newId = base;
    for (let n = 2; all.some((f) => f.id === newId); n++) newId = `${base}-${n}`;
  }
  const saved = { id: newId, name: cleanName, line: oneLine(line, 140), guidance: text, link: cleanedLink };
  if (at < 0) own.push(saved);
  else own[at] = saved;
  writeOwn(type, own);
  return readOwn(type).find((f) => f.id === newId);
}

export function removeOwn(type = 'flavor', id) {
  const t = typeOf(type);
  const own = readOwn(type);
  if (!own.some((f) => f.id === id)) throw new S.HttpError(404, `That ${t.noun} is not in this workspace.`);
  const rest = own.filter((f) => f.id !== id);
  if (rest.length) writeOwn(type, rest);
  else {
    fs.rmSync(file(type), { force: true });
    S.forget(file(type));
  }
  return { ok: true };
}


export const flavorCatalog = () => ({
  groups: FLAVOR_GROUPS,
  flavors: BUILT_IN.flavor,
  own: readOwn('flavor'),
  libraries: { kinds: LIBRARY_KINDS, list: builtInPictured().library, own: readOwn('library') },
  references: { groups: REFERENCE_GROUPS, list: builtInPictured().reference, own: readOwn('reference') },
  patterns: { uses: PATTERN_USES, list: BUILT_IN.pattern, own: readOwn('pattern') },
  sites: { needs: SITE_NEEDS, list: builtInPictured().site },
  max: MAX_FLAVORS,
});

const loose = (text) => String(text || '').toLowerCase().replace(/\b(ui|design|system|style|the|app|kit)\b/g, ' ').replace(/[^a-z0-9]+/g, '');

export function findDirection(given, known = allDirections(), type = 'flavor') {
  const want = String((given && typeof given === 'object' ? given.id : given) ?? '').trim().toLowerCase();
  if (!want) return null;
  const exact = known.find((f) => f.id === want) || known.find((f) => f.name.toLowerCase() === want) || known.find((f) => f.id === slug(want));
  if (exact) return exact;
  const w = loose(want);
  if (w.length < 3) return null;
  const one = (hits) => {
    if (hits.length === 1) return hits[0];
    const prefer = hits.filter((f) => (f.type === 'pattern') === (type === 'pattern'));
    return type !== undefined && prefer.length === 1 ? prefer[0] : null;
  };
  return one(known.filter((f) => loose(f.name) === w || loose(f.id) === w)) || (w.length >= 4 ? one(known.filter((f) => loose(f.name).startsWith(w))) : null);
}

export function cleanFlavors(given, known = allDirections()) {
  const list = Array.isArray(given) ? given : typeof given === 'string' ? given.split(',') : [];
  const out = [];
  for (const item of list) {
    const hit = findDirection(item, known);
    if (hit && !out.includes(hit.id)) out.push(hit.id);
    if (out.length >= MAX_FLAVORS) break;
  }
  return out;
}

export const recordFlavors = (given) => {
  const known = allDirections();
  return cleanFlavors(given, known).map((id) => {
    const f = known.find((x) => x.id === id);
    return { id, name: f.name, ...(f.type && f.type !== 'flavor' ? { type: f.type } : {}) };
  });
};

export function isPattern(id, known) {
  const hit = known?.find((f) => f.id === id);
  if (hit) return hit.type === 'pattern';
  return PATTERN_IDS.has(id) || String(id).startsWith(`${TYPES.pattern.prefix}-`);
}

function splitKinds(ids, known) {
  const list = [...new Set((ids || []).filter(Boolean))];
  return { looks: list.filter((id) => !isPattern(id, known)), patterns: list.filter((id) => isPattern(id, known)) };
}

export function variantCount(ids, known) {
  const { looks, patterns } = splitKinds(ids, known);
  return Math.max(looks.length, patterns.length);
}

function spreadOne(list, n) {
  if (!list.length) return Array.from({ length: n }, () => []);
  if (list.length === 1) return Array.from({ length: n }, () => [list[0]]);
  if (n >= list.length) return Array.from({ length: n }, (_, i) => [list[i % list.length]]);
  return Array.from({ length: n }, (_, i) => (i < n - 1 ? [list[i]] : list.slice(i)));
}

export function spreadFlavors(ids, count, known) {
  const { looks, patterns } = splitKinds(ids, known);
  const n = Math.max(1, Math.min(S.VARIANT_LETTERS.length, Number(count) || 1));
  const motion = spreadOne(patterns, n);
  return spreadOne(looks, n).map((s, i) => [...s, ...motion[i]]);
}

export function variantFlavors(run, variantId) {
  const flavors = run?.flavors || [];
  if (!flavors.length) return [];
  const decided = isDecisionRound(run);
  const count = decided ? Math.max(1, ...run.decisions.map((d) => d.options?.length || 0)) : Math.max(run.planned || 0, run.variants?.length || 0, 1);
  const at = S.VARIANT_LETTERS.indexOf(decided ? letterOf(variantId) : String(variantId || '').toLowerCase());
  const known = flavors.map((f) => ({ ...f, type: f.type || 'flavor' }));
  const ids = spreadFlavors(flavors.map((f) => f.id), count, known)[Math.max(0, at)] || [];
  return ids.map((id) => flavors.find((f) => f.id === id)).filter(Boolean);
}

export function flavorsOfPicks(picks, getRun) {
  const out = [];
  for (const p of picks || []) {
    let run = null;
    try {
      run = getRun(p.runId);
    } catch {
      continue;
    }
    for (const f of variantFlavors(run, p.variant)) if (!out.includes(f.id)) out.push(f.id);
  }
  return out.slice(0, MAX_FLAVORS);
}

const rules = (noun, bare) => `The ${noun} works inside the ${bare ? '' : 'tokens and '}standards and steers only what the request left open. ${bare ? 'The workspace has no tokens, so write the values it wants as plain CSS.' : 'When it wants a value the tokens lack, use the closest token.'} The rendered checks still apply: where its usual look would fail one, keep the look and fix the failure.`;

const rebuildRules = (bare) => `Rebuild a library or reference ${bare ? 'yourself' : "in the workspace's tokens"}; never install or import it. Borrow an app's patterns, never its logo, name or typeface. Its links are design reference only.`;

const motionRules = (bare) => `Build the motion with motion/react${bare ? '' : ' and the motion tokens'}, with a fade or an instant change under reduced motion. On a scene in an app shell, it applies only to what the scene owns: the shell has the navigation. The checks cannot see motion: the NOTES line says how it plays.`;

const MODES = { anatomy: 'follow its anatomy', look: 'take its look', both: 'follow its anatomy and take its look' };
const HEADINGS = { flavor: 'Flavor', library: 'Library', reference: 'Reference', pattern: 'Pattern' };
const typeName = (f) => f.type || 'flavor';
const title = (f) => f.name;
const label = (f) => (typeName(f) === 'flavor' || typeName(f) === 'pattern' ? f.name : `${f.name} (${f.type})`);

export const linksOf = (e) => [...(e.link ? [{ title: e.own ? 'The person\'s link' : 'Home page', url: e.link }] : []), ...(e.refs || [])];

function guidanceOf(f) {
  if (typeName(f) === 'flavor') return `### ${title(f)}\n${f.guidance}`;
  const mode = MODES[f.mode] ? `: ${MODES[f.mode]}` : '';
  const links = linksOf(f);
  return `### ${f.name} (${f.type}${mode})\n${f.guidance}${links.length ? `\nRead more: ${links.map((r) => `${r.title} (${r.url})`).join('; ')}` : ''}`;
}

const ATTACHED = {
  flavor: 'a flavor to this request: a design direction to follow.',
  library: 'a UI library to this request: rebuild what it brings.',
  reference: 'a reference to this request: a design system or a well-known app whose design language to borrow.',
  pattern: 'a motion pattern to this request: how a surface arrives and how the page reacts.',
};


export function flavorSection({ flavors, count = 0, known = allDirections(), perDecision = false, bare = S.hasNoTokens() } = {}) {
  const ids = cleanFlavors((flavors || []).map((f) => (typeof f === 'string' ? f : f?.id)), known);
  const list = ids.map((id) => known.find((f) => f.id === id));
  if (!list.length) return '';
  const onlyFlavors = list.every((f) => typeName(f) === 'flavor');
  const looks = list.filter((f) => typeName(f) !== 'pattern');
  const patterns = list.filter((f) => typeName(f) === 'pattern');
  const noun = onlyFlavors ? 'flavor' : 'direction';
  const rulesText = (use) => [
    rules(noun, bare),
    ...(use.some((f) => typeName(f) === 'library' || typeName(f) === 'reference') ? [rebuildRules(bare)] : []),
    ...(use.some((f) => typeName(f) === 'pattern') ? [motionRules(bare)] : []),
  ].join('\n\n');
  const guidance = (use) => use.map(guidanceOf).join('\n\n');
  const L = (i) => S.VARIANT_LETTERS[i].toUpperCase();
  const many = count !== 1;
  if (list.length === 1) {
    const f = list[0];
    return `## ${HEADINGS[typeName(f)]}: ${title(f)}\nThe person attached ${ATTACHED[typeName(f)]} ${
      many ? 'Every variant follows it, and they differ within it.' : 'Follow it.'
    }\n\n${rulesText(list)}\n\n${guidance(list)}`;
  }
  if (looks.length === 1 && patterns.length === 1) {
    const [look, motion] = [looks[0], patterns[0]];
    const both = `${title(look)} sets the look, and ${title(motion)} how things move and how the page reacts.`;
    return `## Directions: ${title(look)} with ${title(motion)}\nThe person attached ${ATTACHED[typeName(look)]} They also attached ${ATTACHED.pattern} ${
      many ? `Every variant follows both: ${both}` : `Follow both: ${both}`
    }\n\n${rulesText(list)}\n\n${guidance(list)}`;
  }
  const n = count || variantCount(ids, known);
  const spread = spreadFlavors(ids, n, known);
  const name = (id) => label(known.find((f) => f.id === id));
  const of = (i) => spread[Math.min(i, spread.length - 1)].map(name).join(' with ');
  const mixed = looks.length > 0 && patterns.length > 0;
  let how;
  if (n === 1) {
    const combine = (group) => (group.length > 1 ? `${group.map(label).join(', ')}. ${label(group[0])} leads; take from the others only what fits it.` : `${label(group[0])}.`);
    how = !patterns.length
      ? `One variant that combines them: ${combine(list)}`
      : `One variant. ${looks.length ? `Its look: ${combine(looks)} ` : ''}Its motion: ${patterns.length > 1 ? `${combine(patterns)}` : `${label(patterns[0])}, applied in full.`}`;
  } else {
    how = `${spread.map((_, i) => (perDecision ? `Option ${L(i)} of each decision (1${L(i)}, 2${L(i)}...): ${of(i)}.` : `Variant ${L(i)}: ${of(i)}.`)).join('\n')}${count ? '' : `\nSo write exactly ${n} variants${mixed ? '' : `, one per ${patterns.length ? 'pattern' : noun}`}, unless the person named another number.`}`;
  }
  const kindOf = (id) => (isPattern(id, known) ? 'pattern' : 'look');
  const combined = n > 1 && spread.some((s) => ['look', 'pattern'].some((k) => s.filter((id) => kindOf(id) === k).length > 1)) ? ` Where a variant has two ${noun}s of one kind, the first leads and the second colors it.` : '';
  const again = (looks.length > 1 && n > looks.length) || (patterns.length > 1 && n > patterns.length) ? ` A ${noun} that comes round a second time gets a clearly different design within it.` : '';
  const heading = onlyFlavors ? 'Flavors' : patterns.length === list.length ? 'Patterns' : 'Directions';
  const what = onlyFlavors ? `${list.length} flavors` : patterns.length === list.length ? `${list.length} motion patterns` : mixed ? `${list.length} directions (looks from flavors, libraries or references, and motion patterns)` : `${list.length} directions (flavors, libraries or references)`;
  const thumbnail = looks.length ? `, and let its ${noun} show at thumbnail size` : '';
  return `## ${heading}\nThe person attached ${what}, spread over the variants:\n${how}\nName each variant after what it is${thumbnail}.${combined}${again}\n\n${rulesText(list)}\n\n${guidance(list)}`;
}
