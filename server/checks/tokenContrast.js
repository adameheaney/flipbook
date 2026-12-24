import { resolveTokens } from '../store.js';
import { BADGE_TINT, NEED, SPECIMEN_PAIRS } from '../contrastPairs.js';

export { SPECIMEN_PAIRS };

const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const gamma = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055);
const to255 = (v) => clamp(Math.round(gamma(clamp(v, 0, 1)) * 255), 0, 255);

function oklabRgb(L, A, B) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [to255(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), to255(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), to255(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}

function hslRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round((l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))) * 255);
  return [f(0), f(8), f(4)];
}

const num = (p, full) => {
  if (p === 'none') return 0;
  const n = parseFloat(p);
  if (Number.isNaN(n)) return NaN;
  return p.endsWith('%') ? (n / 100) * full : n;
};

const hue = (p) => {
  if (p === 'none') return 0;
  const n = parseFloat(p);
  if (Number.isNaN(n)) return NaN;
  if (p.endsWith('grad')) return n * 0.9;
  if (p.endsWith('turn')) return n * 360;
  if (p.endsWith('rad')) return (n * 180) / Math.PI;
  return n;
};

export function parseColor(input) {
  const text = String(input ?? '').trim().toLowerCase();
  if (NAMED[text]) return NAMED[text];
  const hex = /^#([0-9a-f]{3,8})$/.exec(text);
  if (hex) {
    const h = hex[1];
    if (![3, 4, 6, 8].includes(h.length)) return null;
    const full = h.length <= 4 ? [...h].map((c) => c + c).join('') : h;
    const v = [0, 2, 4, 6].map((i) => parseInt(full.slice(i, i + 2) || 'ff', 16));
    return [v[0], v[1], v[2], v[3] / 255];
  }
  const m = /^(rgba?|hsla?|oklch|oklab)\(([^)]+)\)$/.exec(text);
  if (!m) return null;
  const parts = m[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;
  let alpha = 1;
  if (parts[3] !== undefined) {
    alpha = num(parts[3], 1);
    if (Number.isNaN(alpha)) return null;
    alpha = clamp(alpha, 0, 1);
  }
  let rgb;
  if (m[1].startsWith('rgb')) {
    rgb = parts.slice(0, 3).map((p) => num(p, 255));
    if (rgb.some(Number.isNaN)) return null;
    rgb = rgb.map((v) => clamp(v, 0, 255));
  } else if (m[1] === 'oklch') {
    const L = num(parts[0], 1);
    const C = num(parts[1], 0.4);
    const h = hue(parts[2]);
    if ([L, C, h].some(Number.isNaN)) return null;
    const r = (h * Math.PI) / 180;
    rgb = oklabRgb(L, C * Math.cos(r), C * Math.sin(r));
  } else if (m[1] === 'oklab') {
    const L = num(parts[0], 1);
    const A = num(parts[1], 0.4);
    const B = num(parts[2], 0.4);
    if ([L, A, B].some(Number.isNaN)) return null;
    rgb = oklabRgb(L, A, B);
  } else {
    const h = hue(parts[0]);
    const s = num(parts[1].endsWith('%') ? parts[1] : `${parts[1]}%`, 1);
    const l = num(parts[2].endsWith('%') ? parts[2] : `${parts[2]}%`, 1);
    if ([h, s, l].some(Number.isNaN)) return null;
    rgb = hslRgb(((h % 360) + 360) % 360, clamp(s, 0, 1), clamp(l, 0, 1));
  }
  return [rgb[0], rgb[1], rgb[2], alpha];
}

const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const floorTenth = (n) => Math.floor(n * 10 + 1e-9) / 10;
const varName = (role) => role.replace(/\./g, '-');

function measure(flat, mode) {
  const values = resolveTokens(flat, mode);
  const byName = new Map(flat.map((t) => [t.name, values[t.name]]));
  const has = (role) => byName.has(varName(role));
  const base = mode === 'dark' ? [0, 0, 0] : [255, 255, 255];
  const color = (p) => (has(p) ? parseColor(byName.get(varName(p))) : undefined);
  const page = color('color.bg');
  const pageRgb = page ? over(page, base) : base;
  const backdrop = (p, under) => {
    const c = color(p);
    if (!c) return c;
    return p === 'color.bg' ? pageRgb : over(c, (under && backdrop(under)) || pageRgb);
  };
  const out = new Map();
  for (const pair of SPECIMEN_PAIRS) {
    const key = `${pair.fg}|${pair.bg}|${pair.over || ''}`;
    const fg = color(pair.fg);
    let bg = backdrop(pair.bg, pair.over);
    if (pair.optional && !has(pair[pair.optional])) continue;
    if (pair.whenBoth && !(has(pair.fg) && has(pair.bg))) continue;
    if (pair.unless?.every(has)) continue;
    if (pair.needs && !pair.needs.every(has)) continue;
    if (pair.seeThrough && color(pair.bg)?.[3] === 1) continue;
    const missing = [pair.fg, pair.bg].filter((p) => !has(p));
    if (missing.length) {
      out.set(key, { pair, missing: true, unread: `${missing.join(' and ')} ${missing.length === 1 ? 'is' : 'are'} not a token` });
      continue;
    }
    const odd = [[pair.fg, fg], [pair.bg, bg]].filter(([, c]) => !c).map(([p]) => `${p} (${byName.get(varName(p))})`);
    if (odd.length) {
      out.set(key, { pair, unread: `${odd.join(' and ')} ${odd.length === 1 ? 'is' : 'are'} not a color Flipbook can read` });
      continue;
    }
    if (pair.tint) bg = over([...fg.slice(0, 3), fg[3] * BADGE_TINT], bg);
    const ratio = contrastRatio(over(fg, bg), bg);
    out.set(key, { pair, ratio });
  }
  return out;
}

const hasDark = (flat) => flat.some((t) => t.dark !== undefined);

export function specimenContrast(todayFlat, flat) {
  const modes = hasDark(flat) ? ['light', 'dark'] : ['light'];
  const findings = [];
  const unread = new Set();
  let measured = 0;
  for (const mode of modes) {
    const now = measure(flat, mode);
    const before = todayFlat?.length ? measure(todayFlat, mode) : new Map();
    for (const [key, m] of now) {
      if (m.unread) {
        unread.add(`${m.pair.fg} on ${m.pair.bg}${modes.length > 1 && !m.missing ? ` in ${mode}` : ''}: ${m.unread}`);
        continue;
      }
      measured++;
      if (m.ratio >= NEED) continue;
      const was = before.get(key);
      const same = was && typeof was.ratio === 'number' && was.ratio < NEED && m.ratio >= was.ratio - 0.1;
      const ratio = floorTenth(m.ratio);
      findings.push({
        theme: mode,
        fg: m.pair.fg,
        bg: m.pair.bg,
        ratio,
        need: NEED,
        text: `${m.pair.fg} on ${m.pair.bg} is ${ratio}:1, needs ${NEED}:1 (${m.pair.where})${same ? '; today\'s tokens fail it the same way' : ''}`,
      });
    }
  }
  return { themes: modes, measured, findings, unread: [...unread] };
}

export function specimenContrastWords(c) {
  if (!c) return [];
  const out = c.findings.map((f) => `Specimen sheet, ${f.theme}: ${f.text}.`);
  for (const u of c.unread) out.push(`Specimen sheet: not measured, ${u}.`);
  if (!c.findings.length && c.measured) out.push(`The text on the specimen sheet passes ${NEED}:1 on its backgrounds, in ${c.themes.join(' and ')}${c.themes.length === 1 ? ' (no token has a dark value)' : ''}.`);
  return out;
}
