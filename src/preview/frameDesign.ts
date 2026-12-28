import { frameLocation, frameStorage } from './framePage.ts';

export const FRAME_NAMES = [
  'window', 'self', 'globalThis', 'document', 'location', 'flipbookPageLocation', 'history', 'navigator', 'screen', 'visualViewport',
  'localStorage', 'sessionStorage', 'customElements',
  'fetch', 'XMLHttpRequest', 'EventSource', 'WebSocket',
  'matchMedia', 'getComputedStyle', 'getSelection', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'scrollTo', 'scrollBy', 'open',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'CSS', 'CSSStyleSheet', 'Image', 'DOMRect', 'Range', 'NodeFilter',
  'Node', 'Element', 'HTMLElement', 'SVGElement', 'ShadowRoot', 'DocumentFragment', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'HTMLButtonElement', 'HTMLAnchorElement', 'HTMLIFrameElement', 'HTMLFormElement',
  'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'FocusEvent', 'InputEvent',
] as const;

type Page = Record<string, unknown>;
type Factory = (require: (name: string) => unknown, module: { exports: Page }, exports: Page, ...page: unknown[]) => void;

const quiet = {};
const pages = new WeakMap<object, Page>();

function pageOf(win: Page): Page {
  let page = pages.get(win);
  if (!page) {
    const location = win.location ? frameLocation(win as unknown as Window) : undefined;
    page = { window: win, self: win, globalThis: win, location, flipbookPageLocation: location, localStorage: frameStorage(win, 'localStorage'), sessionStorage: frameStorage(win, 'sessionStorage') };
    pages.set(win, page);
  }
  return page;
}

export function factoryOf(code: string, url: string): Factory {
  return new Function('require', 'module', 'exports', ...FRAME_NAMES, `return (function () {\n${code}\n}).call(this);\n//# sourceURL=${url}`) as Factory;
}

export function runInFrame(factory: Factory, win: Page, shared: Page): Page {
  const module = { exports: {} as Page };
  const require = (name: string) => {
    if (name in shared) return shared[name];
    if (name.startsWith('flipbook-style:')) return quiet;
    throw new Error(`"${name}" could not be loaded in the preview.`);
  };
  const page = pageOf(win);
  factory(require, module, module.exports, ...FRAME_NAMES.map((name) => (name in page ? page[name] : win[name])));
  return module.exports;
}
