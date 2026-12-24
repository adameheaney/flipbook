export const KINDS = {
  component: { dir: 'components', section: 'components', noun: 'component', nouns: 'components', title: 'Component', icon: 'component', wide: false },
  page: { dir: 'pages', section: 'scenes', noun: 'scene', nouns: 'scenes', title: 'Scene', icon: 'scene', wide: true },
  shell: { dir: 'shells', section: 'shells', noun: 'app shell', nouns: 'app shells', title: 'App shell', icon: 'shell', wide: true },
};

export const ITEM_KINDS = Object.keys(KINDS);
export const isItemKind = (kind) => Object.hasOwn(KINDS, kind);
export const dirOf = (kind) => KINDS[kind].dir;
export const nounOf = (kind) => KINDS[kind]?.noun || 'component';
export const isWide = (kind) => Boolean(KINDS[kind]?.wide);
export const kindOfDir = (dir) => ITEM_KINDS.find((k) => KINDS[k].dir === dir) || null;
export const ruleScopeOf = (kind) => (kind === 'component' ? 'component' : 'page');
export function kindFromWord(word) {
  const w = String(word || '').toLowerCase();
  if (/\bshell\b/.test(w)) return 'shell';
  if (/\b(scene|page|screen)s?\b/.test(w)) return 'page';
  return 'component';
}
