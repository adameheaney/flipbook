import { Check } from '../icons';
import { Group } from '../shell/ListParts';
import type { StepRow } from './steps';

export const FirstSteps = ({ rows }: { rows: StepRow[] }) => (
  <Group title="First steps">
    <ol className="fb-first-steps">
      {rows.map(({ name, line, at }, i) => (
        <li key={name} data-at={at} aria-current={at === 'now' ? 'step' : undefined}>
          <i>{at === 'done' ? <Check role="img" aria-label="Done" /> : i + 1}</i>
          <span>
            <b>{name}</b>
            <small>{line}</small>
          </span>
        </li>
      ))}
    </ol>
  </Group>
);
