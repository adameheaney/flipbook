import * as S from '../store.js';
import { saidOf } from '../diskErrors.js';
import { deleteFlow, listFlows, saveFlow } from '../flows.js';
import { pageAt } from '../flowPath.js';
import { atomically } from '../history/history.js';
import { fail, ok, str } from './kit.js';

const MOST_NAMED = 12;

export function flowsSummary() {
  const flows = listFlows();
  if (!flows.length) return {};
  return {
    flows: {
      ids: flows.map((f) => `${f.id}: ${f.name}, ${f.pages.length} ${f.size} page${f.pages.length === 1 ? '' : 's'}${f.problems ? `. To fix: ${f.problems.slice(0, 3).join(' ')}` : ''}`),
      more: 'Scenes that belong together. Each is flows/<id>.json; change one with flipbook_flow.',
    },
  };
}

function gapsOf(flow) {
  const drawn = new Set(S.listArtifacts().filter((a) => a.kind === 'page').map((a) => a.name));
  const notDrawn = [...new Set(flow.pages.map((p) => p.scene))].filter((name) => !drawn.has(name));
  const nowhere = [...new Set(flow.pages.flatMap((p) => p.next.map((n) => n.to)))].filter((to) => !pageAt(flow.pages, to));
  return {
    ...(notDrawn.length ? { notDrawn, draw: 'These scenes do not exist yet: the flow shows a blank page for each until a round of it starts.' } : {}),
    ...(nowhere.length ? { noPageAt: nowhere.slice(0, MOST_NAMED) } : {}),
  };
}

export async function flowTool(args) {
  try {
    const id = args?.id ? String(args.id) : '';
    if (args?.action === 'remove') {
      if (!id) return fail('Give the id of the flow to remove.');
      const { name } = await atomically(() => deleteFlow(id));
      return ok({ removed: name, scenes: 'Its scenes are still there.' });
    }
    if (args?.action !== 'save') return fail('action is "save" or "remove".');
    const given = Object.fromEntries(['name', 'size', 'pages', 'sample'].filter((key) => args[key] !== undefined).map((key) => [key, args[key]]));
    const flow = await atomically(() => saveFlow(given, id));
    return ok({ id: flow.id, file: `flows/${flow.id}.json`, pages: flow.pages.map((p) => `${p.path}: ${p.scene}`), ...gapsOf(flow), look: `flipbook_open with flow "${flow.id}" shows it to the person.` });
  } catch (e) {
    return fail(saidOf(e));
  }
}

export const FLOW_TOOL = {
  name: 'flipbook_flow',
  title: 'Save or remove a flow',
  description: 'A flow puts scenes that belong together on one canvas, where the person clicks through them. save makes one, or changes the one with id: a field left out stays, and pages is always the whole list. remove keeps the scenes. flipbook_guide "formats", ids ["flows/"], has the fields, links and shared values.',
  inputSchema: {
    type: 'object',
    required: ['action'],
    properties: {
      action: str('save or remove', { enum: ['save', 'remove'] }),
      id: str('The flow to change or remove, as flipbook_overview lists it. Leave it out to make one.'),
      name: str('What the person calls it, such as "Getting started". Needed for a new one.'),
      size: str('The screen its pages are drawn at. Default laptop.', { enum: ['phone', 'tablet', 'laptop', 'monitor'] }),
      pages: {
        type: 'array',
        items: {
          type: 'object',
          required: ['scene', 'path'],
          properties: {
            scene: str('The name of a scene. It may not be designed yet.'),
            path: str('Its address, as the links of the pages write it, such as "/sign-in". [id] stands for any one part: "/plants/[id]".'),
            label: str('What the page is called in this flow. Default: the name of the scene.'),
            state: str("The id of the scene's example or state to show."),
            next: { type: 'array', items: { type: 'object', required: ['to'], properties: { to: str('The path of the page it leads to.'), when: str('What leads there, in a few words, such as "Continue".') } }, description: 'Where it leads. The canvas draws these as lines.' },
          },
        },
        description: 'The pages in order. The first is where a walkthrough starts.',
      },
      sample: { type: 'object', description: 'Example values of what the pages share through useFlow, by key: text, numbers, true or false. Name every key the pages use.' },
    },
  },
  annotations: { destructiveHint: false },
  run: flowTool,
};
