type Answer = (request: { method: string; path: string }) => unknown;
export type Blocked = { kind: string; method: string; url: string };

const FROM_DESIGN = /\/__c\//;

export const blockedCalls: Blocked[] = [];

export function calledByDesign(stack: string | undefined): boolean {
  const [, caller] = String(stack || '').split('\n').filter((line) => /:\d+:\d+/.test(line));
  return !caller || FROM_DESIGN.test(caller);
}

const answerIn = (win: unknown, method: string, url: string): unknown => {
  const answers = (win as { __flipbookAnswers?: Answer }).__flipbookAnswers;
  if (!answers) return undefined;
  const at = new URL(url, 'http://design.local');
  return answers({ method, path: at.pathname + at.search });
};

export function guardNetwork(win: Window & typeof globalThis, { designsOnly = false } = {}) {
  const fromDesign = (stack: string | undefined) => designsOnly || calledByDesign(stack);
  if ((win as unknown as Record<string, unknown>).__flipbookGuarded) return;
  (win as unknown as Record<string, unknown>).__flipbookGuarded = true;
  (win as unknown as Record<string, unknown>).__flipbookBlocked = blockedCalls;
  const note = (kind: string, method: string, url: unknown) => {
    blockedCalls.push({ kind, method, url: String(url) });
    if (blockedCalls.length > 500) blockedCalls.shift();
  };
  const answerOf = (method: string, url: string) => answerIn(win, method, url);
  const realFetch = win.fetch;
  win.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
    if (!fromDesign(new Error().stack)) return realFetch.call(win, input, init);
    const request = typeof input === 'object' && 'url' in input ? input : null;
    const url = request ? request.url : String(input);
    const method = (init?.method || request?.method || 'GET').toUpperCase();
    note('fetch', method, url);
    const answer = answerOf(method, url);
    return answer === undefined ? new Promise<Response>(() => {}) : Promise.resolve(new Response(JSON.stringify(answer), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  };
  const RealXhr = win.XMLHttpRequest;
  win.XMLHttpRequest = class extends RealXhr {
    #design = false;
    #method = 'GET';
    #url = '';
    open(method: string, url: string | URL, ...rest: unknown[]) {
      this.#design = fromDesign(new Error().stack);
      this.#method = method.toUpperCase();
      this.#url = String(url);
      const answer = this.#design ? answerOf(this.#method, this.#url) : undefined;
      const at = answer === undefined ? url : `data:application/json,${encodeURIComponent(JSON.stringify(answer))}`;
      return (super.open as (...args: unknown[]) => void)(this.#design && answer !== undefined ? 'GET' : method, at, ...rest);
    }
    send(body?: Document | XMLHttpRequestBodyInit | null) {
      if (!this.#design) return super.send(body);
      note('xhr', this.#method, this.#url);
      if (answerOf(this.#method, this.#url) !== undefined) super.send();
    }
  };
  const RealSource = win.EventSource;
  win.EventSource = class extends RealSource {
    constructor(url: string | URL, init?: EventSourceInit) {
      const design = fromDesign(new Error().stack);
      super(design ? 'data:text/event-stream,' : url, init);
      if (!design) return;
      note('eventsource', 'GET', url);
      this.close();
    }
  };
  const RealSocket = win.WebSocket;
  win.WebSocket = class extends RealSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      if (fromDesign(new Error().stack)) {
        note('websocket', 'GET', url);
        throw new DOMException('Flipbook does not let a design open a socket.', 'SecurityError');
      }
      super(url, protocols);
    }
  };
  const beacon = win.navigator.sendBeacon?.bind(win.navigator);
  if (beacon) {
    Object.defineProperty(win.navigator, 'sendBeacon', {
      configurable: true,
      value: function (url: string | URL, data?: BodyInit | null) {
        if (!fromDesign(new Error().stack)) return beacon(url, data);
        note('beacon', 'POST', url);
        return true;
      },
    });
  }
}
