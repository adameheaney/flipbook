import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { shoot } from '../host.js';
import { isWide } from '../kinds.js';
import { clampWidth, viewOrigin, viewPath } from '../viewAddress.js';
import { designBehind, exampleIds } from '../versions.js';
import { KIND, NAME, RUN, VARIANT, fail, kindOf, str } from './kit.js';

export const PIECE = 1400;
export const PIECES = 3;

export async function screenshot(args) {
  const kind = kindOf(args.kind);
  if (!kind) return fail('kind is component, scene or shell.');
  const name = S.checkName(String(args.name || ''));
  const variant = args.variant ? String(args.variant).toLowerCase() : '';
  if (args.compare && (args.runId || variant)) return fail('compare is for what the app draws now against the design it was built from. Leave runId and variant out.');
  if (Boolean(args.runId) !== Boolean(variant)) return fail('For a variant of a round, pass both runId and variant. For the approved design, pass neither.');
  if (args.runId) {
    const run = S.getRun(S.checkRunId(String(args.runId)));
    if (run.kind !== kind || run.name !== name) return fail(`That round is about the ${run.kind === 'page' ? 'scene' : run.kind} ${run.name}.`);
    const has = run.variants.find((v) => v.id.toLowerCase() === variant);
    if (!has) return fail(`That round has no variant ${variant}. It has ${run.variants.map((v) => v.id).join(', ')}.`);
    if (has.status !== 'ready') return fail(`Variant ${variant} is not finished yet: write its files, then call flipbook_write_variant.`);
  } else if (!fs.existsSync(path.join(S.artifactDir(kind, name), `${name}.tsx`))) return fail(`${name} has no approved design yet. Pass runId and variant to see a variant of a round.`);
  const width = clampWidth(args.width) ?? (isWide(kind) ? 1440 : 1180);
  const from = Math.max(0, Math.round(Number(args.from) || 0));
  const address = { kind, name, runId: args.runId, variant, theme: args.theme, width, state: args.state ? String(args.state) : undefined, shell: args.shell, live: false };
  if (args.compare) return compared({ kind, name, theme: args.theme, width, state: address.state, shell: args.shell, live: false }, args.from === undefined ? undefined : from);
  const { images, height, error } = await shoot({ path: viewPath(address), width, from, piece: PIECE, pieces: PIECES });
  if (error) return fail(`It did not draw: ${error}`);
  if (!images.length) return fail(`The page is ${height}px tall, so there is nothing at ${from}px.`);
  const end = Math.min(height, from + images.length * PIECE);
  const said = [`${name}${variant ? `, variant ${variant}` : ''}, ${args.theme === 'dark' ? 'dark' : 'light'}, ${width}px wide. The page is ${height}px tall; ${images.length === 1 ? 'this picture shows' : `these ${images.length} pictures show, top to bottom,`} ${from} to ${end}px.`, ...(end < height ? [`Call again with from: ${end} for the rest.`] : [])].join(' ');
  return { content: [{ type: 'text', text: said }, ...images.map((data) => ({ type: 'image', data, mimeType: 'image/png' }))] };
}

export function bothPages(kind, name) {
  const design = designBehind(kind, name);
  if (!design) return null;
  const at = `${viewOrigin()}${viewPath({ kind, name, live: false, dir: design.dir })}`;
  return { design: at, app: `${viewOrigin()}${viewPath({ kind, name, live: false })}` };
}

const MOST_AREAS = 8;
const COMPARE_MS = 40_000;
const image = (data) => ({ type: 'image', data, mimeType: 'image/png' });
const percent = (share) => (share < 0.001 ? 'under 0.1%' : `${(share * 100).toFixed(1)}%`);

export async function firstDifference(pages, start, take = shoot, now = Date.now) {
  const until = now() + COMPARE_MS;
  const first = await take({ ...pages, from: start ?? 0 });
  const tall = first.error ? 0 : Math.max(first.heights.design, first.heights.app);
  let shown = { from: start ?? 0, result: first };
  let end = (start ?? 0) + PIECE;
  const others = [];
  let slowest = now() - (until - COMPARE_MS);
  while (start === undefined && !first.error && end < tall && now() + slowest < until) {
    const began = now();
    const next = await take({ ...pages, from: end }).catch(() => null);
    if (!next || next.error) break;
    slowest = Math.max(slowest, now() - began);
    if (next.share > 0) {
      if (shown.result.share > 0) others.push(end);
      else shown = { from: end, result: next };
    }
    end += PIECE;
  }
  return { ...shown, end: Math.min(tall, end), tall, others };
}

async function compared(address, start) {
  const { kind, name, theme, width, state } = address;
  const design = designBehind(kind, name);
  if (!design) return fail(`${name} has no design to compare with. compare is for a design that was built into the app and linked with flipbook_library, action "built".`);
  const now = exampleIds(S.getArtifact(kind, name).spec);
  const both = now.filter((id) => design.examples.includes(id));
  if (state && both.length && !both.includes(state)) return fail(`Only an example or state that both have can be compared: ${both.join(', ')}.`);
  const apart = !state && both.length !== new Set([...now, ...design.examples]).size;
  const pages = { design: viewPath({ ...address, dir: design.dir }), app: viewPath(address), width, piece: PIECE };
  const { from, end, tall, others, result: { error, of, heights, images, share, areas } } = await firstDifference(pages, start);
  if (error) return fail(`${of === 'design' ? 'The design' : 'What the app draws'} did not draw: ${error}`);
  if (!images.length) return fail(`Both pages end before ${from}px: the taller one is ${tall}px.`);
  const shown = [images[0] && 'the design', images[1] && 'what the app draws now', share > 0 && 'where they differ, in pink'].filter(Boolean);
  const biggest = [...areas].sort((a, b) => b.count - a.count).slice(0, MOST_AREAS).sort((a, b) => a.y - b.y || a.x - b.x);
  const said = [
    `${name}, ${theme === 'dark' ? 'dark' : 'light'}, ${width}px wide, compared from ${start ?? 0} to ${end}px: version ${design.n}, the design it was built from, against the app.`,
    `Pictures of ${from} to ${Math.min(tall, from + PIECE)}px, in order: ${shown.join('; ')}.`,
    heights.design === heights.app ? `Both are ${tall}px tall.` : `The design is ${heights.design}px tall and the app's ${heights.app}px.`,
    share > 0 ? `${percent(share)} of that part differs. ${areas.length > biggest.length ? `The ${biggest.length} largest of ${areas.length} places` : 'Where'}, top to bottom (x, y, width, height): ${biggest.map((a) => `${a.x}, ${a.y + from}, ${a.width}, ${a.height}`).join('; ')}.` : `They look the same ${start === undefined && end >= tall ? 'from top to bottom' : 'there'}.`,
    others.length > 0 && `They also differ lower down, from ${others.join('px, ')}px: call again with from for each.`,
    apart && `The two do not have the same examples and states, so compare one at a time with state: ${both.length ? both.join(', ') : 'none is in both'}.`,
    share > 0 && `Start at the top: one part of another size moves everything below it.${state ? '' : ' With several examples, state compares one at a time.'} Fix what you did not mean to change, and tell the person what you changed on purpose.`,
    end < tall && `Call again with from: ${end} for the rest.`,
  ].filter(Boolean).join(' ');
  return { content: [{ type: 'text', text: said }, ...[images[0], images[1], share > 0 && images[2]].filter(Boolean).map(image)] };
}

export const SCREENSHOT_TOOL = {
  name: 'flipbook_screenshot',
  title: 'See a design',
  description: 'Pictures of a design as Flipbook draws it, with every example and state: the approved one (kind, name) or a variant of a round (with runId and variant), or with compare, the design beside what the app draws now. Look at it before you show it to the person.',
  inputSchema: {
    type: 'object',
    required: ['kind', 'name'],
    properties: {
      kind: KIND,
      name: NAME,
      runId: RUN,
      variant: VARIANT,
      theme: str('light (default) or dark', { enum: ['light', 'dark'] }),
      width: { type: 'integer', minimum: 200, maximum: 3000, description: 'The width it is drawn in. Default 1440 for a scene or shell and 1180 for a component. 390 is a phone.' },
      state: str('Only this example or state, by its id in spec.json.'),
      shell: { type: 'boolean', description: 'false draws a scene without its app shell.' },
      compare: { type: 'boolean', description: 'true, for a design built into the app: the design it was built from, what the app draws now, and where they differ, over the whole page unless from is given. Without runId.' },
      from: { type: 'integer', minimum: 0, description: 'Where to start on a tall page, in px from its top.' },
    },
  },
  annotations: { readOnlyHint: true },
  run: screenshot,
};
