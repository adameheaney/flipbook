import type { Differ, Link, Synced } from '../agents/connect.ts';
import type { Library } from '../item/linked.ts';

export const ASK_TO_SYNC = 'Use Flipbook: sync this app. Link the building blocks and the app shell that are missing, and add the tokens that are missing. Keep my own designs, my token values and what I left out as they are, and tell me where the app’s values differ from mine.';

export type SyncView = 'wait' | 'run' | 'ended' | 'quick' | 'first';
type At = { link?: Link | null; library: Library | null; ready: boolean; known: boolean; seen: number };

export function syncView({ link, library, ready, known, seen }: At): SyncView {
  if (link?.state === 'working') return 'run';
  if (link && link.startedAt > seen) return 'ended';
  if (!known) return 'wait';
  return ready && library?.picked !== false && (library?.shown ?? 0) + (library?.scenes ?? 0) > 0 ? 'quick' : 'first';
}

const some = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const list = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? ''));
const few = (names: string[], most = 6) => list(names.length > most ? [...names.slice(0, most), `${names.length - most} more`] : names);

export function endTitle({ state, name }: Pick<Link, 'state' | 'name'>) {
  if (state === 'failed') return `${name} couldn’t finish the sync`;
  return state === 'stopped' ? 'You stopped the sync' : 'Your app is synced';
}

export function addedLine({ components, shells, tokens }: Synced) {
  const parts = [components.length && some(components.length, 'component'), shells.length && some(shells.length, 'app shell'), tokens && some(tokens, 'token')].filter(Boolean) as string[];
  return parts.length ? `Added ${list(parts)}.` : 'Nothing was added.';
}

export const sameNameLine = ({ sameName }: Synced) => (sameName.length ? `${few(sameName.map((c) => c.name))} stayed yours. Your app has ${sameName.length === 1 ? 'a component with that name' : 'components with those names'} too.` : '');

export function quickLines(updated: number, library: Library | null): string[] {
  const { changed = 0, new: fresh = 0, gone = 0, scenes = 0, goneNames = [] } = library ?? {};
  const noun = scenes ? 'design' : 'component';
  const lines = [
    updated ? `${some(updated, noun)} brought up to date.` : '',
    changed ? `${some(changed, noun)} couldn’t be updated. Ask your agent to look.` : '',
    fresh ? `${some(fresh, 'new component')} in your app. Your agent can pick the building blocks, or add them yourself under Left out.` : '',
    gone ? `${goneNames.length ? few(goneNames) : some(gone, noun)} ${gone === 1 ? 'is' : 'are'} gone from your app, but still in Flipbook. Delete what you no longer want.` : '',
  ].filter(Boolean);
  return lines.length ? lines : [`Every linked ${noun} matches your app.`];
}

export const keyOf = ({ mode, path }: Pick<Differ, 'mode' | 'path'>) => `${mode} ${path}`;
export const isColor = (value: string) => /^(?:#[0-9a-f]{3,8}$|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\()/i.test(value.trim());

export function createSync() {
  let now = { open: false, seen: 0 };
  const listeners = new Set<() => void>();
  const set = (next: typeof now) => {
    now = next;
    listeners.forEach((fn) => fn());
  };
  return {
    get: () => now,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    open: () => set({ ...now, open: true }),
    close: (link?: Link | null) => set({ open: false, seen: link && link.state !== 'working' ? Math.max(now.seen, link.startedAt) : now.seen }),
  };
}
export type SyncStore = ReturnType<typeof createSync>;
