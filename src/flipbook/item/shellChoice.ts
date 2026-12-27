import type { Artifact, Spec } from '../../types';
import { defaultShellName, shellOf, shellsOf } from '../../shells.ts';

export type ShellRow = { id: string; name: string; follows: boolean; on: boolean; shell: Spec['shell'] | null };

export function shellRows(spec: Spec, artifacts: Artifact[]): ShellRow[] {
  const shells = shellsOf(artifacts);
  const now = shellOf(spec, artifacts);
  const kept = spec.shell && typeof spec.shell === 'object' ? (spec.shell.props ?? {}) : {};
  const propsFor = (name: string | null) => {
    if (!name || name === now?.name) return kept;
    const said: unknown = shells.find((s) => s.name === name)?.spec.slots;
    const slots = new Set((Array.isArray(said) ? said : []).map((s) => (typeof s === 'string' ? s : s?.prop)));
    return Object.fromEntries(Object.entries(kept).filter(([k]) => slots.has(k)));
  };
  if (!shells.length) return [];
  const first = defaultShellName(artifacts);
  const props = propsFor(first);
  return [
    { id: 'default', name: first ?? '', follows: true, on: Boolean(now && !now.chosen), shell: Object.keys(props).length ? { props } : null },
    ...shells.map((s) => ({ id: `shell:${s.name}`, name: s.name, follows: false, on: Boolean(now?.chosen && now.name === s.name), shell: { name: s.name, props: propsFor(s.name) } })),
    { id: 'none', name: '', follows: false, on: !now, shell: 'none' as const },
  ];
}
