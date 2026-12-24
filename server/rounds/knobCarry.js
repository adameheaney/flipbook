import { knobCss, knobWords, setKnob } from './knobs.js';

const MAX_KNOBS = 16;
const KNOB_ID = /^[\w-]{1,48}$/;

export function cleanKnobValues(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return undefined;
  const out = {};
  for (const [id, value] of Object.entries(values)) {
    if (Object.keys(out).length >= MAX_KNOBS || !KNOB_ID.test(id)) continue;
    if (typeof value === 'number' && Number.isFinite(value)) out[id] = value;
    else if (typeof value === 'string' && value.trim() && value.length <= 120 && !/[;{}]/.test(value)) out[id] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

export function cleanPick(pick) {
  if (!pick || typeof pick !== 'object') return pick;
  const { knobs, ...rest } = pick;
  const clean = cleanKnobValues(knobs);
  return clean ? { ...rest, knobs: clean } : rest;
}

const knobsOf = (spec) => (Array.isArray(spec?.knobs) ? spec.knobs.filter((k) => k && typeof k.id === 'string' && KNOB_ID.test(k.id)) : []);

export function tunedKnobs(pick, pickedSpec) {
  const values = cleanKnobValues(pick?.knobs);
  if (!values) return [];
  const out = [];
  for (const knob of knobsOf(pickedSpec)) {
    if (!(knob.id in values)) continue;
    const to = values[knob.id];
    if (to === knob.default) continue;
    if (knob.type === 'select' && !(knob.options || []).some((o) => o && o.value === to)) continue;
    if (knob.type !== 'select' && typeof to !== 'number') continue;
    if (knobCss(knob, to) === null) continue;
    out.push({ id: knob.id, label: knob.label || knob.id, from: knob.default, to, knob });
  }
  return out;
}

export function tunedPromptLines(tuned) {
  if (!tuned.length) return '';
  const list = tuned.map((t) => `- ${t.label} (--knob-${t.id}): ${knobWords(t.knob, t.to)}${t.from !== undefined ? `, from its default of ${knobWords(t.knob, t.from)}` : ''}`).join('\n');
  return `The person tuned its knobs on the canvas before picking it. These values are where the new design starts: keep each of these knobs (same id) and make the tuned value its default, in the CSS declaration and in spec.json. Change one only when the note asks for it or the change needs it, and then say in NOTES which one and why.\n${list}\n`;
}

export function carryKnobs(files, spec, tunedList) {
  const outFiles = { ...files };
  const knobs = knobsOf(spec).map((k) => ({ ...k }));
  const kept = [];
  const changed = [];
  const dropped = [];
  const seen = new Set();
  for (const t of tunedList) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    const knob = knobs.find((k) => k.id === t.id);
    if (!knob) {
      dropped.push(t.label);
      continue;
    }
    if (knob.default === t.to) {
      kept.push(`${knob.label || knob.id} ${knobWords(knob, t.to)}`);
      continue;
    }
    if (knob.default !== undefined && knob.default !== t.from) {
      changed.push(`${knob.label || knob.id} is ${knobWords(knob, knob.default)} (you tuned it to ${knobWords(t.knob, t.to)})`);
      continue;
    }
    const fits = knob.type === 'select' ? (knob.options || []).some((o) => o && o.value === t.to) : typeof t.to === 'number' && !(typeof knob.min === 'number' && t.to < knob.min) && !(typeof knob.max === 'number' && t.to > knob.max);
    if (!fits || !setKnob(outFiles, knob, t.to)) {
      changed.push(`${knob.label || knob.id} is ${knobWords(knob, knob.default)} (you tuned it to ${knobWords(t.knob, t.to)}; that value could not be carried over)`);
      continue;
    }
    kept.push(`${knob.label || knob.id} ${knobWords(knob, t.to)}`);
  }
  return { files: outFiles, spec: knobs.length ? { ...spec, knobs } : spec, kept, changed, dropped };
}

export function carryNote({ kept, changed, dropped }) {
  const lines = [];
  if (kept.length) lines.push(`Started from your tuning: ${kept.join(', ')}.`);
  if (changed.length) lines.push(`Changed from your tuning: ${changed.join('; ')}.`);
  if (dropped.length) lines.push(`No longer a knob: ${dropped.join(', ')}.`);
  return lines.join('\n');
}
