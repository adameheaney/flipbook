import type { ReactNode } from 'react';
import { Check, ListChecks, MessageSquareText, Minus, TriangleAlert } from '../icons';
import { Popover, TextLink } from '../ui';
import type { Found } from './cards';
import { plainProblem, underRule } from '../../plainWords';
import { Exact } from '../shell/PlainLines';
import { problems, type RuleOn } from './found';
import { ForAgent, useToAgent } from '../shell/ForAgent';

type MenuProps = { count: number; title: string; rules?: boolean; children: (close: () => void) => ReactNode };

export const FoundMenu = ({ count, title, rules, children }: MenuProps) => count > 0 ? <Popover label={problems(count)} text={problems(count)} title={title} icon={TriangleAlert} bad wide>{children}</Popover> : rules && <Popover label="Your rules" title="Your rules" icon={ListChecks} wide>{children}</Popover>;

type FoundProps = { found: Found[]; rules?: RuleOn[]; old?: string; ask?: { label: string; text: string } | null; labelOf: (cell: string) => string; see: (cell: string) => void };

type SeeProps = Pick<FoundProps, 'labelOf' | 'see'>;

function Line({ f, say, labelOf, see }: { f: Found; say?: string } & SeeProps) {
  const cell = f.cells?.find(labelOf);
  return (
    <>
      <p>{say ?? plainProblem({ rule: f.rule ?? '', text: f.text })}</p>
      {cell && <TextLink onClick={() => see(cell)}>See {labelOf(cell)}</TextLink>}
    </>
  );
}

function RuleList({ rules, ...to }: { rules: RuleOn[] } & SeeProps) {
  const of = (state: RuleOn['state']) => rules.filter((r) => r.state === state);
  const [broken, said, open, passed] = [of('broken'), of('said'), of('open'), of('passed')];
  return (
    <div className="fb-rules-on">
      {broken.length > 0 && (
        <ul>
          {broken.map((r) => (
            <li key={r.id} data-broken>
              <TriangleAlert aria-hidden />
              <div>
                <b>{r.title}</b>
                {underRule(r.found).map(({ found: f, say }) => <Line key={f.text} f={f} say={say} {...to} />)}
                {r.said && <p>Your agent says: {r.said}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {said.length > 0 && (
        <>
          <h4>What your agent says</h4>
          <ul>
            {said.map((r) => (
              <li key={r.id}>
                <MessageSquareText aria-hidden />
                <div>
                  <b>{r.title}</b>
                  <p>{r.said}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {open.length > 0 && (
        <>
          <h4>Not checked</h4>
          <ul>{open.map((r) => <li key={r.id}><Minus aria-hidden /><b>{r.title}</b></li>)}</ul>
        </>
      )}
      {passed.length > 0 && (
        <>
          <h4>Checked by Flipbook</h4>
          <ul>
            {passed.map((r) => (
              <li key={r.id} data-passed>
                <Check aria-hidden />
                <div>
                  <b>{r.title}</b>
                  {r.said && <p>Your agent says: {r.said}</p>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function FoundList({ found, rules = [], old, ask, labelOf, see }: FoundProps) {
  const toAgent = useToAgent();
  if (!found.length && !rules.length) return null;
  return (
    <>
      {old && <p className="fb-found-old">{old}</p>}
      {found.length > 0 && (
        <ul className="fb-found-list">
          {found.map((f, i) => <li key={`${i}|${f.text}`}><Line f={f} labelOf={labelOf} see={see} /></li>)}
        </ul>
      )}
      {rules.length > 0 && <RuleList rules={rules} labelOf={labelOf} see={see} />}
      {ask && (
        <div className="fb-side-do">
          <ForAgent onClick={() => void toAgent(ask.text)}>{ask.label}</ForAgent>
        </div>
      )}
      <Exact lines={[...found, ...rules.filter((r) => r.state === 'broken').flatMap((r) => r.found)].map((f) => f.text)} />
    </>
  );
}
