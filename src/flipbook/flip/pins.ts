import type { Spot } from '../../designs/wire';
import type { Rect } from '../../preview/rects';
import type { Artifact, Kind, Run } from '../../types';
import { NOW, type Card } from './cards.ts';

export type Said = { by: 'you' | 'agent' | 'flipbook'; text: string; at: number };
export type Comment = {
  id: string;
  run?: string;
  variant: string;
  spot: Spot;
  view: { example: string; theme: 'light' | 'dark'; width: number };
  state: 'waiting' | 'working' | 'done' | 'failed' | 'stopped';
  messages: Said[];
  name?: string;
  model?: string;
  canPutBack?: boolean;
};
export type CommentsNow = { comments: Comment[]; agent: { id: string; name: string } | null };
export type Pin = { key: string; x: number; y: number; area: { left: number; top: number; width: number; height: number } | null; docked: boolean };
type Box = { left: number; top: number; width: number; height: number };

const NOUNS: Record<string, string> = { a: 'Link', button: 'Button', img: 'Picture', svg: 'Icon', input: 'Field', textarea: 'Field', select: 'Field', p: 'Text', span: 'Text', label: 'Label', li: 'List item', ul: 'List', ol: 'List', table: 'Table', nav: 'Navigation', header: 'Header', footer: 'Footer', section: 'Section' };
const NAME_MOST = 36;
const PIN = 28;
const CARD = 320;
const EDGE = 4;
const IN_ROW = 6;
const TRIES = 90;

export type Design = { kind: Kind; name: string };
export const approvedDesign = (run: Run | undefined, artifact: Artifact | undefined): Design | null => (!run && artifact?.hasCode && artifact.spec.status === 'approved' ? { kind: artifact.kind, name: artifact.name } : null);
export function canComment({ card, open, board, design, failed }: { card: Pick<Card, 'id' | 'state' | 'away'> | undefined; open: boolean; board: boolean; design: Design | null; failed: boolean }): boolean {
  if (board || card?.state !== 'ready' || card.away) return false;
  return card.id === NOW ? Boolean(design) && !failed : open;
}
export const takesPins = (card: Pick<Card, 'id' | 'away'>, design: Design | null) => !card.away && (card.id !== NOW || Boolean(design));
export const newComment = (design: Design | null, round: string, { variant, ...asked }: { variant: string; spot: Spot; view: Comment['view']; text: string }) => (design ? { ...design, ...asked } : { runId: round, variant, ...asked });

export const isGoing = (c: Pick<Comment, 'state'>) => c.state === 'waiting' || c.state === 'working';
export const countOn = (comments: Comment[], variant: string) => comments.filter((c) => c.variant === variant).length;

export function elementName(spot: Pick<Spot, 'tag' | 'text' | 'label' | 'part'>): string {
  const noun = /^h[1-6]$/.test(spot.tag) ? 'Heading' : (NOUNS[spot.tag] ?? 'Element');
  const said = (spot.label || spot.text || spot.part).replace(/\s+/g, ' ').trim();
  if (!said) return noun;
  return `${noun} “${said.length > NAME_MOST ? `${said.slice(0, NAME_MOST - 1).trimEnd()}…` : said}”`;
}

export function pinAt(key: string, rect: Rect | null, frame: Box, view: { w: number; h: number }, sheet: Box): Pin {
  const away = { key, x: EDGE, y: EDGE, area: null, docked: true };
  if (!rect || !view.w || !view.h || !frame.width) return away;
  const kx = frame.width / view.w;
  const ky = frame.height / view.h;
  const left = frame.left - sheet.left + rect.left * kx;
  const top = frame.top - sheet.top + rect.top * ky;
  const w = (rect.right - rect.left) * kx;
  const h = (rect.bottom - rect.top) * ky;
  if (w <= 0 || h <= 0) return away;
  return { key, x: within(left + w - EDGE, sheet.width), y: within(top - PIN + EDGE, sheet.height), area: { left, top, width: w, height: h }, docked: false };
}

const within = (n: number, most: number) => Math.min(Math.max(n, EDGE), Math.max(EDGE, most - PIN - EDGE));

function apart(pin: Pin, placed: Pin[], sheet: Box): Pin {
  const way = pin.x > sheet.width / 2 ? -1 : 1;
  for (let i = 0; i < TRIES; i++) {
    const x = within(pin.x + way * (i % IN_ROW) * (PIN + EDGE), sheet.width);
    const y = within(pin.y + Math.floor(i / IN_ROW) * (PIN + EDGE), sheet.height);
    if (!placed.some((p) => Math.abs(p.x - x) < PIN / 2 && Math.abs(p.y - y) < PIN / 2)) return { ...pin, x, y };
  }
  return pin;
}

export function pinsOf(places: { key: string; rect: Rect | null }[], frame: Box, view: { w: number; h: number }, sheet: Box): Pin[] {
  const placed: Pin[] = [];
  for (const { key, rect } of places) placed.push(apart(pinAt(key, rect, frame, view, sheet), placed, sheet));
  return placed;
}

export const opensLeft = (pin: Pick<Pin, 'x'>, room: number) => pin.x + CARD > room;

export const STATE_SAID: Record<Comment['state'], string> = { waiting: 'Waits for the change before it', working: 'Making the change', done: 'Done', failed: 'It didn’t work', stopped: 'Stopped. Nothing was changed' };

const onElement = (spot: Spot, text: string) => `On this element: ${JSON.stringify({ tag: spot.tag, classes: spot.classes, text: spot.text, part: spot.part })}. ${text}`;
export const elementRequest = (what: string, tag: string, round: string, spot: Spot, text: string) => `Use Flipbook: change variant ${tag} of ${what}, round ${round}. ${onElement(spot, text)}`;
export const designRequest = (what: string, spot: Spot, text: string) => `Use Flipbook: start a round of ${what} from the approved design, with one option. ${onElement(spot, text)}`;
