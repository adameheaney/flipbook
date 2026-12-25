export type Theme = 'auto' | 'light' | 'dark';
const KEY = 'flipbook.theme';
const TODAY = 'studio.mode';
const isTheme = (x: unknown): x is Theme => x === 'auto' || x === 'light' || x === 'dark';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
type Screen = { matches: boolean; addEventListener: (type: 'change', fn: () => void) => void };

export function createTheme(root: { dataset: { theme?: string } }, store: Store, dark: Screen) {
  const listeners = new Set<() => void>();
  const kept = store.getItem(KEY) ?? store.getItem(TODAY);
  let choice: Theme = isTheme(kept) ? kept : 'auto';
  const shown = () => (choice === 'auto' ? (dark.matches ? 'dark' : 'light') : choice);
  const draw = () => {
    if (root.dataset.theme !== shown()) root.dataset.theme = shown();
  };
  dark.addEventListener('change', () => {
    draw();
    listeners.forEach((fn) => fn());
  });
  draw();
  return {
    get: () => choice,
    shown,
    putBack: draw,
    set(next: Theme) {
      choice = next;
      store.setItem(KEY, next);
      draw();
      listeners.forEach((fn) => fn());
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
export type ThemeStore = ReturnType<typeof createTheme>;
