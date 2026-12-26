import type { StaleReason } from '../../types';
import { plural } from '../../names';
import { tokenNews } from '../../tokenWords';

const MOST = 4;

export function WhatChanged({ stale }: { stale: StaleReason[] }) {
  const news = tokenNews(stale);
  const rest = stale.filter((r) => r.type !== 'token');
  const more = news.length + rest.length - MOST;
  return (
    <ul className="fb-changed">
      {news.slice(0, MOST).map((n) => (
        <li key={n.name}>
          {n.color && n.now && (
            <span className="fb-changed-colors" aria-hidden="true">
              {n.was && <i style={{ background: n.was }} />}
              <i style={{ background: n.now }} />
            </span>
          )}
          <span>{n.line}</span>
        </li>
      ))}
      {rest.slice(0, Math.max(0, MOST - news.length)).map((r) => <li key={`${r.type}/${r.id}`}>{r.text}</li>)}
      {more > 0 && <li>{plural(more, 'more change')}</li>}
    </ul>
  );
}
