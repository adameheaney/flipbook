import type { ReactNode } from 'react';
import './patterns.css';

export const PATTERN_PREVIEWS = [
  'morphing-menu',
  'bouncy-bar',
  'layered-drawer',
  'side-push',
  'bottom-bar',
  'serif-drawer',
  'diagonal-slide',
  'expanding-pill',
  'page-drop',
  'push-down-drawer',
  'card-expand',
  'toast-stack',
  'list-reorder',
  'sheet-recede',
] as const;

type Part = string | readonly [string, readonly Part[] | string];

const links = (n: number): Part[] => Array.from({ length: n }, (_, i) => `k k${i + 1}`);
const PAGE: Part = ['page', ['bar', 'btn', 'hero', 'img', 'ln', 'ln2']];
const WORDS = ['Shop', 'Journal', 'About', 'Contact'];

const DEMOS: Record<string, readonly Part[]> = {
  'morphing-menu': [PAGE, 'dim', ['menu', links(4)], 'side'],
  'bouncy-bar': [PAGE, 'dim', ['menu', [...links(4), 'pic']]],
  'layered-drawer': [PAGE, 'band band1', 'band band2', ['band band3', links(4)]],
  'side-push': [PAGE, ['menu', links(4)]],
  'bottom-bar': [PAGE, 'dim', ['menu', [...links(3), 'act']]],
  'serif-drawer': [PAGE, 'dim', ['menu', WORDS.map((w, i): Part => [`w w${i + 1}`, w])]],
  'diagonal-slide': [['menu', ['pic', ...links(4)]], PAGE],
  'expanding-pill': [PAGE, ['menu', ['cap', ...links(4)]]],
  'page-drop': ['t t1', 't t2', 't t3', 't t4', ['fall', [PAGE]]],
  'push-down-drawer': [['menu', links(6)], PAGE],
  'card-expand': [['page', ['bar', 'btn']], 'c c1', 'c c3', ['c c2', ['ct', 'cl']]],
  'toast-stack': [PAGE, ['toast t3', ['tl']], ['toast t2', ['tl']], ['toast t1', ['tl', 'td']]],
  'list-reorder': [['page', []], 'li r4', 'li r3', 'li r2', 'li r1'],
  'sheet-recede': [PAGE, 'dim', ['sheet', ['grip', ...links(3)]]],
  own: [PAGE, 'dim', ['menu', links(3)]],
};

function draw(part: Part, key: number): ReactNode {
  const [name, inner] = typeof part === 'string' ? [part, undefined] : part;
  const className = name
    .split(' ')
    .map((n) => `st-pat-${n}`)
    .join(' ');
  return (
    <span key={key} className={className}>
      {typeof inner === 'string' ? inner : inner?.map(draw)}
    </span>
  );
}

export function PatternPreview({ id, size = 'card', playing = false }: { id?: string; size?: 'card' | 'large'; playing?: boolean }) {
  const known = id && (PATTERN_PREVIEWS as readonly string[]).includes(id) ? id : 'own';
  return (
    <div className={`st-pat st-pat-${size}`} data-pattern={known} data-playing={playing ? '' : undefined} aria-hidden="true">
      {DEMOS[known].map(draw)}
    </div>
  );
}
