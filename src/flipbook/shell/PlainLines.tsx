import type { Change } from '../whatChanged';
import './plainLines.css';

export function Swatches({ was, now }: Pick<Change, 'was' | 'now'>) {
  if (!now) return null;
  return (
    <span className="fb-was-now" aria-hidden="true">
      {was && <i style={{ background: was }} />}
      <i style={{ background: now }} />
    </span>
  );
}

export function ChangeLines({ changes }: { changes: Change[] }) {
  return (
    <ul className="fb-changes">
      {changes.map((c) => (
        <li key={c.key}>
          <Swatches was={c.was} now={c.now} />
          <span>{c.line}</span>
        </li>
      ))}
    </ul>
  );
}

export function Exact({ lines }: { lines: string[] }) {
  if (!lines.length) return null;
  return (
    <details className="fb-exact">
      <summary>The exact text, for your agent</summary>
      {lines.map((l, i) => <p key={`${i}|${l}`}>{l}</p>)}
    </details>
  );
}
