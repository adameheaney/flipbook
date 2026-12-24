import { useMemo, useRef, useState } from 'react';
import type { Spec } from '../../types';
import { followCall } from '../../specProps';
import { partExamples, playWith, playedOf, reportsOf, type Play, type Played } from './play';

export function usePlay(spec: Spec | null | undefined, first = '') {
  const [kept, setKept] = useState<Play>(() => playWith(first));
  const examples = useMemo(() => partExamples(spec), [spec]);
  const play = useMemo(() => (examples.some((e) => e.id === kept.example) ? kept : { ...kept, example: examples[0].id }), [kept, examples]);
  const now = useRef(play);
  now.current = play;
  const [reports] = useState(() => new Map<string, (...args: unknown[]) => void>());
  const report = (name: string) => {
    if (!reports.has(name)) {
      reports.set(name, (...args) => {
        const follow = followCall(name, args, Object.keys(now.current.opts));
        if (follow) setKept({ ...now.current, opts: { ...now.current.opts, [follow.prop]: follow.value } });
      });
    }
    return reports.get(name)!;
  };
  const drawn = (of: Spec | null | undefined): Played => {
    const { override, force } = playedOf(of, play);
    return override ? { override: { ...Object.fromEntries(reportsOf(of).map((n) => [n, report(n)])), ...override }, force } : {};
  };
  return { play, examples, setPlay: setKept, tryWith: (id: string) => setKept(playWith(id)), drawn };
}
export type Playing = ReturnType<typeof usePlay>;
