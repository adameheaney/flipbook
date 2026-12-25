import type { Kind, Project } from '../../types';
import type { Board } from '../../board.ts';
import { isDescribed } from '../setup/product.ts';
import { addressOf, placeOf } from '../shell/address.ts';
import type { StepRow } from './steps.ts';

export type Known = Pick<Project, 'artifacts' | 'standards' | 'designBrief'> & { tokens: Pick<Project['tokens'], 'flat' | 'broken'> };
type Pins = Pick<Board, 'pins' | 'broken'> | null;
export type PartId = 'look' | 'ideas' | 'brief' | 'rules' | 'component' | 'scene';
type Part = { id: PartId; name: string; line: string; href: string; done: boolean | null };
export type NextSteps = { rows: StepRow[]; count: string };

const hasLook = ({ tokens }: Known) => tokens.flat.length > 0 || Boolean(tokens.broken);
const isPinned = (board: Pins) => (!board || board.broken ? null : board.pins.length > 0);

export const hasBegun = (project: Known) => hasLook(project) || project.artifacts.some((a) => a.hasCode);

export function partsOf(project: Known, board: Pins): Part[] {
  const drawn = (kind: Kind) => project.artifacts.some((a) => a.kind === kind && a.hasCode);
  const pinned = isPinned(board);
  return [
    { id: 'look', name: 'Look', line: 'Your colors, type and spacing', href: addressOf(placeOf('system', { tab: 'tokens' })), done: hasLook(project) },
    { id: 'ideas', name: 'Ideas you like', line: 'What it should feel like, on your mood board', href: addressOf(placeOf('direction', { tab: 'mood', item: pinned === false ? 'explore' : '' })), done: pinned },
    { id: 'brief', name: 'Design brief', line: 'How it should look and feel, in your words', href: addressOf(placeOf('direction', { tab: 'brief' })), done: isDescribed(project.designBrief) },
    { id: 'rules', name: 'Rules', line: 'What your agent must always do', href: addressOf(placeOf('direction', { tab: 'rules' })), done: project.standards.length > 0 },
    { id: 'component', name: 'First components', line: 'The pieces your scenes are built from', href: addressOf(placeOf('system', { tab: 'components' })), done: drawn('component') },
    { id: 'scene', name: 'First scene', line: 'A whole page of your product', href: addressOf(placeOf('scenes')), done: drawn('page') },
  ];
}

export function nextSteps(project: Known, board: Pins): NextSteps | null {
  const parts = partsOf(project, board);
  if (!hasBegun(project) || !parts.some((p) => p.done === false)) return null;
  const first = parts.findIndex((p) => !p.done);
  const now = parts[first].done === null ? -1 : first;
  return {
    rows: parts.map(({ name, line, href, done }, i) => ({ name, line, href, at: done ? 'done' : i === now ? 'now' : 'next' })),
    count: parts.some((p) => p.done === null) ? '' : `${parts.filter((p) => p.done).length} of ${parts.length}`,
  };
}

const HIDDEN = 'flipbook.nextStepsHidden/';

export function createHidden(browser: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {
  const unkept = new Map<string, boolean>();
  const listeners = new Set<() => void>();
  return {
    has(root: string) {
      const held = unkept.get(root);
      if (held !== undefined) return held;
      try {
        return browser.getItem(HIDDEN + root) === '1';
      } catch {
        return false;
      }
    },
    set(root: string, hidden: boolean) {
      try {
        if (hidden) browser.setItem(HIDDEN + root, '1');
        else browser.removeItem(HIDDEN + root);
        unkept.delete(root);
      } catch {
        unkept.set(root, hidden);
      }
      listeners.forEach((fn) => fn());
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
