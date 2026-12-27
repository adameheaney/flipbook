import { VERSIONS, type Version } from '@app/site/changelog/versions';
import { WebsiteChangelog } from './WebsiteChangelog';

const SAMPLE: Version[] = [
  {
    id: '0.2.0',
    date: 'February 2027',
    about: 'Comments now work on approved designs too.',
    groups: [
      { title: 'New', items: ['Comment on a design you already approved. The change becomes a new version.', 'Choose a folder for new products once, in Settings.'] },
      { title: 'Better', items: ['Opening a workspace with hundreds of designs takes about half as long.', 'The list of versions shows what you asked for each time.'] },
      { title: 'Fixed', items: ['Designs now draw when the workspace is opened through a linked folder.'] },
    ],
  },
  { id: '0.1.1', date: 'January 2027', about: 'Fixes for the first version.', groups: [{ title: 'Fixed', items: ['Flipbook moves itself to Applications on a Mac you share with others.', 'A long component name no longer covers the buttons beside it.', 'Side by side keeps its place when a new option lands.'] }] },
];

export default function Demo({ versions = 'one' }: { versions?: 'one' | 'many' }) {
  return <WebsiteChangelog versions={versions === 'many' ? [...SAMPLE, ...VERSIONS] : VERSIONS} />;
}
