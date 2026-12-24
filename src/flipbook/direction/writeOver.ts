import type { Project } from '../../types';
import type { Env, LiveStore } from '../shell/live';

type Field = 'product' | 'designBrief' | 'standards';
type Written = { step?: string; same?: true };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export async function writeOver<F extends Field>(tools: { api: Pick<Env, 'put'>; live: Pick<LiveStore, 'retry' | 'get'> }, path: string, field: F, make: (now: Project[F]) => Project[F] | null): Promise<Written | null> {
  const { api, live } = tools;
  const read = async () => {
    const read = await live.retry();
    if (!read && live.get().stopped) throw new TypeError('Flipbook didn’t answer, so nothing changed.');
    if (!read) throw new Error('Flipbook couldn’t read your workspace just now, so nothing was saved. Try again.');
    return live.get().project![field];
  };
  const send = async (was: Project[F]): Promise<Written | null> => {
    const next = make(was);
    if (next === null) return null;
    return same(next, was) ? { same: true } : api.put<Written>(path, { [field]: next, was });
  };
  const was = await read();
  const written = await send(was).catch(async (e) => {
    const now = await read();
    if (same(now, was)) throw e;
    return send(now);
  });
  if (written && !written.same) await live.retry();
  return written;
}
