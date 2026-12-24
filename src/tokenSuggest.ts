export type TokenLike = { path: string; value: string; type: string };

export type FormKind = 'color-step' | 'color-role' | 'dimension' | 'fontFamily' | 'fontWeight' | 'number' | 'duration' | 'cubicBezier' | 'shadow' | 'generic';

const WHOLE_ALIAS_RE = /^\{([^}]+)\}$/;

function mainType(tokens: TokenLike[]): string {
  const count = new Map<string, number>();
  for (const t of tokens) count.set(t.type, (count.get(t.type) || 0) + 1);
  let best = '';
  let most = 0;
  for (const [type, n] of count) if (n > most) [best, most] = [type, n];
  return best;
}

export function formKind(group: string, tokens: TokenLike[], opts: { ramp?: boolean; sub?: string } = {}): FormKind {
  if (group === 'color') return opts.ramp ? 'color-step' : 'color-role';
  if (group === 'shadow') return 'shadow';
  const sub = opts.sub || '';
  if (group === 'font' && sub === 'family') return 'fontFamily';
  if (group === 'font' && sub === 'weight') return 'fontWeight';
  if (group === 'motion' && (sub === 'easing' || sub === 'ease')) return 'cubicBezier';
  if (group === 'motion' && sub === 'duration') return 'duration';
  const type = mainType(tokens);
  if (type === 'color') return 'color-role';
  if (type === 'dimension') return 'dimension';
  if (type === 'fontFamily' || type === 'fontWeight' || type === 'number' || type === 'duration' || type === 'cubicBezier' || type === 'shadow') return type;
  if (!tokens.length && ['space', 'radius', 'border', 'focus'].includes(group)) return 'dimension';
  return 'generic';
}

export function prefixOf(group: string, sub = ''): string {
  return sub ? `${group}.${sub}` : group;
}

const SIZES = ['3xs', '2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl'];

export function nextKey(keys: string[]): string {
  const taken = new Set(keys);
  const free = (k: string) => {
    if (!taken.has(k)) return k;
    for (let i = 2; ; i++) if (!taken.has(`${k}-${i}`)) return `${k}-${i}`;
  };
  const nums = keys.filter((k) => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b);
  if (nums.length && nums.length >= keys.length / 2) {
    const last = nums[nums.length - 1];
    const step = nums.length > 1 ? last - nums[nums.length - 2] : last >= 100 ? 100 : 1;
    return free(String(last + Math.max(1, step)));
  }
  const sized = keys.map((k) => SIZES.indexOf(k)).filter((i) => i >= 0);
  if (sized.length && sized.length >= keys.length / 2) {
    const top = Math.max(...sized);
    if (top + 1 < SIZES.length) return free(SIZES[top + 1]);
  }
  return free('new');
}

export function parseAmount(value: string): { n: number; unit: string } | null {
  const m = /^\s*(-?\d*\.?\d+)\s*([a-z%]*)\s*$/i.exec(value);
  return m ? { n: Number(m[1]), unit: m[2].toLowerCase() } : null;
}

function tidy(n: number, unit: string): number {
  if (unit === 'px' || unit === 'ms' || unit === '') {
    if (unit === '' && n < 10) return Math.round(n * 100) / 100;
    if (unit === 'ms') return Math.round(n / 10) * 10;
    if (n >= 32) return Math.round(n / 4) * 4;
    if (n >= 8) return Math.round(n / 2) * 2;
    return Math.round(n);
  }
  return Math.round(n * 100) / 100;
}

export function nextAmount(values: string[]): { n: number; unit: string } | null {
  const amounts = values
    .map(parseAmount)
    .filter((a): a is { n: number; unit: string } => Boolean(a) && a!.n > 0 && a!.n < 900);
  if (!amounts.length) return null;
  const unit = mainUnit(amounts.map((a) => a.unit));
  const ns = amounts.filter((a) => a.unit === unit).map((a) => a.n).sort((a, b) => a - b);
  const last = ns[ns.length - 1];
  if (ns.length < 2) return { n: tidy(last * 2, unit), unit };
  const prev = ns[ns.length - 2];
  const ratio = Math.min(2, Math.max(1.1, last / prev));
  let n = tidy(last * ratio, unit);
  if (n <= last) n = tidy(last + (last - prev || 1), unit);
  return { n, unit };
}

function mainUnit(units: string[]): string {
  const count = new Map<string, number>();
  for (const u of units) count.set(u, (count.get(u) || 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

export function linkable(all: TokenLike[], type: string, byPath: Map<string, TokenLike>): TokenLike[] {
  const typeOf = (t: TokenLike, depth = 0): string => {
    const m = WHOLE_ALIAS_RE.exec(t.value);
    const target = m ? byPath.get(m[1].trim()) : undefined;
    return target && depth < 10 ? typeOf(target, depth + 1) : t.type;
  };
  return all.filter((t) => typeOf(t) === type);
}

