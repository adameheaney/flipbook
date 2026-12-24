const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const round2 = (n) => Math.round(n * 100) / 100;

function tone([r, g, b]) {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const light = (max + min) / 2;
  const chroma = max - min;
  let hue = 0;
  if (chroma > 0) {
    const [R, G, B] = [r / 255, g / 255, b / 255];
    hue = max === R ? ((G - B) / chroma + 6) % 6 : max === G ? (B - R) / chroma + 2 : (R - G) / chroma + 4;
  }
  return { light, chroma, hue: Math.floor(hue) % 6 };
}

export function colorBucket(rgb) {
  const { light, chroma, hue } = tone(rgb);
  if (chroma < 0.12) return `n${clamp(Math.floor(light * 5), 0, 4)}`;
  return `h${hue}${light < 0.35 ? 'd' : light < 0.7 ? 'm' : 'l'}`;
}

const HEADING = /^h[1-6]$/;
const LIST = /^(ul|ol|dl|table|tbody)$/;

function partOf(n, base, top) {
  if (n.t === 'svg' || n.t === 'img' || n.t === 'picture') return n.w * n.h > 64 * 64 ? 'media' : 'icon';
  if (n.t === 'hr' || (n.h <= 2 && n.w > 24 && !n.tx)) return 'divider';
  if (n.ctl) return n.bg && n.bg[3] > 0.5 && tone(n.bg).light < 0.6 ? 'button-filled' : n.bg && n.bg[3] > 0.5 ? 'button-tinted' : n.bd ? 'button-outline' : 'button-quiet';
  if (!n.tx) return '';
  const size = n.fs || base;
  if (n.num && size >= base * 1.25) return 'value';
  if (size >= Math.max(base * 1.3, top * 0.9) || HEADING.test(n.t)) return 'heading';
  if (n.bg && n.bg[3] > 0.3 && n.tx <= 24 && n.h <= size * 2.4) return 'badge';
  if (size <= base * 0.9) return 'meta';
  return n.tx > 60 ? 'body' : 'label';
}

export function shapeOf(nodes) {
  const every = (Array.isArray(nodes) ? nodes : []).filter((n) => n && n.w > 1 && n.h > 1 && typeof n.t === 'string');
  const main = oneShape(every.filter((n) => !n.s));
  if (!main) return null;
  const family = { parts: { ...main.parts }, colors: {}, round: [main.form.round] };
  const add = (bag, more, weight = 1) => {
    for (const [k, v] of Object.entries(more)) bag[k] = (bag[k] || 0) + v * weight;
  };
  add(family.colors, main.colors);
  let examples = 1;
  for (let s = 1; s <= 8; s++) {
    const one = oneShape(every.filter((n) => n.s === s));
    if (!one) continue;
    examples++;
    add(family.parts, one.parts);
    add(family.colors, one.colors);
    family.round.push(one.form.round);
  }
  for (const k of Object.keys(family.colors)) family.colors[k] = round2(family.colors[k] / examples);
  return { ...main, examples, family: { parts: family.parts, colors: family.colors, round: round2(family.round.reduce((a, b) => a + b, 0) / family.round.length) } };
}

function oneShape(nodes) {
  const list = nodes.slice(0, 400);
  if (list.length < 2) return null;
  const left = Math.min(...list.map((n) => n.x));
  const top = Math.min(...list.map((n) => n.y));
  const width = Math.max(...list.map((n) => n.x + n.w)) - left;
  const height = Math.max(...list.map((n) => n.y + n.h)) - top;
  const area = Math.max(1, width * height);
  const texts = list.filter((n) => n.tx);
  const bySize = new Map();
  for (const n of texts) bySize.set(Math.round(n.fs || 14), (bySize.get(Math.round(n.fs || 14)) || 0) + n.tx);
  const base = [...bySize.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 14;
  const largest = Math.max(base, ...texts.map((n) => n.fs || 0));

  const parts = {};
  const placed = [];
  for (const n of list) {
    const kind = partOf(n, base, largest);
    if (!kind) continue;
    if (!n.ctl && placed.some((p) => p.ctl && n.x >= p.x - 1 && n.y >= p.y - 1 && n.x + n.w <= p.x + p.w + 1 && n.y + n.h <= p.y + p.h + 1)) continue;
    parts[kind] = (parts[kind] || 0) + 1;
    placed.push({ ...n, kind });
  }
  const lists = list.filter((n) => LIST.test(n.t)).length;
  if (lists) parts.list = lists;

  const tree = {};
  const stack = [];
  for (const n of list) {
    stack.length = Math.max(0, Math.min(stack.length, n.d));
    const key = [...stack.slice(-2), n.t].join('>');
    tree[key] = (tree[key] || 0) + 1;
    stack[n.d] = n.t;
  }

  const cx = (p) => (p.x + p.w / 2 - left) / Math.max(1, width);
  const cy = (p) => (p.y + p.h / 2 - top) / Math.max(1, height);
  const columns = [];
  for (const p of [...placed].sort((a, b) => a.x - b.x)) {
    const start = (p.x - left) / Math.max(1, width);
    if (!columns.some((c) => Math.abs(c - start) < 0.14)) columns.push(start);
  }
  let beside = 0;
  let pairs = 0;
  const big = placed.filter((p) => p.kind !== 'icon' && p.kind !== 'divider').slice(0, 40);
  for (let i = 0; i < big.length; i++) {
    for (let j = i + 1; j < big.length; j++) {
      const [a, b] = [big[i], big[j]];
      pairs++;
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      const apartX = a.x + a.w <= b.x + 2 || b.x + b.w <= a.x + 2;
      if (overlapY > Math.min(a.h, b.h) * 0.5 && apartX) beside++;
    }
  }
  const besideShare = pairs ? beside / pairs : 0;
  const aspect = width / Math.max(1, height);
  const flow = besideShare > 0.45 || (aspect > 2.6 && besideShare > 0.2) ? 'row' : besideShare > 0.16 ? 'mixed' : 'column';
  const starts = {};
  const widths = {};
  for (const p of big) {
    const weight = Math.max(1, p.h);
    const at = `x${clamp(Math.floor(((p.x - left) / Math.max(1, width)) * 8), 0, 7)}`;
    const wide = `w${clamp(Math.floor((p.w / Math.max(1, width)) * 4), 0, 3)}`;
    starts[at] = (starts[at] || 0) + weight;
    widths[wide] = (widths[wide] || 0) + weight;
  }
  const share = (bag) => {
    const sum = Object.values(bag).reduce((s, v) => s + v, 0) || 1;
    return Object.fromEntries(Object.entries(bag).map(([k, v]) => [k, round2(v / sum)]).filter(([, v]) => v >= 0.03));
  };
  const centered = texts.length ? texts.filter((n) => n.al === 'center').length / texts.length > 0.5 : false;

  const sizes = [...new Set(texts.map((n) => Math.round(n.fs || base)))];
  const lead = placed.filter((p) => p.tx).sort((a, b) => (b.fs || 0) * 1000 + (b.fw || 400) - ((a.fs || 0) * 1000 + (a.fw || 400)))[0];

  const strong = (n) => n.bg && n.bg[3] > 0.6 && (tone(n.bg).light < 0.45 || tone(n.bg).chroma > 0.35);
  let fill = 'none';
  for (const n of list) {
    if (!strong(n)) continue;
    const share = (n.w * n.h) / area;
    const kind = share > 0.6 ? 'surface' : share > 0.08 && !n.ctl ? 'band' : n.ctl ? 'control' : share > 0.02 ? 'accent' : '';
    const rank = { none: 0, accent: 1, control: 2, band: 3, surface: 4 };
    if (kind && rank[kind] > rank[fill]) fill = kind;
  }
  const third = (v) => (v < 0.34 ? 0 : v < 0.67 ? 1 : 2);

  const colors = {};
  const paint = (rgb, weight) => {
    if (!rgb || weight <= 0) return;
    const key = colorBucket(rgb);
    colors[key] = (colors[key] || 0) + weight;
  };
  for (const n of list) if (n.bg && n.bg[3] > 0.05) paint(n.bg, ((n.w * n.h) / area) * n.bg[3]);
  for (const n of texts) if (n.c) paint(n.c, ((n.w * n.h) / area) * 0.35);
  const total = Object.values(colors).reduce((s, v) => s + v, 0) || 1;
  for (const k of Object.keys(colors)) colors[k] = round2(colors[k] / total);
  for (const k of Object.keys(colors)) if (colors[k] < 0.02) delete colors[k];

  const boxes = list.filter((n) => (n.bg && n.bg[3] > 0.05) || n.bd || n.sh);
  const roundness = boxes.length ? boxes.reduce((s, n) => s + clamp((n.br || 0) / Math.max(1, Math.min(n.w, n.h) / 2), 0, 1), 0) / boxes.length : 0;
  const edge = boxes.length ? { border: boxes.filter((n) => n.bd).length / boxes.length, shadow: boxes.filter((n) => n.sh).length / boxes.length } : { border: 0, shadow: 0 };

  return {
    n: list.length,
    parts,
    tree,
    layout: { flow, columns: Math.min(6, columns.length), aspect: round2(aspect), centered, starts: share(starts), widths: share(widths) },
    type: { ratio: round2(largest / base), sizes: sizes.length, weight: lead?.fw || 400 },
    emphasis: { lead: lead?.kind || '', at: lead ? `${third(cx(lead))}${third(cy(lead))}` : '', fill },
    colors,
    form: { round: round2(roundness), border: round2(edge.border), shadow: round2(edge.shadow) },
  };
}

export function bagSimilarity(a = {}, b = {}) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  if (!keys.size) return 1;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const k of keys) {
    const [x, y] = [a[k] || 0, b[k] || 0];
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const near = (a, b, far) => {
  if (!(a > 0) || !(b > 0)) return a === b ? 1 : 0;
  return clamp(1 - Math.abs(Math.log(a / b)) / Math.log(far), 0, 1);
};

const WEIGHTS = { parts: 0.2, tree: 0.15, layout: 0.25, type: 0.1, emphasis: 0.12, color: 0.12, form: 0.06 };
const SMALL_WEIGHTS = { parts: 0.12, tree: 0.1, layout: 0.18, type: 0.1, emphasis: 0.15, color: 0.2, form: 0.15 };
export const NEAR_DUPLICATE = 0.87;

export function alike(a, b) {
  if (!a || !b) return null;
  const layout =
    (a.layout.flow === b.layout.flow ? 0.3 : a.layout.flow === 'mixed' || b.layout.flow === 'mixed' ? 0.12 : 0) +
    0.25 * bagSimilarity(a.layout.starts, b.layout.starts) ** 2 +
    0.15 * bagSimilarity(a.layout.widths, b.layout.widths) ** 2 +
    0.1 * (1 - Math.min(1, Math.abs(a.layout.columns - b.layout.columns) / 2)) +
    0.12 * near(a.layout.aspect, b.layout.aspect, 2.2) +
    (a.layout.centered === b.layout.centered ? 0.08 : 0);
  const type = 0.6 * near(a.type.ratio, b.type.ratio, 1.8) + 0.2 * (1 - Math.min(1, Math.abs(a.type.sizes - b.type.sizes) / 3)) + 0.2 * (1 - Math.min(1, Math.abs(a.type.weight - b.type.weight) / 300));
  const emphasis = (a.emphasis.lead === b.emphasis.lead ? 0.45 : 0) + (a.emphasis.fill === b.emphasis.fill ? 0.4 : 0) + (a.emphasis.at === b.emphasis.at ? 0.15 : 0);
  const form = 0.5 * (1 - Math.min(1, Math.abs(a.form.round - b.form.round) / 0.5)) + 0.25 * (1 - Math.min(1, Math.abs(a.form.border - b.form.border) / 0.5)) + 0.25 * (1 - Math.min(1, Math.abs(a.form.shadow - b.form.shadow) / 0.5));
  const by = { parts: bagSimilarity(a.parts, b.parts), tree: bagSimilarity(a.tree, b.tree), layout, type, emphasis, color: bagSimilarity(a.colors, b.colors), form };
  if (a.family && b.family && a.examples > 1 && b.examples > 1) {
    by.parts = Math.min(by.parts, bagSimilarity(a.family.parts, b.family.parts));
    by.color = Math.min(by.color, bagSimilarity(a.family.colors, b.family.colors));
    by.form = Math.min(by.form, 1 - Math.min(1, Math.abs(a.family.round - b.family.round) / 0.5));
  }
  const weights = Math.max(a.n, b.n) <= 10 ? SMALL_WEIGHTS : WEIGHTS;
  let score = 0;
  for (const [k, w] of Object.entries(weights)) score += w * by[k];
  const same = [];
  const open = [];
  const flowWord = { column: 'stacked', row: 'side by side', mixed: 'part stacked, part side by side' }[a.layout.flow];
  if (by.layout >= 0.8) {
    same.push(`the same ${flowWord} layout`);
    open.push('layout');
  }
  if (by.parts >= 0.85 && by.tree >= 0.7) same.push('the same parts');
  if (by.emphasis >= 0.85) {
    same.push('the same emphasis');
    open.push('emphasis');
  }
  if (by.type >= 0.85) open.push('type scale');
  if (by.color >= 0.9) {
    same.push('the same colors');
    open.push('color role');
  }
  if (by.form >= 0.85) open.push('shape language');
  return { score: round2(score), by: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, round2(v)])), same, open };
}

export function nearDuplicates(variants, threshold = NEAR_DUPLICATE) {
  const kept = [];
  const out = [];
  for (const v of variants) {
    if (!v?.shape) continue;
    let worst = null;
    for (const k of kept) {
      const m = alike(k.shape, v.shape);
      if (m && m.score >= threshold && (!worst || m.score > worst.score)) worst = { id: v.id, like: k.id, ...m };
    }
    if (worst) out.push(worst);
    else kept.push(v);
  }
  return out;
}

