import { VARIANT_LETTERS } from '../store.js';

const ALIASES = [
  [/layout|structure|arrangement|composition/, 'layout'],
  [/densit|compact|spacing|roomy/, 'density'],
  [/emphasis|hierarchy|weight|focal/, 'emphasis'],
  [/colou?r/, 'color role'],
  [/shape|form|corner|radius|geometry/, 'shape language'],
  [/motion|animation|movement|transition/, 'motion'],
  [/type|typograph|scale|font/, 'type scale'],
];

export function readAxes(text) {
  const out = [];
  for (const piece of String(text || '').toLowerCase().split(/,|;|\band\b|\bthen\b|\+|\//)) {
    const hit = ALIASES.find(([re]) => re.test(piece));
    if (hit && !out.includes(hit[1])) out.push(hit[1]);
  }
  return out;
}

const LINE = /^[ \t]*(?:[-*•][ \t]*)?\**([1-6]?[A-Da-d])\**[ \t]*[:.)][ \t]*\**[ \t]*(\S.*)$/;
const LEADS = /[ \t]*\(?\b(?:leads? with|lead axis|differs in|axis|axes)[ \t]*:[ \t]*([^.()\n]+)\)?\.?[ \t]*$/i;

const plainIds = (count) => VARIANT_LETTERS.slice(0, Math.max(0, Number(count) || 0)).split('');
const idsOf = (ids) => (Array.isArray(ids) ? ids : plainIds(ids ?? VARIANT_LETTERS.length));

export function readPlan(text, ids = VARIANT_LETTERS.split('')) {
  const want = idsOf(ids);
  const numbered = want.some((id) => id.length > 1);
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const m = LINE.exec(line);
    if (!m) continue;
    const id = m[1].toLowerCase();
    if (numbered ? !want.includes(id) || out.some((p) => p.id === id) : id !== want[out.length]) continue;
    let rest = m[2].replace(/\*\*/g, '').trim();
    const lead = LEADS.exec(rest);
    const axes = lead ? readAxes(lead[1]) : [];
    if (lead) rest = rest.slice(0, lead.index).trim();
    const split = /^([^:.]{2,40}?)[:.][ \t]+(\S.*)$/.exec(rest);
    const name = split && split[1].split(/\s+/).length <= 5 ? split[1].trim() : '';
    const idea = (name ? split[2] : rest).trim().replace(/^./, (c) => c.toUpperCase());
    out.push({ id, name, idea: idea.slice(0, 240), axes });
  }
  return out.sort((a, b) => want.indexOf(a.id) - want.indexOf(b.id));
}

export function cleanPlan(plan, ids) {
  const want = idsOf(ids);
  if (Array.isArray(plan)) {
    return plan.slice(0, want.length).map((p, i) => ({ id: want[i], name: String(p?.name || '').slice(0, 40), idea: String(p?.idea || '').slice(0, 240), axes: Array.isArray(p?.axes) ? p.axes.map(String).slice(0, 3) : [] }));
  }
  if (typeof plan === 'string' && plan.trim()) return readPlan(plan, want).slice(0, want.length);
  return [];
}
