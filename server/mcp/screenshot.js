import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { shoot } from '../host.js';
import { isWide } from '../kinds.js';
import { clampWidth, viewPath } from '../viewAddress.js';
import { KIND, NAME, RUN, VARIANT, fail, kindOf, str } from './kit.js';

export const PIECE = 1400;
export const PIECES = 3;

export async function screenshot(args) {
  const kind = kindOf(args.kind);
  if (!kind) return fail('kind is component, scene or shell.');
  const name = S.checkName(String(args.name || ''));
  const variant = args.variant ? String(args.variant).toLowerCase() : '';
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
  const { images, height, error } = await shoot({ path: viewPath(address), width, from, piece: PIECE, pieces: PIECES });
  if (error) return fail(`It did not draw: ${error}`);
  if (!images.length) return fail(`The page is ${height}px tall, so there is nothing at ${from}px.`);
  const end = Math.min(height, from + images.length * PIECE);
  const said = [`${name}${variant ? `, variant ${variant}` : ''}, ${args.theme === 'dark' ? 'dark' : 'light'}, ${width}px wide. The page is ${height}px tall; ${images.length === 1 ? 'this picture shows' : `these ${images.length} pictures show, top to bottom,`} ${from} to ${end}px.`, ...(end < height ? [`Call again with from: ${end} for the rest.`] : [])].join(' ');
  return { content: [{ type: 'text', text: said }, ...images.map((data) => ({ type: 'image', data, mimeType: 'image/png' }))] };
}

export const SCREENSHOT_TOOL = {
  name: 'flipbook_screenshot',
  title: 'See a design',
  description: 'Pictures of a design as Flipbook draws it, with every example and state: the approved one (kind, name) or a variant of a round (with runId and variant). Look at it before you show it to the person.',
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
      from: { type: 'integer', minimum: 0, description: 'Where to start on a tall page, in px from its top.' },
    },
  },
  annotations: { readOnlyHint: true },
  run: screenshot,
};
