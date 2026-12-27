import { to } from '../pages';
import { Page } from '../shared/Page';
import { OUT } from '../release';
import { VERSIONS, type Version } from './versions';
import './changelog.css';

export const Changelog = ({ versions = VERSIONS }: { versions?: Version[] }) => (
  <Page now="changelog">
    <div className="site-in site-numbers">
      <h1>Changelog</h1>
      <p>What changed in each version of Flipbook, newest first.{OUT && <> <a href={to('download')}>Download the newest</a></>}</p>
      {versions.map((v) => (
        <article key={v.id} id={`v${v.id}`} data-part="version">
          <header>
            <h2>{v.id}</h2>
            <p>Beta, {OUT || v.id !== import.meta.env.FLIPBOOK_VERSION ? v.date : 'coming soon'}</p>
          </header>
          <div>
            <p>{v.about}</p>
            {v.groups.map((g) => <section key={g.title}><h3>{g.title}</h3><ul>{g.items.map((x) => <li key={x}>{x}</li>)}</ul></section>)}
          </div>
        </article>
      ))}
    </div>
  </Page>
);
