import type { Flow } from '../../types';
import type { Shown } from './pages.ts';

const inFlow = (flow: Flow) => `the flow ${flow.name} (flows/${flow.id}.json)`;

const oneLine = (path: string) => path.replace(/[\s\p{C}]+/gu, '%20').slice(0, 200);

export const missingAsk = (flow: Flow, from: Shown, path: string): string =>
  `Use Flipbook: in ${inFlow(flow)}, the page ${from.label} leads to ${oneLine(path)}, and nothing is designed for it. Design it as a scene that fits the other pages, then add it to the flow. If it should lead to a page that is there, fix the link instead.`;

export const drawAsk = (flow: Flow, page: Shown): string =>
  `Use Flipbook: design the scene ${page.page.scene}, the page ${page.page.path} of ${inFlow(flow)}. Look at the other pages of the flow first, so that it fits them.`;

export const fixAsk = (flow: Flow, problems: string[]): string =>
  `Use Flipbook: fix the flow file flows/${flow.id}.json with flipbook_flow. ${problems.join(' ')}`;
