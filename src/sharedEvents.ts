export type EventsRole = 'app' | 'view' | 'checker';

export type EventSourceLike = {
  readyState: number;
  onmessage: ((event: { data: string }) => void) | null;
  onopen: (() => void) | null;
  onerror: (() => void) | null;
  close: () => void;
};

export type ChannelLike = {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage: (message: unknown) => void;
  close: () => void;
};

export type LockRequest = (
  name: string,
  options: { signal?: AbortSignal },
  callback: () => Promise<void>,
) => Promise<unknown>;

export type SharedEventsEnv = {
  createEventSource?: (url: string) => EventSourceLike;
  createChannel?: (name: string) => ChannelLike;
  requestLock?: LockRequest;
  setTimeout?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout?: (id: ReturnType<typeof setTimeout> | undefined) => void;
  onPageHide?: (fn: () => void) => () => void;
  retryMs?: number;
};

export type EventHandlers = {
  onMessage: (data: unknown) => void;
  onOpen?: () => void;
  onError?: (closed: boolean) => void;
};

type BusMessage =
  | { type: 'hello'; id: string }
  | { type: 'open' }
  | { type: 'error'; closed: boolean }
  | { type: 'message'; data: unknown }
  | { type: 'state'; to: string; open: boolean; workspace: unknown };

const EVENT_SOURCE_CLOSED = 2;
const DEFAULT_RETRY_MS = 3000;
let nextId = 1;

export function eventsUrl(role: EventsRole): string {
  return role === 'app' ? '/api/events' : `/api/events?role=${role}`;
}

function defaultEnv(): Required<Pick<SharedEventsEnv, 'setTimeout' | 'clearTimeout' | 'onPageHide' | 'retryMs'>> &
  Pick<SharedEventsEnv, 'createEventSource' | 'createChannel' | 'requestLock'> {
  return {
    createEventSource:
      typeof EventSource !== 'undefined' ? (url) => new EventSource(url) as unknown as EventSourceLike : undefined,
    createChannel:
      typeof BroadcastChannel !== 'undefined' ? (name) => new BroadcastChannel(name) as unknown as ChannelLike : undefined,
    requestLock:
      typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function'
        ? (name, options, cb) => navigator.locks.request(name, options, cb)
        : undefined,
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    onPageHide: (fn) => {
      if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => {};
      window.addEventListener('pagehide', fn);
      return () => window.removeEventListener('pagehide', fn);
    },
    retryMs: DEFAULT_RETRY_MS,
  };
}

export function subscribeEvents(role: EventsRole, handlers: EventHandlers, overrides: SharedEventsEnv = {}): () => void {
  const base = defaultEnv();
  const createEventSource = 'createEventSource' in overrides ? overrides.createEventSource : base.createEventSource;
  if (!createEventSource) return () => {};
  const createChannel = 'createChannel' in overrides ? overrides.createChannel : base.createChannel;
  const requestLock = 'requestLock' in overrides ? overrides.requestLock : base.requestLock;
  const schedule = overrides.setTimeout ?? base.setTimeout;
  const cancel = overrides.clearTimeout ?? base.clearTimeout;
  const onPageHide = overrides.onPageHide ?? base.onPageHide;
  const retryMs = overrides.retryMs ?? base.retryMs;

  const clientId = `${Date.now()}-${nextId++}`;
  const url = eventsUrl(role);
  const channelName = `studio:events:${role}`;
  let disposed = false;
  let source: EventSourceLike | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let isLeader = false;
  let leaderOpen = false;
  let followerOpen = false;
  let followerSawWorkspace = false;
  let lastWorkspace: unknown = null;
  let channel: ChannelLike | null = null;
  let releaseLock: (() => void) | null = null;
  const lockAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;

  const post = (msg: BusMessage) => {
    if (!channel || disposed) return;
    try {
      channel.postMessage(msg);
    } catch {
    }
  };

  const closeChannel = () => {
    if (!channel) return;
    channel.onmessage = null;
    channel.close();
    channel = null;
  };

  const closeSource = () => {
    cancel(retryTimer);
    retryTimer = undefined;
    if (!source) return;
    const current = source;
    source = null;
    current.onmessage = null;
    current.onopen = null;
    current.onerror = null;
    current.close();
  };

  const connectDirect = () => {
    if (disposed) return;
    closeSource();
    const next = createEventSource(url);
    source = next;
    next.onmessage = (event) => {
      if (disposed || source !== next) return;
      let data: unknown;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      if (data && typeof data === 'object' && 'workspace' in data) lastWorkspace = data;
      if (isLeader) post({ type: 'message', data });
      handlers.onMessage(data);
    };
    next.onopen = () => {
      if (disposed || source !== next) return;
      leaderOpen = true;
      if (isLeader) post({ type: 'open' });
      handlers.onOpen?.();
    };
    next.onerror = () => {
      if (disposed || source !== next) return;
      leaderOpen = false;
      const closed = next.readyState === EVENT_SOURCE_CLOSED;
      if (isLeader) post({ type: 'error', closed });
      if (closed) {
        closeSource();
        retryTimer = schedule(() => {
          retryTimer = undefined;
          connectDirect();
        }, retryMs);
      }
      handlers.onError?.(closed);
    };
  };

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    unsubPageHide();
    closeSource();
    closeChannel();
    if (releaseLock) {
      const done = releaseLock;
      releaseLock = null;
      done();
    } else {
      lockAbort?.abort();
    }
  };

  const unsubPageHide = onPageHide(cleanup);

  if (!createChannel || !requestLock) {
    connectDirect();
    return cleanup;
  }

  try {
    channel = createChannel(channelName);
  } catch {
    connectDirect();
    return cleanup;
  }

  channel.onmessage = (event) => {
    if (disposed) return;
    const msg = event.data as BusMessage | null;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'hello') {
      if (isLeader) post({ type: 'state', to: msg.id, open: leaderOpen, workspace: lastWorkspace });
      return;
    }
    if (isLeader) return;
    if (msg.type === 'state') {
      if (msg.to !== clientId) return;
      if (msg.open && !followerOpen) {
        followerOpen = true;
        handlers.onOpen?.();
      }
      if (msg.workspace && !followerSawWorkspace) {
        followerSawWorkspace = true;
        handlers.onMessage(msg.workspace);
      }
      return;
    }
    if (msg.type === 'open') {
      followerOpen = true;
      handlers.onOpen?.();
      return;
    }
    if (msg.type === 'error') {
      followerOpen = false;
      handlers.onError?.(msg.closed);
      return;
    }
    if (msg.type === 'message') {
      if (msg.data && typeof msg.data === 'object' && 'workspace' in msg.data) followerSawWorkspace = true;
      handlers.onMessage(msg.data);
    }
  };

  post({ type: 'hello', id: clientId });

  const lockOptions = lockAbort ? { signal: lockAbort.signal } : {};
  Promise.resolve(
    requestLock(channelName, lockOptions, () => {
      if (disposed) return Promise.resolve();
      isLeader = true;
      connectDirect();
      return new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
    }),
  ).catch(() => {
    if (disposed || lockAbort?.signal.aborted) return;
    closeChannel();
    connectDirect();
  });

  return cleanup;
}
