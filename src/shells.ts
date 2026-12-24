import { shortHash } from './hash.ts';
import type { Artifact, Spec } from './types';

export type ShellChoice = { name: string; props: Record<string, unknown>; chosen: boolean };

export const shellsOf = (artifacts: Artifact[]) => artifacts.filter((a) => a.kind === 'shell').sort((a, b) => (a.name < b.name ? -1 : 1));

export function defaultShellName(artifacts: Artifact[]): string | null {
  const shells = shellsOf(artifacts);
  return (shells.find((s) => s.spec.default === true) || shells[0])?.name || null;
}

export function shellOf(spec: Spec, artifacts: Artifact[]): ShellChoice | null {
  const own = spec.shell;
  if (own === 'none') return null;
  const want = own && typeof own === 'object' ? own : {};
  const names = new Set(shellsOf(artifacts).map((s) => s.name));
  const chosen = typeof want.name === 'string' && names.has(want.name);
  const name = chosen ? want.name! : defaultShellName(artifacts);
  if (!name) return null;
  const props = want.props && typeof want.props === 'object' && !Array.isArray(want.props) ? want.props : {};
  return { name, props, chosen };
}

export function shellPreviewKey(spec: Spec, artifacts: Artifact[], kind: string): string {
  if (kind !== 'page') return '';
  const sh = shellOf(spec, artifacts);
  const s = sh ? artifacts.find((a) => a.kind === 'shell' && a.name === sh.name) : undefined;
  return `-s${shortHash(JSON.stringify([sh, s?.hasCode, s?.spec.approvedFrom, s?.spec.builtAgainst?.at]))}`;
}

export const shellsStamp = (artifacts: Artifact[]) => shortHash(JSON.stringify(shellsOf(artifacts).map((s) => [s.name, s.hasCode, s.spec.default, s.spec.approvedFrom, s.spec.builtAgainst?.at])));
