import { to } from '../pages';
import { OUT } from '../release';
import { VERSIONS, type Version } from './versions';
import { Page } from '../shared/Page';
import { Stack } from '../shared/Stack';
import './changelog.css';

export type Props = { versions?: Version[] };

export const Changelog = ({ versions = VERSIONS }: Props) => (
  <Page now="changelog">
    <section className="site-open" data-part="opening">
      <Stack />
      <div data-words data-room>
        <h1>What’s new in Flipbook</h1>
        <p>Every version, newest first.{OUT && <> <a href={to('download')}>Download the newest</a></>}</p>
      </div>
    </section>
    <div className="site-versions">
      {versions.map((v, i) => (
        <article key={v.id} id={`v${v.id}`} data-part="version" data-tone={(versions.length - 1 - i) % 4}>
          <header>
            <h2>{v.id}</h2>
            <p>{v.about}</p>
            <p>Beta, {OUT || v.id !== import.meta.env.FLIPBOOK_VERSION ? v.date : 'coming soon'}</p>
          </header>
          {v.groups.map((g) => <section key={g.title}><h3>{g.title}</h3><ul>{g.items.map((x) => <li key={x}>{x}</li>)}</ul></section>)}
        </article>
      ))}
    </div>
  </Page>
);
