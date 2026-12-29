import type { LoadedStyle } from './designLoader';
import { copyRule, EDITED_STYLES, RUNTIME_STYLES, sheetText } from './previewStyles.ts';

export type Entry = { doc: Document; root: string; styles: LoadedStyle[]; ready: boolean; restyled?: (own: boolean) => void; live?: () => boolean; forced?: () => boolean };
type Clock = { later: (run: () => void, ms: number) => unknown; every: (run: () => void, ms: number) => number; stop: (id: number) => void };
type Source = { of: unknown; at: number; text: () => string };

const LATE_MS = 200;
const EDITS_MS = 400;

export function runtimeCopies(head: HTMLHeadElement, { later, every, stop }: Clock) {
  const mounted = new Set<Entry>();
  const changes = new WeakMap<object, number>();
  const texts = new WeakMap<object, { at: number; text: string }>();
  const copies = new WeakMap<Element, { of: unknown; at: number }>();
  const ahead = new WeakSet<Element>();
  let queued = false;
  let late = false;
  let watching = 0;

  const sources = () => Array.from(head.querySelectorAll<HTMLStyleElement>(RUNTIME_STYLES));
  const madeBy = (el: HTMLStyleElement): object => el.sheet ?? el;
  const atOf = (made: object) => changes.get(made) ?? 0;
  const changed = (made: object) => void changes.set(made, atOf(made) + 1);
  const edited = (el: HTMLStyleElement) => {
    const made = madeBy(el);
    const text = sheetText(el);
    const had = texts.get(made);
    if (had?.text === text) return false;
    changed(made);
    texts.set(made, { at: atOf(made), text });
    return true;
  };
  const textOf = (el: HTMLStyleElement) => {
    const made = madeBy(el);
    const had = texts.get(made);
    if (had?.at === atOf(made)) return had.text;
    const text = sheetText(el);
    texts.set(made, { at: atOf(made), text });
    return text;
  };

  const give = (entry: Entry, wanted: Map<string, Source>) => {
    if (!entry.ready || !entry.doc.head) return;
    const left = new Map<string, Source>(entry.styles.map(({ id, text }) => [id, { of: text, at: 0, text: () => text }]));
    for (const [id, source] of wanted) left.set(id, source);
    let own = false;
    let others = false;
    const write = (el: Element, { of, at, text }: Source) => {
      el.textContent = text();
      copies.set(el, { of, at });
    };
    for (const el of Array.from(entry.doc.head.querySelectorAll<HTMLStyleElement>('style[data-from]'))) {
      const source = left.get(el.dataset.from!);
      left.delete(el.dataset.from!);
      const had = copies.get(el);
      const added = ahead.delete(el);
      if (!source) el.remove();
      else if (had?.of !== source.of || had?.at !== source.at) write(el, source);
      else {
        others ||= added;
        continue;
      }
      own = true;
    }
    for (const [id, source] of left) {
      const el = entry.doc.createElement('style');
      el.dataset.from = id;
      write(el, source);
      entry.doc.head.appendChild(el);
      if (wanted.has(id)) others = true;
      else own = true;
    }
    if (own || others) entry.restyled?.(own);
  };

  const look = () => {
    const all = sources().filter((el) => el.matches(EDITED_STYLES));
    if (!all.length || !mounted.size) {
      stop(watching);
      watching = 0;
    } else if ([...mounted].some((entry) => entry.live?.() ?? true) && all.map(edited).includes(true)) sync();
  };
  const sync = (only?: Entry) => {
    const all = sources();
    for (const el of all) {
      if (el.media !== 'not all') el.media = 'not all';
      if (!el.matches(EDITED_STYLES)) continue;
      if (edited(el) && only) lateSync();
      watching ||= every(look, EDITS_MS);
    }
    const wanted = new Map(all.map((el, i): [string, Source] => [`runtime:${i}`, { of: madeBy(el), at: atOf(madeBy(el)), text: () => textOf(el) }]));
    for (const entry of only ? [only] : mounted) give(entry, wanted);
  };
  const syncSoon = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      sync();
    });
  };
  const lateSync = () => {
    if (late || !mounted.size) return;
    late = true;
    later(() => {
      late = false;
      sync();
    }, LATE_MS);
  };

  return {
    mounted,
    sync,
    syncSoon,
    ruleAdded(sheet: CSSStyleSheet, rule: string, at: number) {
      const place = sources().indexOf(sheet.ownerNode as HTMLStyleElement);
      if (place < 0) return;
      const before = atOf(sheet);
      changed(sheet);
      for (const entry of mounted) {
        if (!entry.ready) continue;
        const copy = entry.doc.head?.querySelector<HTMLStyleElement>(`style[data-from="runtime:${place}"]`);
        if (!copy) {
          syncSoon();
          continue;
        }
        lateSync();
        const had = copies.get(copy);
        if (!copyRule(sheet, copy.sheet, rule, at) || entry.forced?.() || had?.of !== sheet || had.at !== before) continue;
        copies.set(copy, { of: sheet, at: before + 1 });
        ahead.add(copy);
      }
    },
    sheetChanged(sheet: CSSStyleSheet) {
      if (!sources().includes(sheet.ownerNode as HTMLStyleElement)) return;
      changed(sheet);
      lateSync();
    },
  };
}
