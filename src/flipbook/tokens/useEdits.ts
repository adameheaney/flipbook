import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Token } from '../../types';
import { useDoing } from '../item/useDoing';
import { useTools } from '../shell/context';
import { undoSaid } from '../shell/undoing';
import { failed } from '../ui/failed';
import { niceName } from './sheets';
import { setValue, untouched, type Draft } from './edits';
import { sayValue } from './paint';

const REST = 350;
type Raw = Record<string, unknown>;
type Change = { make: (raw: Raw) => Raw; note: string; text: string; paths: string[]; base?: Token[]; after?: () => void; undone?: () => void };
const same = (a: Draft, b: Draft) => a.path === b.path && a.mode === b.mode;

export function useEdits(again: () => Promise<void>) {
  const { api, live, toasts, undoing } = useTools();
  const { back, undoStep } = useDoing(again);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef<Draft | null>(null);
  const queued = useRef<Draft[]>([]);
  const bases = useRef(new Map<string, Token[]>());
  const refused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dropRef = useRef(() => {});
  const backs = useRef({ back, undoStep });
  backs.current = { back, undoStep };

  const write = useCallback(
    async ({ make, note, text, paths, base, after, undone }: Change) => {
      const moved = () => new Error('This token was changed somewhere else at the same moment, so your change wasn’t saved.');
      const send = (t: { raw: Raw; hash: string }) => api.put<{ step?: string }>('tokens', { raw: make(t.raw), note, hash: t.hash });
      const had = live.get().project!.tokens;
      if (base && !untouched(base, had.flat, paths)) throw moved();
      const { step } = await send(had).catch(async (e) => {
        await live.retry();
        const now = live.get().project!.tokens;
        if (now.hash === had.hash || now.broken) throw e;
        if (!untouched(had.flat, now.flat, paths)) throw moved();
        return send(now);
      });
      await live.retry();
      after?.();
      const undo = () => {
        dropRef.current();
        const undoing = line.current.then(backs.current.undoStep(step));
        line.current = undoing.catch(() => {});
        return undoing;
      };
      backs.current.back(text, Object.assign(undo, { step }), undone);
    },
    [api, live],
  );

  const begin = useCallback((path: string) => void (bases.current.has(path) || bases.current.set(path, live.get().project!.tokens.flat)), [live]);
  const release = useCallback((path: string) => {
    if (waiting.current?.path !== path && !queued.current.some((d) => d.path === path)) bases.current.delete(path);
  }, []);
  const drop = () => {
    clearTimeout(timer.current);
    const d = waiting.current;
    waiting.current = null;
    if (!d) return;
    setDrafts((list) => list.filter((x) => x !== d));
    release(d.path);
  };
  dropRef.current = drop;

  const settled = useCallback(async () => {
    refused.current = false;
    await line.current;
    return !refused.current;
  }, []);
  const resend = useCallback(
    (send: () => void) => {
      send();
      void line.current.finally(undoing.before(() => settled()));
    },
    [undoing, settled],
  );

  const keep = useCallback(
    (d: Draft): void => {
      queued.current.push(d);
      line.current = line.current.then(async () => {
        const base = bases.current.get(d.path);
        try {
          const t = live.get().project!.tokens.flat.find((x) => x.path === d.path);
          const now = d.mode === 'dark' ? (t?.dark ?? '') : (t?.value ?? '');
          if (d.value === now) return;
          const name = niceName(d.path);
          const dark = d.mode === 'dark' || t?.dark !== undefined;
          const where = dark ? ` in ${d.mode}` : '';
          const says = !d.value ? `${name} is the same in dark as in light` : d.value.startsWith('{') ? `${name} follows ${niceName(d.value.slice(1, -1))}${where}` : `${name} is ${sayValue(d.type, d.value)}${where}`;
          await write({ make: (raw) => setValue(raw, d), note: `${d.path}${d.mode === 'dark' ? ' in dark' : ''}: ${now || 'none'} -> ${d.value || 'none'}`, text: says, paths: [d.path], base });
        } catch (e) {
          refused.current = true;
          const again = () => {
            if ([waiting.current, ...queued.current].some((x) => x && same(x, d))) return;
            if (base && !bases.current.has(d.path)) bases.current.set(d.path, base);
            setDrafts((list) => [...list, d]);
            resend(() => keep(d));
          };
          toasts.show(failed(e, again));
        } finally {
          queued.current = queued.current.filter((x) => x !== d);
          if (bases.current.has(d.path)) bases.current.set(d.path, live.get().project!.tokens.flat);
          release(d.path);
          setDrafts((list) => list.filter((x) => x !== d));
        }
      });
    },
    [live, toasts, write, release, resend],
  );

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const d = waiting.current;
    waiting.current = null;
    if (d) keep(d);
  }, [keep]);
  useEffect(() => flush, [flush]);
  useEffect(() => {
    const off = undoing.before(async () => {
      flush();
      return settled();
    });
    return () => void line.current.finally(off);
  }, [undoing, flush, settled]);
  const send = useCallback(
    async (c: Change): Promise<unknown> => {
      flush();
      let wrong: unknown;
      line.current = line.current.then(() => write(c)).catch((e) => {
        refused.current = true;
        wrong = e;
      });
      await line.current;
      return wrong;
    },
    [flush, write],
  );

  const actions = useMemo(
    () => ({
      flush,
      begin,
      release,
      try(d: Draft) {
        begin(d.path);
        if (waiting.current && !same(waiting.current, d)) flush();
        waiting.current = d;
        setDrafts((list) => [...list.filter((x) => !same(x, d)), d]);
      },
      settle() {
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, REST);
      },
      save(d: Draft) {
        actions.try(d);
        flush();
      },
      async change(c: Change): Promise<string> {
        const wrong = await send(c);
        return wrong ? undoSaid(wrong) : '';
      },
      async act(c: Change): Promise<void> {
        const wrong = await send(c);
        if (!wrong) return;
        const base = c.base ?? live.get().project!.tokens.flat;
        toasts.show(failed(wrong, () => resend(() => void actions.act({ ...c, base }))));
      },
    }),
    [flush, send, resend, live, toasts, begin, release],
  );
  return { drafts, ...actions };
}
export type Edits = ReturnType<typeof useEdits>;
