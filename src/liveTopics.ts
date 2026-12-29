export type Topic = 'tokens' | 'standards' | 'product' | 'artifacts' | 'checks' | 'runs' | 'board' | 'flows' | 'app';
export const ALL_TOPICS: Topic[] = ['tokens', 'standards', 'product', 'artifacts', 'checks', 'runs', 'board', 'flows', 'app'];

const has = (topics: Set<Topic>, ...any: Topic[]) => any.some((t) => topics.has(t));
export const readsProject = (topics: Set<Topic>) => has(topics, 'tokens', 'standards', 'product', 'artifacts', 'flows', 'app');
export const asksForChecks = (topics: Set<Topic>) => has(topics, 'checks', 'artifacts', 'app');

export const DUE_AGAIN_MS = 10_000;
export const NOTHING_NEW_MS = 120_000;
export const missedChecks = (s: { due: boolean; queued: number; working: boolean; askedAt: number; nothingNew?: boolean; now: number }) => s.due && !s.queued && !s.working && s.now - s.askedAt >= (s.nothingNew ? NOTHING_NEW_MS : DUE_AGAIN_MS);
