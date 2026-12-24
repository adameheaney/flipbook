export const EXAMPLE_KINDS = ['use', 'edge'];

export const CONTRACT_FIELDS = ['when', 'notFor', 'wording'];

export const EDGE_WORDS = /\b(long|longer|longest|overflows?|overflowing|truncat\w*|extreme|stress|huge|very (large|long|wide|tall|big))\b/i;

const words = (s) => String(s || '').replace(/[-_]+/g, ' ');

export function exampleKind(e) {
  if (!e || typeof e !== 'object') return 'use';
  if (EXAMPLE_KINDS.includes(e.kind)) return e.kind;
  return EDGE_WORDS.test(`${words(e.id)} ${e.label || ''}`) ? 'edge' : 'use';
}

const text = (v, max = 400) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

export function cleanExample(e) {
  const out = { ...e, props: e.props && typeof e.props === 'object' && !Array.isArray(e.props) ? e.props : {} };
  if (!EXAMPLE_KINDS.includes(out.kind)) delete out.kind;
  for (const f of CONTRACT_FIELDS) {
    const t = text(out[f]);
    if (t) out[f] = t;
    else delete out[f];
  }
  return out;
}

export function cleanCells(cells, spec) {
  if (!Array.isArray(cells)) return [];
  const known = new Set([...(Array.isArray(spec?.examples) ? spec.examples : []), ...(Array.isArray(spec?.states) ? spec.states : [])].filter((x) => x && typeof x.id === 'string').map((x) => x.id));
  return [...new Set(cells.filter((c) => typeof c === 'string' && known.has(c)))].slice(0, 12);
}
