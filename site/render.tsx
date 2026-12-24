import { renderToString } from 'react-dom/server';
import { Changelog } from './changelog/Changelog';
import { Compare } from './compare/Compare';
import { Docs } from './docs/Docs';
import { Download } from './download/Download';
import { Home } from './home/Home';
import { Missing } from './missing/Missing';
import type { PageId } from './pages';
import { Pricing } from './pricing/Pricing';

const DRAWN: Record<PageId, () => React.JSX.Element> = {
  home: Home, compare: Compare, pricing: Pricing, download: Download, missing: Missing, changelog: Changelog,
  docs: () => <Docs id="docs" />, docsDesign: () => <Docs id="docsDesign" />, docsReview: () => <Docs id="docsReview" />,
  docsSystem: () => <Docs id="docsSystem" />, docsApp: () => <Docs id="docsApp" />, docsHelp: () => <Docs id="docsHelp" />,
};

export function render(id: PageId) {
  const Page = DRAWN[id];
  return renderToString(<Page />);
}
