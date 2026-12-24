const RETIRED = new Set([
  'raw-color', 'raw-size', 'raw-duration', 'raw-motion', 'raw-z-index', 'raw-palette', 'raw-scale-step', 'inline-style',
  'outer-margin', 'viewport-query', 'no-reduced-motion', 'restyled-component', 'reimplemented-component',
  'unknown-prop', 'unknown-prop-value', 'spec-missing-prop', 'knob-description', 'repeated-use-case', 'british-spelling',
  'small-target', 'unnamed', 'dead-control', 'same-example', 'pushes', 'stretched', 'contrast',
]);

export const isCurrentFinding = (f) => typeof f?.rule === 'string' && f.rule !== '' && !RETIRED.has(f.rule);

export const currentFindings = (list) => (Array.isArray(list) ? list.filter(isCurrentFinding) : []);

export const ALL_BLANK = 'Nothing is drawn in any example or state';

export const drawsNothing = (f) => f?.rule === 'blank' && String(f.text || '').startsWith(ALL_BLANK);
