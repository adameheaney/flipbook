import { Check } from '../icons';
import { Group } from '../shell/ListParts';
import type { StepRow } from './steps';

function Step({ row: { name, line, at, href }, n }: { row: StepRow; n: number }) {
  const inside = (
    <>
      <i>{at === 'done' ? <Check role="img" aria-label="Done" /> : n}</i>
      <span>
        <b>{name}</b>
        <small>{line}</small>
      </span>
    </>
  );
  return (
    <li data-at={at} aria-current={at === 'now' ? 'step' : undefined}>
      {href ? <a href={href}>{inside}</a> : <div>{inside}</div>}
    </li>
  );
}

export const StepList = ({ rows }: { rows: StepRow[] }) => (
  <ol className="fb-first-steps">
    {rows.map((row, i) => <Step key={row.name} row={row} n={i + 1} />)}
  </ol>
);

export const FirstSteps = ({ rows }: { rows: StepRow[] }) => (
  <Group title="First steps">
    <StepList rows={rows} />
  </Group>
);
