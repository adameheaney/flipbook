export type Against = Record<string, unknown>;
export type DueItem = { kind: string; name: string; against: Against; first?: boolean; linked?: boolean };
export type ApprovedJob = DueItem & { key: string };

export const RECHECK_DEBOUNCE_MS = 1_000;
export const RECHECK_LONGEST_MS = 3_000;
const FINISHED_MS = 60_000;
export const LINKED_AT_ONCE = 8;

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function againstHash(against: unknown): string {
  const text = stable(against);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export const approvedKey = (kind: string, name: string, against: unknown) => `${kind}/${name}/${againstHash(against)}`;

export type RecheckKeys = { has: (key: string) => boolean; start: (key: string) => void; release: (key: string) => void; finish: (key: string, now: number) => void; finishedSince: (key: string, asked: number) => boolean; giveUp: (key: string) => void; again: (key: string) => void };

export function recheckKeys(): RecheckKeys {
  const busy = new Set<string>();
  const failed = new Set<string>();
  const finished = new Map<string, number>();
  return {
    has: (key) => busy.has(key) || failed.has(key),
    start: (key) => {
      busy.add(key);
    },
    release: (key) => {
      busy.delete(key);
    },
    finish: (key, now) => {
      busy.delete(key);
      for (const [old, at] of finished) if (now - at > FINISHED_MS) finished.delete(old);
      finished.set(key, now);
    },
    finishedSince: (key, asked) => (finished.get(key) ?? -Infinity) >= asked,
    giveUp: (key) => {
      busy.delete(key);
      failed.add(key);
    },
    again: (key) => void failed.delete(key),
  };
}

export function approvedJobs(items: unknown, taken: { has: (key: string) => boolean }): ApprovedJob[] {
  if (!Array.isArray(items)) return [];
  const out: ApprovedJob[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!item || typeof item.kind !== 'string' || typeof item.name !== 'string' || !item.against || typeof item.against !== 'object') continue;
    const key = approvedKey(item.kind, item.name, item.against);
    if (taken.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: item.kind, name: item.name, against: item.against, key, ...(item.first ? { first: true } : {}), ...(item.linked ? { linked: true } : {}) });
  }
  return out;
}

export const checksQuickly = (job: { linked?: boolean }, tries: number) => Boolean(job.linked) && tries === 0;

export const askIn = (now: number, askedSince: number, firstAsk = false) => (firstAsk ? 0 : Math.max(0, Math.min(RECHECK_DEBOUNCE_MS, askedSince + RECHECK_LONGEST_MS - now)));

export const isOpen = (job: { kind: string; name: string }, open: string) => `${job.kind}/${job.name}` === open;

export function nextUp<T extends { kind: string; name: string; first?: boolean }>(queue: T[], open: string, showcase = false): T[] {
  const may = (j: T) => !showcase || Boolean(j.first);
  const opened = queue.findIndex((j) => isOpen(j, open) && may(j));
  const at = opened < 0 && showcase ? queue.findIndex(may) : opened;
  return at > 0 ? [queue[at], ...queue.slice(0, at), ...queue.slice(at + 1)] : queue;
}

export function takeJob(queue: ApprovedJob[], running: number, alone: (job: ApprovedJob) => boolean = () => false): ApprovedJob | null {
  if (running >= LINKED_AT_ONCE) return null;
  const at = running ? queue.findIndex((j) => j.linked && !alone(j)) : queue.length ? 0 : -1;
  return at < 0 ? null : queue.splice(at, 1)[0];
}

export type Quiet = { visible: boolean; idle: boolean; waiting: number; running: number; designBusy: boolean; showing: boolean; showcase?: boolean; first?: boolean };

export const mayRecheck = (s: Quiet) => s.visible && s.idle && s.waiting === 0 && s.running === 0 && !s.designBusy && !s.showing && (!s.showcase || Boolean(s.first));

