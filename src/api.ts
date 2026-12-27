const answers = new Map<string, { etag: string; data: unknown }>();
const MAX_ANSWERS = 64;
const inFlight = new Map<string, Promise<unknown>>();

export function api<T = any>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  if (method !== 'GET') {
    inFlight.clear();
    return request<T>(method, path, body).finally(() => inFlight.clear());
  }
  const pending = inFlight.get(path);
  if (pending) return pending as Promise<T>;
  const p: Promise<T> = request<T>('GET', path).finally(() => {
    if (inFlight.get(path) === p) inFlight.delete(path);
  });
  inFlight.set(path, p);
  return p;
}

async function request<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  const get = method === 'GET';
  const kept = get ? answers.get(path) : undefined;
  const headers: Record<string, string> = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (kept) headers['If-None-Match'] = kept.etag;
  const res = await fetch(`/api/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    cache: get ? 'no-store' : undefined,
  });
  if (res.status === 304 && kept) {
    answers.delete(path);
    answers.set(path, kept);
    return kept.data as T;
  }
  const data = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), data.skip ? { skip: data.skip } : {});
  const etag = res.headers.get('ETag');
  if (get && etag) {
    answers.delete(path);
    answers.set(path, { etag, data });
    if (answers.size > MAX_ANSWERS) answers.delete(answers.keys().next().value as string);
  }
  const step = res.headers.get('X-Flipbook-Step');
  return (step ? { ...data, step } : data) as T;
}

let workspaceAnswer: Promise<unknown> | null = null;
export function getWorkspace<T = any>(): Promise<T> {
  if (!workspaceAnswer) {
    workspaceAnswer = api('GET', 'workspace');
    workspaceAnswer.catch(() => {
      workspaceAnswer = null;
    });
  }
  return workspaceAnswer as Promise<T>;
}

export type DesignGuide = { on: boolean; source: 'built-in' | 'workspace'; text: string; file: string | null };

export type BackgroundChecks = { on: boolean; ready: boolean; running: boolean; browser: string | null; env?: boolean; problem?: string; own?: boolean };

