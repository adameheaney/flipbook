import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { onceEach, stampOf } from '../fileStamp.js';
import { plainSource } from './source.js';

const STOP = new Set('a an the of to in on at for from with without by and or but is are was were be been being it its this that these those there here i me my we our you your they them their he she his her who whom which what when where why how can could should would will shall may might must do does did done have has had not no so if then than as into onto about over under up down out off again just only very really some any each every all both more most other such own same too also one two get got let lets make makes made show shows showing shown see sees seeing look looks put puts need needs want wants give gives add thing things something someone somebody anyone people person using use used way like next'.split(' '));

const SAME = [
  'dialog modal popup popover lightbox overlay window confirm confirmation prompt',
  'drawer sheet sidebar panel slideover tray',
  'button cta action press click',
  'input field textfield textbox box type entry enter',
  'select dropdown combobox picker choose choice option pick',
  'switch toggle onoff checkbox tick',
  'table grid list rows spreadsheet datatable',
  'card tile box panel',
  'badge pill chip tag label status marker flag',
  'alert banner notice warning message callout notification toast flash',
  'spinner loader loading skeleton progress wait waiting busy placeholder',
  'empty nothing none blank zero noresults',
  'avatar photo picture face initials portrait headshot',
  'nav navigation menu sidebar links navbar',
  'header top topbar heading title masthead',
  'footer bottom',
  'tabs tab switcher sections',
  'price cost money amount currency total fee charge pay paid pounds dollars',
  'payment pay billing invoice bill receipt checkout card copay owed owe balance',
  'date day calendar when schedule datepicker',
  'time hour clock slot minutes',
  'appointment booking visit reserve reservation book session',
  'search find lookup filter query',
  'delete remove discard trash cancel destroy erase',
  'edit change update modify rename',
  'save submit confirm send',
  'stats stat metric number figure kpi total count summary tile',
  'chart graph trend sparkline plot bars line',
  'rating stars review score feedback',
  'user person customer client patient member staff account profile contact',
  'patient sick',
  'staff team employee doctor clinician nurse practitioner provider colleague worker',
  'image photo picture thumbnail',
  'stepper steps wizard progress timeline stage journey',
  'timeline history log activity feed events recent',
  'quantity amount count number howmany stepper increment',
  'cart basket bag',
  'stock inventory supply supplies availability available left level reorder',
  'address location place where shipping deliver delivery',
  'note notes comment remark memo',
  'discount offer promo coupon sale deal',
  'open closed hours opening',
  'prescription rx medicine medication drug dose pills tablet',
  'allergy allergies allergic reaction',
  'absent missed noshow turnup attend attendance',
  'late overdue due behind deadline expired',
  'message chat conversation thread inbox text sms reply',
  'upload attach file document attachment',
  'print printed printable',
  'form questionnaire',
  'settings preferences options configuration',
  'signature sign agree consent',
  'phone call telephone number',
  'help hint tooltip explain explanation info information',
  'divider separator line rule',
  'accordion collapse expand collapsible foldout disclosure',
  'pagination pager pages paging',
  'breadcrumb trail path',
  'login signin password',
  'insurance cover coverage insurer policy',
  'bed ward room occupancy',
  'queue waiting line waitlist',
  'urgent priority critical emergency severity triage',
  'lab test result results sample',
  'vitals pulse temperature pressure heart',
  'gap spacing stack layout row column',
];
const PHRASES = [
  [/pop[- ]?ups?/g, 'popup'],
  [/drop[- ]?downs?/g, 'dropdown'],
  [/are you sure|double[- ]check/g, 'confirm'],
  [/how many|plus and minus/g, 'quantity stepper'],
  [/how much|what .{0,20}costs?/g, 'price'],
  [/on (?:or|and) off|flip .{0,30} on/g, 'toggle'],
  [/(?:runs?|run|sold|selling) out|out of stock/g, 'stock'],
  [/look(?:ing)? (?:for|up)/g, 'search'],
  [/sign(?:ing)?[- ]up/g, 'signup register'],
  [/log(?:ging)?[- ]in|sign(?:ing)?[- ]in/g, 'login'],
  [/(?:didn.?t|not|never) (?:turn|show)(?:ed|ing)? up|no[- ]shows?/g, 'noshow'],
  [/e-?mails?/g, 'email'],
  [/calls?(?:ing)? off/g, 'cancel'],
  [/next (?:batch|page|set)/g, 'pagination'],
  [/check[- ]?box(?:es)?/g, 'checkbox'],
  [/side panel|slides? (?:out|in)/g, 'drawer'],
  [/out of (?:five|5|ten|10)/g, 'rating'],
];
const plainAsk = (text) => PHRASES.reduce((t, [re, to]) => t.replace(re, (m) => `${m} ${to} `), String(text).toLowerCase());
const WHOLE_PAGE = /(?:Page|Screen|View|App)$/;

const GROUPS = new Map();
SAME.forEach((line, i) => {
  for (const w of line.split(' ')) (GROUPS.get(stem(w)) ?? GROUPS.set(stem(w), new Set()).get(stem(w))).add(i);
});

export function stem(word) {
  let w = word;
  if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && /(?:ss|x|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !/(?:ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  if (w.length > 4 && /([bdgklmnprt])\1$/.test(w)) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

const wordsOf = (text) =>
  String(text ?? '')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .replace(/n['’]t\b/g, 'nt')
    .replace(/['’]s\b/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);

const READS_AS_TEXT = /^[A-Z][a-z]|[a-z,.] [a-z]/i;
const CODE_MARK = /[\/{}<>=]|^[a-z][\w-]*$/;
function textIn(program, name, comments, source) {
  const seen = [];
  const attrs = [];
  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      n.forEach(visit);
      return;
    }
    if (/^TS/.test(n.type ?? '') && !/Expression$/.test(n.type)) return;
    if (n.type === 'JSXText') seen.push(n.value);
    else if (n.type === 'JSXAttribute') {
      if (/^(?:className|class|style|key|id|href|src|type|data-|d|viewBox|fill|stroke)/.test(n.name.name ?? '')) return;
      if (typeof n.value?.value === 'string') attrs.push(n.value.value);
    } else if (n.type === 'JSXOpeningElement') attrs.push(n.name.name ?? '');
    else if (n.type === 'Literal' && typeof n.value === 'string' && READS_AS_TEXT.test(n.value) && !CODE_MARK.test(n.value) && n.value.length < 80) seen.push(n.value);
    else if (n.type === 'TemplateElement') seen.push(n.value.cooked ?? '');
    for (const k in n) if (k !== 'type' && k !== 'name' && n[k] && typeof n[k] === 'object') visit(n[k]);
  };
  const own = program.body.filter((s) => {
    const d = s.declaration ?? s;
    return d.id?.name === name || d.declarations?.some((v) => v.id.name === name);
  });
  const nodes = own.length ? own : program.body.filter((s) => s.type !== 'ImportDeclaration');
  nodes.forEach(visit);
  const start = nodes[0]?.start ?? 0;
  const before = [];
  let next = start;
  for (let i = comments.length - 1; i >= 0; i -= 1) {
    if (comments[i].end > next) continue;
    if (next - comments[i].end > 200 || source.slice(comments[i].end, next).trim()) break;
    before.unshift(comments[i].value);
    next = comments[i].start;
  }
  return { shown: seen.join(' '), attrs: attrs.join(' '), doc: before.join(' ').replace(/[*\s]+/g, ' ').trim() };
}

const WEIGHT = { name: 6, doc: 4, shown: 2.2, folder: 1.6, props: 1.8, values: 1.2, attrs: 0.7, parents: 0.8, about: 3 };

let saidBefore = new Map();
export function buildIndex(repo, scan, about = new Map()) {
  const said = new Map();
  const parents = new Map();
  for (const c of scan.components) for (const u of c.uses) (parents.get(u) ?? parents.set(u, []).get(u)).push(c.name);
  const read = new Map();
  const programOf = (file) => {
    if (!read.has(file)) {
      let got = null;
      try {
        const { text } = plainSource(file, fs.readFileSync(path.join(repo, file), 'utf8'));
        const { program, comments } = parseSync(file, text, /\.[cm]?js$/.test(file) ? { lang: 'jsx' } : undefined);
        got = { program, comments, text };
      } catch {
        got = null;
      }
      read.set(file, got);
    }
    return read.get(file);
  };
  const stampAt = onceEach();
  const saidBy = (c) => {
    const at = path.join(repo, c.file);
    const name = c.exportName === 'default' ? c.name : c.exportName;
    const key = `${at}\n${name}`;
    const stamp = stampAt(at, () => stampOf(at));
    const had = saidBefore.get(key);
    const from = had?.stamp === stamp ? null : programOf(c.file);
    const text = had?.stamp === stamp ? had.text : from ? textIn(from.program, name, from.comments, from.text) : { shown: '', attrs: '', doc: '' };
    said.set(key, { stamp, text });
    return text;
  };
  const docs = scan.components.map((c) => {
    const text = c.other ? { shown: c.shown, attrs: '', doc: '' } : saidBy(c);
    const fields = {
      name: [c.name, c.exportName === 'default' ? '' : c.exportName, ...(c.parts ?? []).map((p) => p.name)].join(' '),
      doc: text.doc,
      shown: text.shown,
      attrs: text.attrs,
      folder: c.file.replace(/\.[^.]+$/, '').replaceAll('/', ' '),
      props: c.props.map((p) => p.name).join(' '),
      values: c.props.map((p) => (/['"]/.test(p.type) ? p.type : '')).join(' '),
      parents: (parents.get(c.id) ?? []).join(' '),
      about: about.get(c.id) ?? '',
    };
    const weights = new Map();
    let length = 0;
    for (const [field, value] of Object.entries(fields)) {
      const words = wordsOf(value);
      const counts = new Map();
      for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
      for (const [w, n] of counts) weights.set(w, (weights.get(w) ?? 0) + WEIGHT[field] * (1 + Math.log(n)));
      if (field !== 'folder') length += Math.min(words.length, 60);
    }
    return { component: c, doc: text.doc, shown: text.shown, weights, length };
  });
  const seenIn = new Map();
  for (const d of docs) for (const w of d.weights.keys()) seenIn.set(w, (seenIn.get(w) ?? 0) + 1);
  saidBefore = said;
  const average = docs.reduce((n, d) => n + d.length, 0) / (docs.length || 1);
  return { docs, seenIn, average, size: docs.length };
}

const pairs = (w) => new Set(Array.from({ length: Math.max(0, w.length - 1) }, (_, i) => w.slice(i, i + 2)));
function alike(a, b) {
  if (Math.min(a.length, b.length) < 4) return 0;
  if (a.startsWith(b) || b.startsWith(a)) return 0.75;
  const x = pairs(a);
  const y = pairs(b);
  let same = 0;
  for (const p of x) if (y.has(p)) same += 1;
  const score = (2 * same) / (x.size + y.size);
  return score > 0.72 ? score * 0.7 : 0;
}

export function searchIndex(index, query, limit = 8) {
  const asked = [...new Set(wordsOf(plainAsk(query)))];
  const rare = (w) => Math.log(1 + (index.size - (index.seenIn.get(w) ?? 0) + 0.5) / ((index.seenIn.get(w) ?? 0) + 0.5));
  const reach = asked.map((word) => {
    const out = new Map([[word, 1]]);
    for (const g of GROUPS.get(word) ?? []) for (const w of SAME[g].split(' ')) if (!out.has(stem(w))) out.set(stem(w), 0.45);
    for (const w of index.seenIn.keys()) {
      const close = out.has(w) ? 0 : alike(word, w);
      if (close) out.set(w, close * 0.8);
    }
    return out;
  });
  const scored = index.docs.map((d) => {
    let score = 0;
    let matched = 0;
    for (const words of reach) {
      let best = 0;
      for (const [w, share] of words) {
        const weight = d.weights.get(w);
        if (!weight) continue;
        const norm = weight / (weight + 1.4 * (0.55 + (0.45 * d.length) / (index.average || 1)));
        best = Math.max(best, share * rare(w) * norm * (1 + Math.log(1 + weight) / 3));
      }
      score += best;
      if (best) matched += 1;
    }
    const all = matched / (reach.length || 1);
    return { component: d.component, doc: d.doc, shown: d.shown, score: score * (0.6 + 0.4 * all) * (WHOLE_PAGE.test(d.component.name) ? 0.6 : 1) * (1 + Math.min(0.12, Math.log(1 + d.component.usage) / 25)) };
  });
  return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.component.name.localeCompare(b.component.name)).slice(0, limit);
}
