import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eventsUrl, subscribeEvents } from '../src/sharedEvents.ts';

function createHarness() {
  const sources = [];
  const channels = new Map();
  const locks = new Map();
  const timers = [];
  const pageHideListeners = new Set();

  const createEventSource = (url) => {
    const src = {
      url,
      readyState: 0,
      closed: false,
      onmessage: null,
      onopen: null,
      onerror: null,
      close() {
        src.closed = true;
        src.readyState = 2;
      },
      emitOpen() {
        src.readyState = 1;
        src.onopen?.();
      },
      emitMessage(data) {
        src.onmessage?.({ data: JSON.stringify(data) });
      },
      emitError(closed = false) {
        src.readyState = closed ? 2 : 0;
        src.onerror?.();
      },
    };
    sources.push(src);
    return src;
  };

  const createChannel = (name) => {
    let set = channels.get(name);
    if (!set) {
      set = new Set();
      channels.set(name, set);
    }
    const ch = {
      onmessage: null,
      postMessage(message) {
        for (const peer of set) {
          if (peer !== ch) peer.onmessage?.({ data: message });
        }
      },
      close() {
        set.delete(ch);
      },
    };
    set.add(ch);
    return ch;
  };

  const requestLock = (name, options, callback) => {
    let state = locks.get(name);
    if (!state) {
      state = { held: false, queue: [] };
      locks.set(name, state);
    }
    const runNext = () => {
      if (state.held) return;
      while (state.queue.length) {
        const entry = state.queue.shift();
        if (entry.aborted) continue;
        state.held = true;
        Promise.resolve()
          .then(() => entry.callback())
          .finally(() => {
            state.held = false;
            entry.resolve();
            runNext();
          });
        return;
      }
    };
    return new Promise((resolve, reject) => {
      const entry = { callback, resolve, aborted: false };
      if (options?.signal) {
        if (options.signal.aborted) {
          reject(new Error('Aborted'));
          return;
        }
        options.signal.addEventListener('abort', () => {
          entry.aborted = true;
          reject(new Error('Aborted'));
        });
      }
      state.queue.push(entry);
      runNext();
    });
  };

  const setTimeout = (fn, ms) => {
    const id = { fn, ms, cleared: false };
    timers.push(id);
    return id;
  };
  const clearTimeout = (id) => {
    if (id) id.cleared = true;
  };
  const onPageHide = (fn) => {
    pageHideListeners.add(fn);
    return () => pageHideListeners.delete(fn);
  };
  const triggerPageHide = () => {
    for (const fn of [...pageHideListeners]) fn();
  };

  return {
    sources,
    timers,
    triggerPageHide,
    env: { createEventSource, createChannel, requestLock, setTimeout, clearTimeout, onPageHide, retryMs: 1234 },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('sharedEvents', () => {
  it('builds the events URL per role', () => {
    assert.equal(eventsUrl('app'), '/api/events');
    assert.equal(eventsUrl('view'), '/api/events?role=view');
    assert.equal(eventsUrl('checker'), '/api/events?role=checker');
  });

  it('shares one EventSource across multiple tabs of the same role', async () => {
    const h = createHarness();
    const aMessages = [];
    const bMessages = [];
    let aOpen = 0;
    let bOpen = 0;
    let bErrors = 0;

    const unsubA = subscribeEvents(
      'app',
      {
        onMessage: (d) => aMessages.push(d),
        onOpen: () => aOpen++,
      },
      h.env,
    );
    await flush();

    assert.equal(h.sources.length, 1);
    assert.equal(h.sources[0].url, '/api/events');
    h.sources[0].emitOpen();
    h.sources[0].emitMessage({ workspace: { root: '/w' } });

    const unsubB = subscribeEvents(
      'app',
      {
        onMessage: (d) => bMessages.push(d),
        onOpen: () => bOpen++,
        onError: () => bErrors++,
      },
      h.env,
    );
    await flush();

    assert.equal(h.sources.length, 1);
    assert.equal(aOpen, 1);
    assert.equal(bOpen, 1);
    assert.deepEqual(bMessages, [{ workspace: { root: '/w' } }]);

    h.sources[0].emitMessage({ topics: ['runs'] });
    assert.deepEqual(aMessages, [{ workspace: { root: '/w' } }, { topics: ['runs'] }]);
    assert.deepEqual(bMessages, [{ workspace: { root: '/w' } }, { topics: ['runs'] }]);

    h.sources[0].emitError(false);
    assert.equal(bErrors, 1);

    unsubB();
    unsubA();
  });

  it('hands leadership to a waiting follower when the leader closes', async () => {
    const h = createHarness();
    const bMessages = [];
    let bOpen = 0;

    const unsubA = subscribeEvents('app', { onMessage: () => {} }, h.env);
    await flush();
    h.sources[0].emitOpen();

    const unsubB = subscribeEvents(
      'app',
      {
        onMessage: (d) => bMessages.push(d),
        onOpen: () => bOpen++,
      },
      h.env,
    );
    await flush();
    assert.equal(h.sources.length, 1);
    assert.equal(bOpen, 1);

    unsubA();
    await flush();
    await flush();

    assert.equal(h.sources[0].closed, true);
    assert.equal(h.sources.length, 2);
    h.sources[1].emitOpen();
    h.sources[1].emitMessage({ topics: ['tokens'] });
    assert.equal(bOpen, 2);
    assert.deepEqual(bMessages, [{ topics: ['tokens'] }]);

    unsubB();
  });

  it('isolates app and view roles onto separate shared streams', async () => {
    const h = createHarness();
    const unsubApp = subscribeEvents('app', { onMessage: () => {} }, h.env);
    const unsubView1 = subscribeEvents('view', { onMessage: () => {} }, h.env);
    const unsubView2 = subscribeEvents('view', { onMessage: () => {} }, h.env);
    await flush();

    assert.equal(h.sources.length, 2);
    assert.deepEqual(
      h.sources.map((s) => s.url),
      ['/api/events', '/api/events?role=view'],
    );

    unsubView2();
    unsubView1();
    unsubApp();
  });

  it('reconnects after a closed error and releases on pagehide', async () => {
    const h = createHarness();
    const unsub = subscribeEvents('app', { onMessage: () => {} }, h.env);
    await flush();

    assert.equal(h.sources.length, 1);
    h.sources[0].emitError(true);
    assert.equal(h.sources[0].closed, true);
    assert.equal(h.timers.length, 1);
    assert.equal(h.timers[0].ms, 1234);

    h.timers[0].fn();
    assert.equal(h.sources.length, 2);

    h.triggerPageHide();
    assert.equal(h.sources[1].closed, true);
    unsub();
  });

  it('falls back to a direct EventSource when BroadcastChannel or locks are unavailable', () => {
    const h = createHarness();
    const received = [];
    const unsub = subscribeEvents(
      'app',
      { onMessage: (d) => received.push(d) },
      { ...h.env, createChannel: undefined, requestLock: undefined },
    );

    assert.equal(h.sources.length, 1);
    h.sources[0].emitMessage({ topics: ['artifacts'] });
    assert.deepEqual(received, [{ topics: ['artifacts'] }]);
    unsub();
    assert.equal(h.sources[0].closed, true);
  });

  it('does not replay workspace to existing followers when a third tab joins', async () => {
    const h = createHarness();
    const bMessages = [];
    const cMessages = [];
    let bOpen = 0;
    let cOpen = 0;

    const unsubA = subscribeEvents('app', { onMessage: () => {} }, h.env);
    await flush();
    h.sources[0].emitOpen();
    h.sources[0].emitMessage({ workspace: { root: '/w' } });

    const unsubB = subscribeEvents(
      'app',
      { onMessage: (d) => bMessages.push(d), onOpen: () => bOpen++ },
      h.env,
    );
    await flush();
    assert.equal(bMessages.length, 1);
    assert.equal(bOpen, 1);

    const unsubC = subscribeEvents(
      'app',
      { onMessage: (d) => cMessages.push(d), onOpen: () => cOpen++ },
      h.env,
    );
    await flush();
    assert.equal(bMessages.length, 1);
    assert.equal(bOpen, 1);
    assert.deepEqual(cMessages, [{ workspace: { root: '/w' } }]);
    assert.equal(cOpen, 1);

    unsubC();
    unsubB();
    unsubA();
  });

  it('skips an unsubscribed waiting follower and promotes the next waiter', async () => {
    const h = createHarness();
    const cMessages = [];
    const unsubA = subscribeEvents('app', { onMessage: () => {} }, h.env);
    await flush();
    const unsubB = subscribeEvents('app', { onMessage: () => {} }, h.env);
    const unsubC = subscribeEvents('app', { onMessage: (d) => cMessages.push(d) }, h.env);
    await flush();

    unsubB();
    unsubA();
    await flush();
    await flush();

    assert.equal(h.sources.length, 2);
    h.sources[1].emitMessage({ topics: ['checks'] });
    assert.deepEqual(cMessages, [{ topics: ['checks'] }]);
    unsubC();
  });

  it('propagates down/up reconnect cycles and ignores malformed JSON', async () => {
    const h = createHarness();
    const bMessages = [];
    let bOpen = 0;
    const bErrors = [];

    const unsubA = subscribeEvents('app', { onMessage: () => {} }, h.env);
    await flush();
    h.sources[0].emitOpen();

    const unsubB = subscribeEvents(
      'app',
      {
        onMessage: (d) => bMessages.push(d),
        onOpen: () => bOpen++,
        onError: (closed) => bErrors.push(closed),
      },
      h.env,
    );
    await flush();
    assert.equal(bOpen, 1);

    h.sources[0].onmessage?.({ data: '{not-json' });
    assert.deepEqual(bMessages, []);

    h.sources[0].emitError(true);
    assert.deepEqual(bErrors, [true]);

    h.timers[0].fn();
    h.sources[1].emitOpen();
    assert.equal(bOpen, 2);

    unsubB();
    unsubA();
  });

  it('falls back to a direct EventSource when requestLock rejects', async () => {
    const h = createHarness();
    const received = [];
    const unsub = subscribeEvents(
      'app',
      { onMessage: (d) => received.push(d) },
      { ...h.env, requestLock: () => Promise.reject(new Error('SecurityError')) },
    );
    await flush();

    assert.equal(h.sources.length, 1);
    h.sources[0].emitMessage({ topics: ['runs'] });
    assert.deepEqual(received, [{ topics: ['runs'] }]);
    unsub();
  });
});
