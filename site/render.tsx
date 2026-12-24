import { renderToString } from 'react-dom/server';
import { Compare } from './compare/Compare';
import { Download } from './download/Download';
import { Home } from './home/Home';
import { Missing } from './missing/Missing';
import type { PageId } from './pages';
import { Pricing } from './pricing/Pricing';

const DRAWN: Record<PageId, () => React.JSX.Element> = { home: Home, compare: Compare, pricing: Pricing, download: Download, missing: Missing };

export function render(id: PageId) {
  const Page = DRAWN[id];
  return renderToString(<Page />);
}
