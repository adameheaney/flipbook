import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { shoot } from '../host.js';
import { isWide } from '../kinds.js';
import { clampWidth, viewOrigin, viewPath } from '../viewAddress.js';
import { designBehind, exampleIds } from '../versions.js';
import { NAME, ROUND_KIND, RUN, VARIANT, fail, kindOf, str } from './kit.js';

export const PIECE = 1400;
export const PIECES = 3;

async function tokenSet(args) {
  const variant = args.variant ? String(args.variant).toLowerCase() : '';
  if (args.compare) return fail('compare is for a design built into the app, not for tokens.');
  if (!args.runId || !variant) return fail('For a variant of a tokens round, pass kind "tokens" with runId and variant.');
  const run = S.getRun(S.checkRunId(String(args.runId)));
  if (run.kind !== 'tokens') return fail(`That round is about the ${run.kind === 'page' ? 'scene' : run.kind} ${run.name}, not tokens.`);
  const has = run.variants.find((v) => v.id === variant);
  if (!has) return fail(`That round has no variant ${variant}. It has ${run.variants.map((v) => v.id).join(', ')}.`);
  if (has.status !== 'ready') return fail(`Variant ${variant} cannot be drawn: ${has.error || 'it is not finished yet. Write its tokens.json, then call flipbook_write_variant.'}`);
  const width = clampWidth(args.width) ?? ((run.showcase || []).some((e) => isWide(e.kind)) ? 1440 : 1180);
  return pictures({ kind: 'tokens', runId: run.id, variant, theme: args.theme, width, state: args.state ? String(args.state) : undefined, live: false }, `Tokens, variant ${variant}`, args);
}

export async function screenshot(args) {
  if (String(args.kind || '').trim().toLowerCase() === 'tokens') return tokenSet(args);
  const kind = kindOf(args.kind);
  if (!kind) return fail('kind is component, scene, shell or tokens.');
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
  const address = { kind, name, runId: args.runId, variant, theme: args.theme, width, state: args.state ? String(args.state) : undefined, shell: args.shell, live: false };
  if (args.compare) return compared({ kind, name, theme: args.theme, width, state: address.state, shell: args.shell, live: false }, startOf(args));
  return pictures(address, `${name}${variant ? `, variant ${variant}` : ''}`, args);
}

const startOf = (args) => Math.max(0, Math.round(Number(args.from) || 0));

async function pictures(address, what, args) {
  const { width } = address;
  const from = startOf(args);
  const { images, height, error } = await shoot({ path: viewPath(address), width, from, piece: PIECE, pieces: PIECES });
  if (error) return fail(`It did not draw: ${error}`);
  if (!images.length) return fail(`The page is ${height}px tall, so there is nothing at ${from}px.`);
  const end = Math.min(height, from + images.length * PIECE);
  const said = [`${what}, ${args.theme === 'dark' ? 'dark' : 'light'}, ${width}px wide. The page is ${height}px tall; ${images.length === 1 ? 'this picture shows' : `these ${images.length} pictures show, top to bottom,`} ${from} to ${end}px.`, ...(end < height ? [`Call again with from: ${end} for the rest.`] : [])].join(' ');
  return { content: [{ type: 'text', text: said }, ...images.map((data) => ({ type: 'image', data, mimeType: 'image/png' }))] };
}

export function bothPages(kind, name) {
  const design = designBehind(kind, name);
  if (!design) return null;
  const at = `${viewOrigin()}${viewPath({ kind, name, live: false, dir: design.dir })}`;
  return { design: at, app: `${viewOrigin()}${viewPath({ kind, name, live: false })}` };
}

const MOST_AREAS = 8;
const image = (data) => ({ type: 'image', data, mimeType: 'image/png' });
const percent = (share) => (share < 0.001 ? 'under 0.1%' : `${(share * 100).toFixed(1)}%`);

async function compared(address, from) {
  const { kind, name, theme, width, state } = address;
  const design = designBehind(kind, name);
  if (!design) return fail(`${name} has no design to compare with. compare is for a design that was built into the app and linked with flipbook_library, action "built".`);
  const now = exampleIds(S.getArtifact(kind, name).spec);
  const both = now.filter((id) => design.examples.includes(id));
  if (state && both.length && !both.includes(state)) return fail(`Only an example or state that both have can be compared: ${both.join(', ')}.`);
  const apart = !state && both.length !== new Set([...now, ...design.examples]).size;
  const { error, of, heights, images, share, areas } = await shoot({ design: viewPath({ ...address, dir: design.dir }), app: viewPath(address), width, from, piece: PIECE });
  if (error) return fail(`${of === 'design' ? 'The design' : 'What the app draws'} did not draw: ${error}`);
  const tall = Math.max(heights.design, heights.app);
  if (!images.length) return fail(`Both pages end before ${from}px: the taller one is ${tall}px.`);
  const end = Math.min(tall, from + PIECE);
  const shown = [images[0] && 'the design', images[1] && 'what the app draws now', share > 0 && 'where they differ, in pink'].filter(Boolean);
  const biggest = [...areas].sort((a, b) => b.count - a.count).slice(0, MOST_AREAS).sort((a, b) => a.y - b.y || a.x - b.x);
  const said = [
    `${name}, ${theme === 'dark' ? 'dark' : 'light'}, ${width}px wide, ${from} to ${end}px: version ${design.n}, the design it was built from, against the app.`,
    `Pictures in order: ${shown.join('; ')}.`,
    heights.design === heights.app ? `Both are ${tall}px tall.` : `The design is ${heights.design}px tall and the app's ${heights.app}px.`,
    share > 0 ? `${percent(share)} of this part differs. ${areas.length > biggest.length ? `The ${biggest.length} largest of ${areas.length} places` : 'Where'}, top to bottom (x, y, width, height): ${biggest.map((a) => `${a.x}, ${a.y + from}, ${a.width}, ${a.height}`).join('; ')}.` : 'They look the same here.',
    apart && `The two do not have the same examples and states, so compare one at a time with state: ${both.length ? both.join(', ') : 'none is in both'}.`,
    share > 0 && `Start at the top: one part of another size moves everything below it.${state ? '' : ' With several examples, state compares one at a time.'} Fix what you did not mean to change, and tell the person what you changed on purpose.`,
    end < tall && `Call again with from: ${end} for the rest.`,
  ].filter(Boolean).join(' ');
  return { content: [{ type: 'text', text: said }, ...[images[0], images[1], share > 0 && images[2]].filter(Boolean).map(image)] };
}

export const SCREENSHOT_TOOL = {
  name: 'flipbook_screenshot',
  title: 'See a design',
  description: 'Pictures of a design as Flipbook draws it, with every example and state: the approved one (kind, name) or a variant of a round (with runId and variant), or with compare, the design beside what the app draws now. With kind tokens, a variant of a tokens round on its showcase and a sample sheet. Look at it before you show it to the person.',
  inputSchema: {
    type: 'object',
    required: ['kind'],
    properties: {
      kind: ROUND_KIND,
      name: { ...NAME, description: `${NAME.description} Not for tokens.` },
      runId: RUN,
      variant: VARIANT,
      theme: str('light (default) or dark', { enum: ['light', 'dark'] }),
      width: { type: 'integer', minimum: 200, maximum: 3000, description: 'The width it is drawn in. Default 1440 for a scene or shell, or tokens shown on one, else 1180. 390 is a phone.' },
      state: str('Only this example or state, by its id in spec.json. For tokens, one part: the number of a showcase entry, or sample.'),
      shell: { type: 'boolean', description: 'false draws a scene without its app shell.' },
      compare: { type: 'boolean', description: 'true, for a design built into the app: the design it was built from, what the app draws now, and where they differ. Without runId.' },
      from: { type: 'integer', minimum: 0, description: 'Where to start on a tall page, in px from its top.' },
    },
  },
  annotations: { readOnlyHint: true },
  run: screenshot,
};
