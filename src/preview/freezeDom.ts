type Kept = {
  popover?: boolean;
  modal?: boolean;
  value?: string;
  checked?: boolean;
  indeterminate?: boolean;
  selected?: number;
  scroll?: { top: number; left: number };
};

const is = (el: Element, tag: string) => el.tagName.toLowerCase() === tag;
const matches = (el: Element, selector: string) => {
  try {
    return el.matches(selector);
  } catch {
    return false;
  }
};

function keptOf(el: Element): Kept | null {
  const kept: Kept = {};
  if (el.hasAttribute('popover') && matches(el, ':popover-open')) kept.popover = true;
  if (is(el, 'dialog') && matches(el, ':modal')) kept.modal = true;
  if (is(el, 'input')) {
    const input = el as HTMLInputElement;
    if (input.type === 'checkbox' || input.type === 'radio') {
      kept.checked = input.checked;
      kept.indeterminate = input.indeterminate;
    } else if (input.type !== 'file') kept.value = input.value;
  } else if (is(el, 'textarea')) kept.value = (el as HTMLTextAreaElement).value;
  else if (is(el, 'select')) kept.selected = (el as HTMLSelectElement).selectedIndex;
  if (el.scrollTop || el.scrollLeft) kept.scroll = { top: el.scrollTop, left: el.scrollLeft };
  return Object.keys(kept).length ? kept : null;
}

function copyCanvas(from: HTMLCanvasElement, to: HTMLCanvasElement) {
  try {
    to.width = from.width;
    to.height = from.height;
    to.getContext('2d')?.drawImage(from, 0, 0);
  } catch {
    return;
  }
}

export type Snapshot = { html: string; shape: string[]; kept: [number, Kept][] };
export type Frozen = { place: () => void; lift: () => void; snapshot: () => Snapshot | null };

const UNCOPIABLE = 'iframe, video, audio, object, embed';
const flat = (nodes: Element[]) => nodes.flatMap((node) => [node, ...Array.from(node.querySelectorAll('*'))]);

function setValues(copy: Element, kept: Kept) {
  if (kept.value !== undefined) (copy as HTMLInputElement).value = kept.value;
  if (kept.checked !== undefined) (copy as HTMLInputElement).checked = kept.checked;
  if (kept.indeterminate) (copy as HTMLInputElement).indeterminate = true;
  if (kept.selected !== undefined) (copy as HTMLSelectElement).selectedIndex = kept.selected;
}

function settle(later: [Element, Kept][]) {
  for (const [copy, kept] of later) {
    try {
      if (kept.modal) {
        copy.removeAttribute('open');
        (copy as HTMLDialogElement).showModal();
      }
      if (kept.popover) (copy as HTMLElement).showPopover();
    } catch {
      if (kept.modal && !copy.hasAttribute('open')) copy.setAttribute('open', '');
    }
    if (kept.scroll) {
      copy.scrollTop = kept.scroll.top;
      copy.scrollLeft = kept.scroll.left;
    }
  }
}

type Nested = { tagName: string; children: ArrayLike<Nested> };
export const shapeOf = (nodes: ArrayLike<Nested>, depth = 0): string[] => Array.from(nodes).flatMap((node) => [`${depth} ${node.tagName}`, ...shapeOf(node.children, depth + 1)]);
export const sameShape = (a: string[], b: string[]) => a.length === b.length && a.every((t, i) => t === b[i]);

function parsed(doc: Document, html: string): Element[] {
  const holder = doc.createElement('template');
  holder.innerHTML = html;
  return Array.from(holder.content.children);
}

const HIDDEN_MS = 250;

export function whenShown(win: Pick<Window, 'requestAnimationFrame'>, then: (late: boolean) => void, now = Date.now): () => void {
  let asked = 0;
  return () => {
    if (asked) return;
    asked = now();
    win.requestAnimationFrame(() => {
      const late = now() - asked > HIDDEN_MS;
      asked = 0;
      then(late);
    });
  };
}

const holds = (el: Element, key: string) => Object.keys(el).some((name) => name.startsWith(key));

export function drawnBeside(body: Element, root: Element): Element[] {
  return Array.from(body.children).filter((node) => {
    const all = node === root ? [] : flat([node]);
    return all.some((el) => holds(el, '__reactFiber$') || holds(el, '_reactListening')) && !all.some((el) => holds(el, '__reactContainer$'));
  });
}

export function freezeCopy(container: Element, beside: Element[] = []): Frozen | null {
  const inside = container.children.length;
  const live = [...Array.from(container.children), ...beside];
  const from = flat(live);
  if (from.some((el) => el.shadowRoot || matches(el, UNCOPIABLE))) return null;
  const copies = live.map((node) => node.cloneNode(true) as Element);
  const to = flat(copies);
  if (from.length !== to.length) return null;
  const later: [Element, Kept][] = [];
  const keptAt: [number, Kept][] = [];
  let canvas = false;
  from.forEach((el, i) => {
    const copy = to[i];
    if (is(el, 'canvas')) {
      canvas = true;
      copyCanvas(el as HTMLCanvasElement, copy as HTMLCanvasElement);
    }
    const kept = keptOf(el);
    if (!kept) return;
    keptAt.push([i, kept]);
    setValues(copy, kept);
    if (kept.popover || kept.modal || kept.scroll) later.push([copy, kept]);
  });
  const snapshot = (): Snapshot | null => {
    if (canvas || beside.length) return null;
    try {
      const html = copies.map((node) => node.outerHTML).join('');
      const shape = shapeOf(copies);
      if (!sameShape(shape, shapeOf(parsed(container.ownerDocument, html)))) return null;
      return { html, shape, kept: keptAt.map(([i, kept]) => [i, { ...kept }]) };
    } catch {
      return null;
    }
  };
  return {
    place: () => {
      container.replaceChildren(...copies.slice(0, inside));
      container.ownerDocument.body.append(...copies.slice(inside));
      settle(later);
    },
    lift: () => copies.slice(inside).forEach((copy) => copy.remove()),
    snapshot,
  };
}

export const snapshotBytes = (snap: Snapshot): number => snap.html.length * 2 + snap.shape.length * 16 + snap.kept.length * 64;

export function placeSnapshot(container: Element, snap: Snapshot): (() => void) | null {
  let nodes: Element[];
  try {
    nodes = parsed(container.ownerDocument, snap.html);
  } catch {
    return null;
  }
  if (!sameShape(shapeOf(nodes), snap.shape)) return null;
  const all = flat(nodes);
  const later: [Element, Kept][] = [];
  for (const [i, kept] of snap.kept) {
    const copy = all[i];
    if (!copy) return null;
    setValues(copy, kept);
    if (kept.popover || kept.modal || kept.scroll) later.push([copy, kept]);
  }
  container.replaceChildren(...nodes);
  settle(later);
  const scrolled = later.filter(([, kept]) => kept.scroll);
  return () => {
    for (const [copy, kept] of scrolled) {
      copy.scrollTop = kept.scroll!.top;
      copy.scrollLeft = kept.scroll!.left;
    }
  };
}
