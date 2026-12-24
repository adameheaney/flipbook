import { formKind, parseAmount, type TokenLike } from './tokenSuggest.ts';

export type NewKind = 'color' | 'space' | 'radius' | 'fontFamily' | 'fontSize' | 'fontWeight' | 'tracking' | 'duration' | 'easing' | 'shadow' | 'ratio' | 'size' | 'other';

export type KindInfo = { id: NewKind; label: string; what: string; section: string; icon: string; group: string; sub: string; type: string };

export type BucketLike<T extends TokenLike = TokenLike> = { group: string; sub: string; label: string; tokens: T[]; ramp: boolean };

export const KINDS: KindInfo[] = [
  { id: 'color', label: 'Color', what: 'A color, picked on the field, with the eyedropper, or typed.', section: 'Color', icon: 'palette', group: 'color', sub: '', type: 'color' },
  { id: 'space', label: 'Space step', what: 'A gap or padding on the spacing scale.', section: 'Size and shape', icon: 'space', group: 'space', sub: '', type: 'dimension' },
  { id: 'radius', label: 'Radius', what: 'How round a corner is.', section: 'Size and shape', icon: 'radius', group: 'radius', sub: '', type: 'dimension' },
  { id: 'fontFamily', label: 'Font family', what: 'A typeface, as a stack of fonts.', section: 'Type', icon: 'type', group: 'font', sub: 'family', type: 'fontFamily' },
  { id: 'fontSize', label: 'Font size', what: 'A step on the type scale.', section: 'Type', icon: 'type', group: 'font', sub: 'size', type: 'dimension' },
  { id: 'fontWeight', label: 'Font weight', what: 'How heavy the letters are.', section: 'Type', icon: 'type', group: 'font', sub: 'weight', type: 'fontWeight' },
  { id: 'tracking', label: 'Tracking', what: 'Letter spacing, tighter or looser than normal.', section: 'Type', icon: 'type', group: 'font', sub: 'tracking', type: 'dimension' },
  { id: 'duration', label: 'Duration', what: 'How long a motion takes.', section: 'Motion', icon: 'clock', group: 'motion', sub: 'duration', type: 'duration' },
  { id: 'easing', label: 'Easing', what: 'How a motion speeds up and slows down.', section: 'Motion', icon: 'activity', group: 'motion', sub: 'easing', type: 'cubicBezier' },
  { id: 'shadow', label: 'Shadow', what: 'Depth for raised layers and popovers.', section: 'Depth', icon: 'shadow', group: 'shadow', sub: '', type: 'shadow' },
  { id: 'ratio', label: 'Scale or ratio', what: 'A unitless multiplier, like the press scale or a line height.', section: 'Other', icon: 'percent', group: 'number', sub: '', type: 'number' },
  { id: 'other', label: 'Other', what: 'Any other CSS value.', section: 'Other', icon: 'code', group: 'other', sub: '', type: 'other' },
];

const SIZE_INFO: KindInfo = { id: 'size', label: 'Size', what: 'A length, like a border width or a control height.', section: 'Other', icon: 'space', group: '', sub: '', type: 'dimension' };

export const kindInfo = (kind: NewKind): KindInfo => (kind === 'size' ? SIZE_INFO : (KINDS.find((k) => k.id === kind) ?? KINDS[KINDS.length - 1]));

const TRACKING = new Set(['tracking', 'letter-spacing', 'letterspacing', 'letter']);
const TYPE_GROUPS = new Set(['font', 'text', 'type', 'typography']);
const FONT_SIZE_GROUPS = new Set(['font-size', 'fontsize', 'text-size', 'type-scale', 'typescale']);
const NUMERIC_RE = /^\{[^}]+\}$|^-?\d*\.?\d+$/;

function dimensionKind(group: string, sub: string): NewKind {
  if (group.startsWith('space') || group.startsWith('spacing')) return 'space';
  if (group.startsWith('radius') || group === 'radii') return 'radius';
  if ((TYPE_GROUPS.has(group) && sub === 'size') || FONT_SIZE_GROUPS.has(group)) return 'fontSize';
  return 'size';
}

export function kindOfBucket(b: BucketLike): NewKind {
  const { group, sub } = b;
  if (TRACKING.has(group) || (TYPE_GROUPS.has(group) && TRACKING.has(sub))) return 'tracking';
  if (group === 'font' && sub === 'size') return 'fontSize';
  const k = formKind(group, b.tokens, { ramp: b.ramp, sub });
  if (k === 'color-step' || k === 'color-role') return 'color';
  if (k === 'dimension') return dimensionKind(group, sub);
  if (k === 'cubicBezier') return 'easing';
  if (k === 'number') return b.tokens.every((t) => NUMERIC_RE.test(t.value.trim())) ? 'ratio' : 'other';
  if (k === 'generic') return 'other';
  return k;
}

const SAME_KIND_ANYWHERE: NewKind[] = ['space', 'radius', 'fontFamily', 'fontSize', 'fontWeight', 'tracking', 'duration', 'easing', 'shadow'];
const RATIO_GROUPS = ['number', 'scale', 'ratio'];

export function bucketFor<T extends TokenLike>(kind: NewKind, buckets: BucketLike<T>[]): BucketLike<T> {
  const info = kindInfo(kind);
  if (kind === 'other') return { group: '', sub: '', label: info.label, tokens: [], ramp: false };
  const mine = buckets.filter((b) => kindOfBucket(b) === kind);
  const exact = mine.find((b) => b.group === info.group && b.sub === info.sub);
  if (exact) return exact;
  const inGroup = kind === 'ratio' ? RATIO_GROUPS.map((g) => mine.find((b) => b.group === g)).find(Boolean) : kind === 'color' ? undefined : mine.find((b) => b.group === info.group);
  if (inGroup) return inGroup;
  if (SAME_KIND_ANYWHERE.includes(kind) && mine[0]) return mine[0];
  const word = info.sub || info.group;
  return { group: info.group, sub: info.sub, label: word ? word[0].toUpperCase() + word.slice(1) : info.label, tokens: [], ramp: false };
}

const KEY_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;

export function checkName(prefix: string, key: string, byPath: Map<string, unknown>): { path: string; error: string } {
  const k = key.trim().toLowerCase();
  const path = prefix ? `${prefix}.${k}` : k;
  if (!k) return { path, error: prefix ? 'Give it a name.' : 'Give it a group and a name, like layer.modal.' };
  if (!KEY_RE.test(k)) return { path, error: 'Use lowercase letters, numbers and dashes, with a dot between levels.' };
  if (!prefix && !k.includes('.')) return { path, error: `Put it in a group, like layer.${k}.` };
  if (byPath.has(path)) return { path, error: `${path} already exists.` };
  const paths = [...byPath.keys()];
  if (paths.some((p) => p.startsWith(`${path}.`))) return { path, error: `${path} is a group of tokens.` };
  const parent = paths.find((p) => path.startsWith(`${p}.`));
  if (parent) return { path, error: `${parent} is already a token, so it cannot hold other tokens.` };
  return { path, error: '' };
}

export function toMs(value: string): number | null {
  const a = parseAmount(value);
  if (!a) return null;
  if (a.unit === 'ms') return a.n;
  if (a.unit === 's') return a.n * 1000;
  return null;
}

