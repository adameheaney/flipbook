export const slashId = (p: string) => p.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();

export const tokensVersion = (version: string) => version.split('-')[0];

export function boundedOnce<T>(max: number) {
  const kept = new Map<string, Promise<T>>();
  const once = (key: string, load: () => Promise<T>): Promise<T> => {
    const had = kept.get(key);
    if (had) {
      kept.delete(key);
      kept.set(key, had);
      return had;
    }
    const p = load();
    kept.set(key, p);
    p.catch(() => {
      if (kept.get(key) === p) kept.delete(key);
    });
    while (kept.size > max) kept.delete(kept.keys().next().value as string);
    return p;
  };
  return { once, forget: (key: string) => void kept.delete(key), clear: () => kept.clear(), size: () => kept.size };
}

export const RUNTIME_STYLES = 'style[data-styled],style[data-styled-version],style[data-emotion],style[data-jss],style#_goober,style[data-stitches]';

export const EDITED_STYLES = 'style[data-jss]';

export const isRuntimeStyle = (node: Node | null | undefined): boolean => Boolean(node && node.nodeName === 'STYLE' && (node as Element).matches?.(RUNTIME_STYLES));

export function sheetText(el: { textContent: string | null; sheet?: { cssRules?: ArrayLike<{ cssText: string }> } | null }): string {
  const rules = el.sheet?.cssRules;
  const fromRules = rules ? Array.from(rules).map((r) => r.cssText).join('\n') : '';
  return fromRules.length > (el.textContent || '').length ? fromRules : el.textContent || '';
}

type HeldDoc = { head: { querySelector: (selector: string) => Element | null; insertBefore: (el: HTMLStyleElement, before: Element | null) => unknown }; createElement: (tag: 'style') => HTMLStyleElement };

export function holdStyles(doc: HeldDoc, before: { el: HTMLStyleElement; text: string }[]): HTMLStyleElement[] {
  const lost = before.filter(({ el, text }) => text && (!el.isConnected || sheetText(el).length < text.length));
  const first = doc.head.querySelector(RUNTIME_STYLES);
  return lost.map(({ text }) => {
    const el = doc.createElement('style');
    el.dataset.held = '';
    el.textContent = text;
    doc.head.insertBefore(el, first);
    return el;
  });
}

type RuleSheet = { ownerNode?: unknown; cssRules: { length: number }; insertRule: (rule: string, index?: number) => number };

export function hearRules(proto: RuleSheet, heard: (sheet: RuleSheet, rule: string, at: number) => void) {
  const { insertRule } = proto;
  proto.insertRule = function (this: RuleSheet, rule, index) {
    const at = insertRule.call(this, rule, index);
    if (isRuntimeStyle(this.ownerNode as Node | null)) heard(this, rule, at);
    return at;
  };
}

export function hearSheets(proto: object, names: string[], heard: (sheet: CSSStyleSheet) => void) {
  const methods = proto as Record<string, (...args: unknown[]) => unknown>;
  for (const name of names) {
    const change = methods[name];
    if (typeof change !== 'function') continue;
    methods[name] = function (this: { parentStyleSheet?: CSSStyleSheet | null }, ...args) {
      const done = change.apply(this, args);
      const sheet = 'ownerNode' in this ? (this as unknown as CSSStyleSheet) : this.parentStyleSheet;
      if (sheet && isRuntimeStyle(sheet.ownerNode as Node | null)) heard(sheet);
      return done;
    };
  }
}

export function copyRule(from: RuleSheet, to: RuleSheet | null | undefined, rule: string, at: number): boolean {
  if (!to || to.cssRules.length !== from.cssRules.length - 1) return false;
  try {
    to.insertRule(rule, at);
    return true;
  } catch {
    return false;
  }
}

export function touchesRuntimeStyle(record: Pick<MutationRecord, 'target' | 'addedNodes' | 'removedNodes'>): boolean {
  if (isRuntimeStyle(record.target) || isRuntimeStyle(record.target.parentNode)) return true;
  for (const n of Array.from(record.addedNodes)) if (isRuntimeStyle(n)) return true;
  for (const n of Array.from(record.removedNodes)) if (isRuntimeStyle(n)) return true;
  return false;
}
