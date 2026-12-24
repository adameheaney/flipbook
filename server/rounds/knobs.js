export function knobCss(knob, value) {
  const unit = knob.unit && /^(%|[a-z]{1,5})$/i.test(knob.unit) && !/^(x|times)$/i.test(knob.unit) ? knob.unit : '';
  const text = typeof value === 'number' ? `${value}${unit}` : String(value);
  return /[;{}]/.test(text) || !text.trim() ? null : text;
}

export function knobWords(knob, value) {
  if (typeof value === 'number') return `${value}${knob?.unit || ''}`;
  const option = (Array.isArray(knob?.options) ? knob.options : []).find((o) => o && o.value === value);
  if (option?.label) return String(option.label);
  return String(value).replace(/var\(\s*--([\w-]+)[^)]*\)/g, (_, name) => name.replace(/-/g, ' ')).trim();
}

export function acceptedKnob(knob, value) {
  if (knob.type === 'select') return (knob.options || []).some((o) => o && o.value === value) ? value : undefined;
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(n)) return undefined;
  if (typeof knob.min === 'number' && n < knob.min) return undefined;
  if (typeof knob.max === 'number' && n > knob.max) return undefined;
  return n;
}

export function knobRefusal(knob, value) {
  if (value === undefined || value === knob.default || acceptedKnob(knob, value) !== undefined) return '';
  const takes = knob.type === 'select' ? `one of ${(knob.options || []).map((o) => o?.value).join(', ')}` : [typeof knob.min === 'number' ? `at least ${knob.min}` : 'a number', typeof knob.max === 'number' ? `at most ${knob.max}` : ''].filter(Boolean).join(' and ');
  return `The knob ${knob.id} takes ${takes}, not ${JSON.stringify(value)}.`;
}

export function setKnob(files, knob, value) {
  const css = knobCss(knob, value);
  if (css === null) return null;
  const declaration = new RegExp(`(--knob-${knob.id}\\s*:\\s*)[^;}]+`);
  const file = Object.keys(files).find((f) => f.endsWith('.css') && declaration.test(files[f]));
  if (!file) return null;
  files[file] = files[file].replace(declaration, (_, lead) => `${lead}${css}`);
  knob.default = value;
  return file;
}
