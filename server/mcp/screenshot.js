import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { shoot } from '../host.js';
import { isWide } from '../kinds.js';
import { drawnWidth, screenOf } from '../screens.js';
import { clampWidth, viewOrigin, viewPath } from '../viewAddress.js';
import { designBehind, exampleIds } from '../versions.js';
import { isDecisionRound } from '../rounds/decisions.js';
import { scenesWith, triedScene } from '../versions/tried.js';
import { tunedFor, tunedWithContext } from './selection.js';
import { NAME, ROUND_KIND, RUN, VARIANT, fail, kindOf, str } from './kit.js';

export const PIECE = 1400;
export const PIECES = 3;
const ON_SHEET = 0.6;
const SMALL_SCREEN = 768;

async function tokenSet(args) {
  const variant = args.variant ? String(args.variant).toLowerCase() : '';
  if (args.compare) return fail('compare is for a design built into the app, not for tokens.');
  if (args.shots !== undefined) return fail('shots is for a component, scene or shell, not for tokens. Ask for one part of a tokens variant at a time with state.');
  if (args.in) return fail('in is for a variant of a component, not for tokens.');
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
  if (!args.name) return fail(noName(args.runId));
  const name = S.checkName(String(args.name));
  const variant = args.variant ? String(args.variant).toLowerCase() : '';
  if (args.compare && (args.runId || variant)) return fail('compare is for what the app draws now against the design it was built from. Leave runId and variant out.');
  if (Boolean(args.runId) !== Boolean(variant)) return fail('For a variant of a round, pass both runId and variant. For the approved design, pass neither.');
  if (args.in && (kind !== 'component' || !args.runId)) return fail('in is for a variant of a component round: pass kind component, name, runId and variant with it.');
  let dir = S.artifactDir(kind, name);
  if (args.runId) {
    const run = S.getRun(S.checkRunId(String(args.runId)));
    if (run.kind !== kind || run.name !== name) return fail(`That round is about the ${run.kind === 'page' ? 'scene' : run.kind} ${run.name}.`);
    const has = run.variants.find((v) => v.id.toLowerCase() === variant);
    if (!has) return fail(`That round has no variant ${variant}. It has ${run.variants.map((v) => v.id).join(', ')}.`);
    if (has.status !== 'ready') return fail(`Variant ${variant} is not finished yet: write its files, then call flipbook_write_variant.`);
    dir = S.variantDir(run.id, has.id);
  } else if (!fs.existsSync(path.join(dir, `${name}.tsx`))) return fail(`${name} has no approved design yet. Pass runId and variant to see a variant of a round.`);
  S.refuseOutside(dir);
  if (args.in) return inScene(name, variant, args);
  const unknown = args.compare ? [] : unknownStates(name, dir, args);
  if (unknown.length) return fail(unknown.join(' '));
  const usual = usualWidth(kind, dir);
  if (args.shots !== undefined) return several({ kind, name, runId: args.runId, variant, shell: args.shell, live: false }, `${name}${variant ? `, variant ${variant}` : ''}`, args, usual);
  const width = clampWidth(args.width) ?? usual;
  const address = { kind, name, runId: args.runId, variant, theme: args.theme, width, state: args.state ? String(args.state) : undefined, shell: args.shell, live: false };
  if (args.compare) return compared({ kind, name, theme: args.theme, width, state: address.state, shell: args.shell, live: false }, startOf(args));
  return pictures(address, `${name}${variant ? `, variant ${variant}` : ''}`, args);
}

async function inScene(name, variant, args) {
  const scene = S.checkName(String(args.in));
  const scenes = scenesWith(name);
  if (!scenes.includes(scene)) return fail(`${scene} is not an approved scene that can show ${name}. ${scenes.length ? `These can: ${scenes.join(', ')}.` : 'No scene can.'}`);
  const laid = triedScene(String(args.runId), variant, scene);
  if (!laid) return fail(`Variant ${variant} has no ${name}.tsx to show. Write its files, then call flipbook_write_variant.`);
  const unknown = unknownStates(scene, path.join(S.getRoot(), ...laid.dir.split('/')), args);
  if (unknown.length) return fail(unknown.join(' '));
  const tuned = tunedWithContext([tunedFor(args.runId, variant)].filter(Boolean)).length > 0;
  const keeps = isDecisionRound(S.getRun(args.runId)) ? '' : ', which approving keeps';
  const what = `${name}, variant ${variant}${tuned ? ` (without the person's tuning${keeps})` : ''}, in the scene ${scene}`;
  const address = { kind: 'page', name: scene, dir: laid.dir, shell: args.shell, live: false };
  const usual = usualWidth('page', path.join(S.getRoot(), ...laid.dir.split('/')));
  if (args.shots !== undefined) return several(address, what, args, usual);
  return pictures({ ...address, theme: args.theme, width: clampWidth(args.width) ?? usual, state: args.state ? String(args.state) : undefined }, what, args);
}

const usualWidth = (kind, dir) => drawnWidth(isWide(kind), screenOf(S.readJson(path.join(dir, 'spec.json'), null)));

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

const MOST_SHOTS = 9;

function unknownStates(name, dir, args) {
  let spec;
  try {
    spec = JSON.parse(fs.readFileSync(path.join(dir, 'spec.json'), 'utf8'));
  } catch {
    return [];
  }
  const ids = [...new Set([...(Array.isArray(spec?.states) && spec.states.length ? [] : ['default']), ...exampleIds(spec)])];
  const asked = [args.state, ...(Array.isArray(args.shots) ? args.shots.map((s) => s?.state) : [])].filter(Boolean).map(String);
  const wrong = [...new Set(asked.filter((id) => !ids.includes(id)))];
  return wrong.length ? [`${name} has no example or state ${wrong.join(', ')}. It has ${ids.join(', ')}.`] : [];
}

async function several(address, what, args, usual) {
  const same = args.shell === false ? 'the same theme and width, shell: false' : 'the same theme and width';
  if (args.state || args.from || args.compare) return fail('With shots, leave out state, from and compare: each shot has its own state.');
  if (!Array.isArray(args.shots) || !args.shots.length || args.shots.length > MOST_SHOTS || !args.shots.every((s) => s && typeof s === 'object' && s.state)) return fail(`shots is a list of 1 to ${MOST_SHOTS}, each { "state": "<id in spec.json>", "theme": "dark", "width": 390 }, where theme and width can be left out.`);
  const shots = args.shots.map((s) => {
    const theme = (s.theme ?? args.theme) === 'dark' ? 'dark' : 'light';
    const width = clampWidth(s.width) ?? clampWidth(args.width) ?? usual;
    return { state: String(s.state), theme, width, scale: width < SMALL_SCREEN ? 1 : ON_SHEET };
  });
  const { images, places, heights, errors } = await shoot({ shots: shots.map((s) => ({ path: viewPath({ ...address, theme: s.theme, width: s.width, state: s.state }), width: s.width, scale: s.scale })), piece: PIECE });
  const word = (i) => `${shots[i].state} (${shots[i].theme}, ${shots[i].width}px)`;
  const failed = shots.flatMap((_s, i) => (errors[i] ? [`${word(i)} did not draw: ${errors[i]}`] : []));
  if (!images.length) return fail(failed.join(' '));
  const tall = shots.flatMap((_s, i) => (!errors[i] && heights[i] > PIECE ? [`${word(i)} is ${heights[i]}px tall and shown to ${PIECE}px: pass it as state, with ${same} and from: ${PIECE}, for the rest.`] : []));
  const said = [
    `${what}.`,
    ...places.map((p, n) => `Picture ${n + 1}, row by row from the top left: ${p.map(word).join('; ')}.`),
    ...(shots.some((s) => s.scale !== 1) ? [`Widths from ${SMALL_SCREEN} up are drawn at 60% size. Pass one as state, with ${same}, to see it at full size, where small text and edges can be judged.`] : []),
    ...tall,
    ...failed,
  ].join(' ');
  return { content: [{ type: 'text', text: said }, ...images.map(image)] };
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

function noName(runId) {
  const missing = 'name is missing: the name of the component, scene or shell, for example "DataTable".';
  if (!runId) return missing;
  try {
    const run = S.getRun(S.checkRunId(String(runId)));
    if (run.kind === 'tokens') return 'That round is about tokens: pass kind "tokens" with runId and variant.';
    return `name is missing. That round is about the ${run.kind === 'page' ? 'scene' : run.kind} ${run.name}: pass that kind and name too.`;
  } catch {
    return missing;
  }
}

export const SCREENSHOT_TOOL = {
  name: 'flipbook_screenshot',
  title: 'See a design',
  description: 'Pictures of a design as Flipbook draws it, with every example and state: the approved one (kind, name) or a variant of a round (with runId and variant), or with compare, the design beside what the app draws now. With in, a variant of a component inside an approved scene. With kind tokens, a variant of a tokens round on its showcase and a sample sheet. Look at it before you show it to the person.',
  inputSchema: {
    type: 'object',
    required: ['kind'],
    properties: {
      kind: ROUND_KIND,
      name: { ...NAME, description: `${NAME.description} Not for tokens.` },
      runId: RUN,
      variant: VARIANT,
      in: str('An approved scene that uses the component: draws the variant inside it, with the scene\'s examples and states. Needs runId and variant.'),
      theme: str('light (default) or dark', { enum: ['light', 'dark'] }),
      width: { type: 'integer', minimum: 200, maximum: 3000, description: 'The width it is drawn in. Default: a scene or shell at the size in its spec.json, else 1440, as are tokens shown on one; a component 1180. 390 is a phone.' },
      state: str('Only this example or state, by its id in spec.json. For tokens, one part: the number of a showcase entry, or sample.'),
      shots: { type: 'array', minItems: 1, maxItems: MOST_SHOTS, description: 'Several states in one call, side by side on a few pictures (60% size from a width of 768 up, and the first 1,400px of a tall one). Use it for every state you check together: each picture stays in the conversation and costs again on every later step.', items: { type: 'object', required: ['state'], properties: { state: str('Its id in spec.json.'), theme: str('Left out: the theme of the call.', { enum: ['light', 'dark'] }), width: { type: 'integer', minimum: 200, maximum: 3000, description: 'Left out: the width of the call.' } } } },
      shell: { type: 'boolean', description: 'false draws a scene without its app shell.' },
      compare: { type: 'boolean', description: 'true, for a design built into the app: the design it was built from, what the app draws now, and where they differ. Without runId.' },
      from: { type: 'integer', minimum: 0, description: 'Where to start on a tall page, in px from its top.' },
    },
  },
  annotations: { readOnlyHint: true },
  run: screenshot,
};
