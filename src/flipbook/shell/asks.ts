import type { Artifact, Kind, Run, Standard } from '../../types';
import type { RuleNote } from '../../rulesSheet.ts';
import { KINDS } from '../../kinds.ts';
import type { Card } from '../flip/cards.ts';

const lines = (list: string[]) => list.map((x) => `- ${x}`).join('\n');
const named = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

export function directionsAsk(kind: Kind | 'tokens', name: string, approved: boolean): string {
  if (kind === 'tokens') return 'Use Flipbook: start a tokens round with three directions for my colors and type.';
  const what = `the ${KINDS[kind].noun} ${name}`;
  return approved ? `Use Flipbook: start a round of ${what} from the approved design, with three directions.` : `Use Flipbook: design ${what}. Give me three directions.`;
}

export const buildAsk = (kind: Kind, name: string): string =>
  `Use Flipbook: build the approved design of the ${KINDS[kind].noun} ${name} into my app. Read its files first, then write it in the app’s own code, the way the app is written, with the app’s own components and tokens. flipbook_guide topic "app" says how. When it is built, record it with flipbook_library, action "built", and compare it with the design. If no app is connected to this workspace, tell me before you start.`;

export function lookAgainAsk(items: Pick<Artifact, 'kind' | 'name' | 'stale'>[]): string {
  const list = items.map((a) => `${KINDS[a.kind].noun} ${a.name}: ${a.stale.map((r) => r.text).join('; ')}`);
  return `Use Flipbook: something changed under ${items.length === 1 ? 'this approved design' : 'these approved designs'}. Look at how ${items.length === 1 ? 'it renders' : 'each one renders'} now. If it still looks right, mark it as reviewed. If not, start a round that fixes it.\n${lines(list)}`;
}

export function ruleAsk(rule: Pick<Standard, 'title' | 'rule'>, notes: RuleNote[]): string {
  const list = notes.map((n) => `${KINDS[n.kind].noun} ${n.name}${n.text ? `: ${n.text}` : ''}`);
  return `Use Flipbook: ${notes.length === 1 ? 'an approved design breaks' : 'some approved designs break'} my rule “${rule.title}”: ${rule.rule}\n${lines(list)}\nStart a round of ${notes.length === 1 ? 'it' : 'each'} from the approved design that follows the rule and changes nothing else.`;
}

export const commitAsk = 'Commit my .flipbook folder and push it, so someone else can open this design system in their own Flipbook. Commit only that folder, and leave out what its .gitignore leaves out. If this project has no Git repository or nowhere to push to, ask me first.';

export const boardAsk = (problems: string[], broken: boolean): string =>
  `Use Flipbook: ${broken ? 'my mood board can’t be read' : 'some of my mood board can’t be read'}. Fix board.json without losing a pin, and ask me about anything you can’t tell.\n${lines(problems)}`;

export function carryOnAsk(run: Run, cards: Card[]): string {
  const left = cards.filter((c) => c.state === 'drawing' && !c.away).map((c) => c.tag);
  return `Use Flipbook: finish ${left.length === 1 ? 'variant' : 'variants'} ${named(left)} of ${run.kind === 'tokens' ? 'the tokens' : run.name}, round ${run.id}. ${left.length === 1 ? 'It' : 'They'} stopped partway.`;
}

export const freeAsk = (name: string, users: string[]): string => `Use Flipbook: I want to delete the component ${name}. Start a round of ${users.length === 1 ? users[0] : `each design that uses it (${named(users)})`}, so that it stops using it and otherwise looks the same.`;

export const tokensFixAsk = (run: Run, card: Card, found: string[]): string | null =>
  !found.length || card.away || run.approved || run.dismissed ? null : `Use Flipbook: fix these in variant ${card.tag} of the tokens, round ${run.id}:\n${lines(found)}`;

export const controlAsk = (kind: Kind, name: string, knobs: string[]): string =>
  `Use Flipbook: the tuning of the ${KINDS[kind].noun} ${name} can’t be kept, because its styles don’t set ${named(knobs)}. Start a round from the approved design that fixes the control and changes nothing else.`;

export const LINKED_ASK = 'Use Flipbook: some linked components couldn’t be brought up to date with my app. Look at flipbook_library, bring them up to date, and tell me what was in the way.';
