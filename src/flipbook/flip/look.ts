import { DEVICE_WIDTHS, deviceOf, deviceWidth, isDevice, type DeviceId } from '../../devices.ts';
import type { Kind, ScreenSize } from '../../types';

export type Paper = 'light' | 'dark' | 'both';
export type Look = { paper: Paper; panel: boolean; scene: number; part: number; sized: Partial<Record<DeviceId, number>> };
const KEY = 'flipbook.look';
const FIRST: Kept = { picked: '', panel: true, scene: 1440, part: 0, sized: {} };

const ownSize = (size: ScreenSize | undefined) => (isDevice(size) && size !== 'laptop' ? size : null);
export function widthIn(look: Pick<Look, 'scene' | 'part' | 'sized'>, kind: Kind, size?: ScreenSize): number {
  if (kind === 'component') return look.part;
  const own = ownSize(size);
  return own ? (look.sized[own] ?? deviceWidth(own)) : look.scene;
}
export function pickWidth(kind: Kind, size: ScreenSize | undefined, width: number): Partial<Look> {
  if (kind === 'component') return { part: width };
  const own = ownSize(size);
  return own ? { sized: { [own]: width } } : { scene: width };
}

export const papersOf = (paper: Paper): ('light' | 'dark')[] => (paper === 'both' ? ['light', 'dark'] : [paper]);
export const paperDrawn = (paper: Paper, one: boolean): Paper => (one && paper === 'both' ? 'light' : paper);

const THEMES: Record<Paper, string> = { light: 'light', dark: 'dark', both: 'light and dark' };

export function viewSays({ paper, one = false, board = false, width }: { paper: Paper; one?: boolean; board?: boolean; width?: number }): { text: string; short: string } {
  const theme = THEMES[paperDrawn(paper, one || board)];
  const size = board ? 'All' : width === undefined ? '' : width ? deviceOf(width).name : 'Fit';
  const text = size ? `${size}, ${theme}` : theme[0].toUpperCase() + theme.slice(1);
  return { text, short: size || text };
}

type Single = 'light' | 'dark';
type Kept = Omit<Look, 'paper'> & { picked: Paper | '' };
export type AppTheme = { get: () => Single; subscribe: (fn: () => void) => unknown };
const isPaper = (x: unknown): x is Paper => x === 'light' || x === 'dark' || x === 'both';

export function followApp(theme: AppTheme, designs: { hasDark: () => boolean; subscribe: (fn: () => void) => unknown }): AppTheme {
  return {
    get: () => (theme.get() === 'dark' && designs.hasDark() ? 'dark' : 'light'),
    subscribe(fn) {
      theme.subscribe(fn);
      designs.subscribe(fn);
    },
  };
}

function read(store: Pick<Storage, 'getItem'>): Kept {
  try {
    const kept = JSON.parse(store.getItem(KEY) || '{}') as Partial<Look & Kept>;
    const before = kept.paper === 'light' ? '' : kept.paper;
    const picked = kept.picked ?? before;
    return {
      picked: isPaper(picked) ? picked : '',
      panel: typeof kept.panel === 'boolean' ? kept.panel : FIRST.panel,
      scene: [390, 768, 1440, 1920].includes(kept.scene!) ? kept.scene! : FIRST.scene,
      part: [0, 390, 768, 1440, 1920].includes(kept.part!) ? kept.part! : FIRST.part,
      sized: Object.fromEntries(Object.entries(kept.sized ?? {}).filter(([id, w]) => isDevice(id) && (DEVICE_WIDTHS as readonly unknown[]).includes(w))),
    };
  } catch {
    return FIRST;
  }
}

export function createLook(store: Pick<Storage, 'getItem' | 'setItem'>, app: AppTheme = { get: () => 'light', subscribe() {} }) {
  let kept = read(store);
  const drawn = (): Look => {
    const { picked, ...rest } = kept;
    return { ...rest, paper: picked || app.get() };
  };
  let now = drawn();
  const listeners = new Set<() => void>();
  app.subscribe(() => {
    if (drawn().paper === now.paper) return;
    now = drawn();
    listeners.forEach((fn) => fn());
  });
  return {
    get: () => now,
    set({ paper, ...next }: Partial<Look>) {
      kept = { ...kept, ...next, sized: { ...kept.sized, ...next.sized }, ...(paper && { picked: paper === app.get() ? '' : paper }) };
      now = drawn();
      try {
        store.setItem(KEY, JSON.stringify(kept));
      } catch {
      }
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
export type LookStore = ReturnType<typeof createLook>;
