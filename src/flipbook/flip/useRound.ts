import { useEffect, useMemo, useRef, useState } from 'react';
import { tuneKey } from '../../tuning';
import { copyRequest } from '../../decisions';
import { buildPrompt } from '../../askAgent';
import type { Artifact, KnobValues, Run, Spec, Variant } from '../../types';
import { placeOf, placeOfRound, type Place } from '../shell/address';
import { useCopy, useLive, useTools } from '../shell/context';
import type { Past } from '../item/useStory';
import { useDoing, type Undo } from '../item/useDoing';
import { spoken, waitingRounds } from '../shell/places';
import { go } from '../shell/useAddress';
import { undoSaid } from '../shell/undoing';
import { NOTE_MOST, noteOf, notesRequest, picksIn } from './picks';
import { NOW, pickOf, putAside, type Card } from './cards';

export function useAside(run: Run | undefined, past: Past | null): Variant[] {
  const { runs } = useLive();
  const last = useRef<Variant[]>([]);
  const fresh = past && past.of === runs;
  const aside = useMemo(() => (run ? putAside(run, last.current, fresh ? (past.rounds.find((r) => r.id === run.id)?.variants ?? []) : null) : []), [run, past, fresh]);
  useEffect(() => {
    if (run) last.current = [...run.variants, ...aside];
  }, [run, aside]);
  return aside;
}

export function useSpecs(cards: Card[], artifact: Artifact | undefined) {
  const { api } = useTools();
  const asked = useRef(new Set<string>());
  const [specs, setSpecs] = useState<Record<string, Spec | null>>({});
  const keyOf = (c: Card) => `${c.dir}|${c.mark}`;
  const wanted = cards.filter((c) => c.id !== NOW && c.state === 'ready').map(keyOf).join('\n');
  useEffect(() => {
    let on = true;
    for (const key of wanted.split('\n').filter(Boolean)) {
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      const dir = key.split('|')[0];
      const [, runId, variant] = dir.split('/');
      api.get<{ spec: Spec | null }>(dir.startsWith('versions/') ? `versions/files?dir=${encodeURIComponent(dir)}` : `files?runId=${runId}&variant=${variant}`).then(
        ({ spec }) => on && setSpecs((s) => ({ ...s, [key]: spec })),
        () => asked.current.delete(key),
      );
    }
    return () => {
      on = false;
      asked.current.clear();
    };
  }, [api, wanted]);
  return (card: Card | undefined): Spec | null => (!card || card.id === NOW ? (artifact?.spec ?? null) : (specs[keyOf(card)] ?? null));
}

const openOf = (run: Run) => (run.kind === 'tokens' ? null : { kind: run.kind, name: run.name, round: run.id });
type Gone = { round?: boolean; removed?: string | null; step?: string };

export function useRoundActions(run: Run | undefined, number: number, again: () => Promise<void>) {
  const { api, live, toasts, tunes, drafts, cheer } = useTools();
  const { busy, doing, back, undoStep } = useDoing(again);
  const copy = useCopy();
  const [choosing, setChoosing] = useState<Record<string, string>>({});
  const now = useRef('');
  now.current = run?.id ?? '';
  const latest = useRef<Record<string, number>>({});
  const kept = JSON.stringify(run?.chosen ?? {});
  useEffect(() => setChoosing((c) => Object.fromEntries(Object.entries(c).filter(([n, id]) => (run?.chosen?.[n] ?? '') !== id))), [kept]);
  const [noting, setNoting] = useState<Record<string, string>>({});
  const notes = JSON.stringify(run?.yourNotes ?? {});
  useEffect(() => setNoting((c) => Object.fromEntries(Object.entries(c).filter(([id, text]) => noteOf(run, id) !== text))), [notes]);
  const asIs = (): Run => ({ ...run!, chosen: { ...run!.chosen, ...choosing }, yourNotes: { ...run!.yourNotes, ...noting } });
  const comeBack = () => api.post('dismiss/restore', { runId: run!.id });
  const picked = (n: number) => (run ? pickOf(run, choosing, n) : '');

  return useMemo(
    () => ({
      busy,
      picked,
      approve: (card: Card, knobs: KnobValues, late = false) =>
        doing('approve', async () => {
          const { step } = await api.post<{ step?: string }>(late ? 'approve/again' : 'approve', { runId: run!.id, variant: card.id, knobs });
          cheer.now();
          await live.retry();
          const key = tuneKey({ runId: run!.id, variant: card.id });
          tunes.drop(key, knobs);
          back(late ? `${card.name} is what you have now` : `Approved ${card.tag}, ${card.name}`, undoStep(step), () => tunes.put(key, knobs), true);
        }),
      dismiss: (card: Card, next: string, show: (id: string) => void) =>
        doing('dismiss', async (from) => {
          const out = await api.post<Gone>('dismiss', { runId: run!.id, variant: card.id });
          if (out.round) return leave(out, from, 'Round dismissed', undoStep(out.step, comeBack));
          await live.retry();
          if (window.location.hash === from) show(next);
          back(`Dismissed ${card.tag}`, undoStep(out.step, () => api.post('dismiss/restore', { runId: run!.id, variant: card.id })), () => show(card.id));
        }),
      dismissRound: () =>
        doing('round', async (from) => {
          const out = await api.post<Gone>('dismiss', { runId: run!.id });
          await leave(out, from, 'Round dismissed', undoStep(out.step, comeBack));
        }),
      restore: (card: Card) =>
        doing('restore', async () => {
          await api.post('dismiss/restore', { runId: run!.id, variant: card.id });
          await live.retry();
        }),
      restoreRound: () =>
        doing('restore', async () => {
          await api.post('dismiss/restore', { runId: run!.id });
          await live.retry();
          await again();
          toasts.show({ text: 'The round is back, waiting for you' });
        }),
      remove: (card: Card, next: string, show: (id: string) => void) =>
        doing('delete', async (from) => {
          const out = await api.post<Gone>('rounds/delete', { runId: run!.id, variant: card.id });
          if (out.round) return leave(out, from, 'Round deleted', undoStep(out.step));
          await live.retry();
          await again();
          if (window.location.hash === from) show(next);
          back(`Deleted ${card.tag}`, undoStep(out.step), () => show(card.id));
        }),
      removeRound: () =>
        doing('delete', async (from) => {
          const out = await api.post<Gone>('rounds/delete', { runId: run!.id });
          await leave(out, from, 'Round deleted', undoStep(out.step));
        }),
      pick: function pick(n: number, id: string) {
        const which = `${run!.id}/${n}`;
        const mine = (latest.current[which] ?? 0) + 1;
        latest.current[which] = mine;
        const newest = () => latest.current[which] === mine;
        if (now.current === run!.id) setChoosing((c) => ({ ...c, [n]: id }));
        api.post('round-choice', { runId: run!.id, decision: n, variant: id }).then(
          () => live.retry(),
          (e) => {
            if (!newest()) return;
            if (now.current === run!.id) setChoosing((c) => (c[n] === id ? Object.fromEntries(Object.entries(c).filter(([k]) => k !== String(n))) : c));
            toasts.show({ text: `Your pick wasn’t saved. ${e instanceof TypeError ? 'Flipbook didn’t answer.' : undoSaid(e)}`, bad: true, ...(e instanceof TypeError && { action: { label: 'Try again', run: () => void (newest() && pick(n, id)) } }) });
          },
        );
      },
      noteOf: (id: string) => noting[id] ?? noteOf(run, id),
      unsaved: (id: string) => drafts.get<string>(`note/${run!.id}/${id}`),
      note: async (id: string, text: string): Promise<string> => {
        const said = text.slice(0, NOTE_MOST);
        setNoting((c) => ({ ...c, [id]: said }));
        try {
          await api.post('round-note', { runId: run!.id, variant: id, note: said });
          drafts.set(`note/${run!.id}/${id}`, null);
          await live.retry();
          return '';
        } catch (e) {
          drafts.set(`note/${run!.id}/${id}`, said);
          setNoting((c) => (c[id] === said ? Object.fromEntries(Object.entries(c).filter(([k]) => k !== id)) : c));
          return e instanceof TypeError ? 'Flipbook didn’t answer.' : (e as Error).message;
        }
      },
      copyNotes: () => {
        const now = asIs();
        void copy(buildPrompt({ request: notesRequest(now, number), open: openOf(now), picks: picksIn(now), named: true }), 'Copied. Paste it in your agent’s chat, and it draws the next round');
      },
      combine: (begun: (into: string) => void) => doing('combine', async () => {
        begun((await api.post<{ into: string }>('combine', { runId: run!.id })).into);
        await live.retry();
      }),
      ask: (variant: string, text: string, count: number, begun: (into: string) => void) => doing('ask', async () => {
        begun((await api.post<{ into: string }>('ask', { runId: run!.id, variant, text, count })).into);
        drafts.set(`note/${run!.id}/${variant}`, null);
        await live.retry();
      }),
      stopCombine: (from: string) => doing('stop', async () => {
        await api.post('combine/stop', { runId: from });
        await live.retry();
      }),
      copyPicks: () => {
        const now = asIs();
        const picks = picksIn(now);
        void copy(buildPrompt({ request: copyRequest(now, run!.name, number), open: openOf(now), picks: picks.some((p) => p.note) ? picks : [], named: true }), 'Copied. Paste it in your agent’s chat, and it builds your picks');
      },
    }),
    [run, number, busy, choosing, noting, api, live, tunes, drafts, cheer, again],
  );

  async function leave(out: Gone, from: string, text: string, undo: Undo) {
    const own = placeOfRound(run!);
    const inActivity = from.startsWith('#/activity');
    const at = inActivity ? placeOf('activity', { round: run!.id }) : own;
    const next = waitingRounds(live.get().runs).find((r) => r.id !== run!.id);
    const to: Place = inActivity ? placeOf('activity', { round: next?.id ?? '' }) : { ...own, round: '', item: out.removed ? '' : own.item };
    const move = () => void (window.location.hash === from && go(to));
    if (inActivity && next) move();
    await live.retry();
    move();
    await again();
    back(out.removed ? `${text}. ${spoken(out.removed)} had nothing else, so it’s gone too` : text, undo, () => go(at));
  }
}
