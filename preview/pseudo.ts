const RE = /(?<!\\):(hover|focus-visible|focus-within|focus|active)(?![\w-])/g;
const done = new WeakSet<CSSStyleSheet>();

export const forcedSelector = (selector: string) => selector.replace(RE, (_, p) => (p === 'hover' || p === 'active' ? `:is(.pseudo-${p}, .pseudo-${p} *)` : `[data-pv-${p}]`));

type Container = { cssRules: CSSRuleList; insertRule(rule: string, index?: number): number };

function walk(container: Container) {
  let rules: CSSRuleList;
  try {
    rules = container.cssRules;
  } catch {
    return;
  }
  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i] as CSSRule & Partial<Container> & { selectorText?: string };
    if (rule.cssRules && rule.insertRule) walk(rule as Container);
    const selector = rule.selectorText;
    if (!selector || selector.includes('.pseudo-') || selector.includes('[data-pv-') || !selector.match(RE)) continue;
    const text = rule.cssText;
    try {
      container.insertRule(forcedSelector(selector) + ' ' + text.slice(text.indexOf('{')), i + 1);
    } catch {
    }
  }
}

function scan(doc: Document) {
  for (const sheet of Array.from(doc.styleSheets)) {
    if (done.has(sheet)) continue;
    done.add(sheet);
    walk(sheet);
  }
}

export function installPseudoStates(doc: Document = document): () => void {
  scan(doc);
  const seen = new MutationObserver(() => scan(doc));
  seen.observe(doc.head, { childList: true, subtree: true, characterData: true });
  return () => seen.disconnect();
}

export const REACTIONS = ['hover', 'focus-visible', 'active'] as const;
export type Reaction = (typeof REACTIONS)[number];
const FAMILY: Record<Reaction, RegExp> = { hover: /(?<!\\):hover(?![\w-])/, 'focus-visible': /(?<!\\):focus(?:-visible|-within)?(?![\w-])/, active: /(?<!\\):active(?![\w-])/ };

export const restSelector = (selector: string) => selector.replace(RE, ':is(*)').replace(/::[\w-]+(?:\([^)]*\))?/g, '');
export const nestedSelector = (selector: string, parent: string) => (!parent ? selector : selector.includes('&') ? selector.replaceAll('&', `:is(${parent})`) : `:is(${parent}) ${selector}`);

export function reactionsOf(stage: Element): Reaction[] {
  const doc = stage.ownerDocument;
  const found = new Set<Reaction>();
  const look = (rules: CSSRuleList, parent: string) => {
    for (const rule of Array.from(rules) as (CSSRule & { selectorText?: string; style?: CSSStyleDeclaration; cssRules?: CSSRuleList })[]) {
      const selector = rule.selectorText ? nestedSelector(rule.selectorText, parent) : parent;
      if (rule.cssRules?.length) look(rule.cssRules, selector);
      if (!selector || !rule.style?.length || selector.includes('.pseudo-') || selector.includes('[data-pv-')) continue;
      const open = REACTIONS.filter((r) => !found.has(r) && FAMILY[r].test(selector));
      if (!open.length) continue;
      try {
        if (stage.querySelector(restSelector(selector))) for (const r of open) found.add(r);
      } catch {
      }
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) {
    try {
      look(sheet.cssRules, '');
    } catch {
    }
  }
  if (!stage.querySelector(FOCUSABLE)) found.delete('focus-visible');
  return REACTIONS.filter((r) => found.has(r));
}

export const FOCUS_PSEUDOS = ['focus-visible', 'focus', 'focus-within'];
const FOCUSABLE = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [tabindex], [contenteditable="true"]';
const OFF = ':disabled, [aria-disabled="true"], [inert], [inert] *, [hidden], [hidden] *';

export function focusTarget(stage: Element, named?: string): Element | null {
  if (named) {
    try {
      const el = stage.querySelector(named);
      if (el) return el;
    } catch {
    }
  }
  const all = Array.from(stage.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.matches(OFF) && el.getAttribute('tabindex') !== '-1');
  const first = all[0];
  if (first instanceof (stage.ownerDocument.defaultView as any).HTMLInputElement && (first as HTMLInputElement).type === 'radio' && !(first as HTMLInputElement).checked) {
    const checked = all.find((el) => (el as HTMLInputElement).type === 'radio' && (el as HTMLInputElement).name === (first as HTMLInputElement).name && (el as HTMLInputElement).checked);
    if (checked) return checked;
  }
  return first || stage.querySelector('[tabindex="-1"]') || stage.firstElementChild;
}

const MARKS = FOCUS_PSEUDOS.map((p) => `data-pv-${p}`);

export function clearFocus(stage: Element) {
  for (const attr of MARKS) for (const el of Array.from(stage.querySelectorAll(`[${attr}]`))) el.removeAttribute(attr);
}

export function markFocus(stage: Element, named?: string) {
  const target = focusTarget(stage, named);
  const own = MARKS;
  const marked = stage.querySelectorAll('[data-pv-focus]');
  if (target && marked.length === 1 && marked[0] === target && own.every((a) => target.hasAttribute(a))) return;
  clearFocus(stage);
  if (!target) return;
  for (const attr of own) target.setAttribute(attr, '');
  for (let n = target.parentElement; n && n !== stage && stage.contains(n); n = n.parentElement) n.setAttribute('data-pv-focus-within', '');
}
