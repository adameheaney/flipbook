import type { Artifact, Project, Run } from '../../types';
import type { Board } from '../../board.ts';
import { isDescribed } from '../setup/product.ts';
import { addressOf, itemPlace, placeOf } from '../shell/address.ts';
import { buildAsk, directionsAsk } from '../shell/asks.ts';
import { spoken } from '../shell/places.ts';
import { partsOf, type Known, type PartId } from './missing.ts';
import { recentDesigns, secondLooks } from './rounds.ts';
import { sharedChanges, whyLook } from '../whatChanged.ts';

export type Idea = { id: string; title: string; line: string; does?: string; href?: string; ask?: string; save?: true; make?: 'scene' | 'component'; anytime?: boolean };
type Asked = { project: Known & Pick<Project, 'product'>; runs: Run[]; board: Pick<Board, 'pins' | 'broken'> | null; hidden: boolean; sample?: boolean; saved?: boolean };

const GAPS: Record<PartId, Omit<Idea, 'id' | 'href'>> = {
  look: { title: 'Choose your look', line: 'Your colors, type and spacing. Every design is drawn with them.', does: 'Open Tokens' },
  ideas: { title: 'Pin ideas you like', line: 'Your agent looks at your mood board before it designs.', does: 'Explore ideas' },
  brief: { title: 'Write your design brief', line: 'Say how it should look and feel. Your agent reads it before every design.', does: 'Open the design brief' },
  rules: { title: 'Set a few rules', line: 'What your agent must always do, or never do.', does: 'Open Rules' },
  component: { title: 'Design your first component', line: 'A small piece your scenes share, such as a button or a card.', does: 'Say what you need', make: 'component' },
  scene: { title: 'Design your first page', line: 'A whole page of your product, filled with real content.', does: 'Say what you need', make: 'scene' },
};

const hrefOf = (a: Artifact) => addressOf(itemPlace(a.kind, a.name)!);

function lookAgain(looks: Artifact[]): Idea[] {
  if (!looks.length) return [];
  const [first] = looks;
  const one = looks.length === 1;
  const same = sharedChanges(looks).find((c) => c.count === looks.length);
  return [{ id: 'looks', title: one ? `Look at ${spoken(first.name)} again` : `Look at ${looks.length} designs again`, line: one ? `${whyLook(first.stale)}.` : `${same ? same.line : 'Something they use changed since you approved them.'} They are in the list.`, does: one ? 'Open it' : 'Open the first one', href: hrefOf(first) }];
}

export function nextIdeas({ project, runs, board, hidden, sample = false, saved = true }: Asked): Idea[] {
  const { artifacts } = project;
  const gaps = hidden ? [] : partsOf(project, board).filter((p) => p.done === false);
  const product: Idea[] = hidden || sample || isDescribed(project.product) ? [] : [{ id: 'product', title: 'Say what you’re making', line: 'What it is and who it’s for. Your agent reads it before every design.', does: 'Open Product', href: addressOf(placeOf('direction', { tab: 'product' })) }];
  const hasApp = artifacts.some((a) => a.spec.link || a.spec.builtInApp);
  const unbuilt = hasApp && artifacts.find((a) => a.inApp === 'waiting');
  const drawn = (kind: string) => artifacts.some((a) => a.kind === kind && a.hasCode);
  const scene = [...recentDesigns(artifacts, runs, Infinity), ...artifacts].find((a) => a.kind === 'page' && a.hasCode && a.inApp !== 'gone');
  const asked = (id: PartId) => gaps.some((g) => g.id === id);
  return [
    ...lookAgain(secondLooks(artifacts, runs)),
    ...gaps.map(({ id, href }) => ({ id, ...GAPS[id], ...(GAPS[id].make ? {} : { href }) })),
    ...product,
    ...(unbuilt ? [{ id: `build/${unbuilt.kind}/${unbuilt.name}`, title: `Build ${spoken(unbuilt.name)} in your app`, line: 'You approved it, and your app doesn’t have it yet.', ask: buildAsk(unbuilt.kind, unbuilt.name) }] : []),
    ...(asked('scene') ? [] : [{ id: 'next-scene', title: drawn('page') ? 'Design your next page' : GAPS.scene.title, line: 'Say what it’s for, and your agent draws a few to choose from.', does: 'Say what you need', make: 'scene' as const, anytime: true }]),
    ...(asked('component') ? [] : [{ id: 'next-component', title: drawn('component') ? 'Design another component' : GAPS.component.title, line: 'A small piece your scenes share, with every state.', does: 'Say what you need', make: 'component' as const, anytime: true }]),
    ...(scene ? [{ id: 'fresh', title: `Try a new look for ${spoken(scene.name)}`, line: 'Three new takes, beside the one you have now.', ask: directionsAsk('page', scene.name, true), anytime: true }] : []),
    ...(saved || sample || !drawn('component') || !project.tokens.flat.length ? [] : [{ id: 'save-system', title: 'Use this design in your next project', line: 'Save your colors, rules and components as a design system, and start another product from it.', does: 'Save as a design system', save: true as const, anytime: true }]),
    ...(asked('ideas') || board?.broken ? [] : [{ id: 'more-ideas', title: 'Find something new you like', line: 'Add it to your mood board, and your next designs can use it.', does: 'Explore ideas', href: addressOf(placeOf('direction', { tab: 'mood', item: 'explore' })), anytime: true }]),
  ];
}

export function ideaAt(ideas: Idea[], id: string, last: string): Idea {
  return ideas.find((i) => i.id === id) ?? ideas.find((i) => !i.anytime) ?? ideaAfter(ideas, last);
}

export const ideaAfter = (ideas: Idea[], id: string): Idea => ideas[(ideas.findIndex((i) => i.id === id) + 1) % ideas.length];
