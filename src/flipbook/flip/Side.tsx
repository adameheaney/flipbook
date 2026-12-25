import type { ReactNode } from 'react';
import type { Decision, Run } from '../../types';
import { PanelRightClose } from '../icons';
import { IconButton, Kbd, More } from '../ui';
import { AgentsPick } from './AgentsPick';
import { NOW, type Card, type Example } from './cards';

type SideProps = { label?: string; hide?: () => void; details?: (box: HTMLElement | null) => void; children?: ReactNode };

export const Side = ({ label = 'About this design', hide, details, children }: SideProps) => (
  <aside className="fb-side" aria-label={label} data-ground="panel">
    {hide && (
      <header>
        <IconButton label="Hide panel" icon={PanelRightClose} onClick={hide} />
      </header>
    )}
    <div ref={details} data-about tabIndex={-1}>{children}</div>
  </aside>
);

export function TryIt({ examples, example, keys = true, tryWith }: { examples: Example[]; example: string; keys?: boolean; tryWith: (id: string) => void }) {
  if (examples.length < 2) return null;
  return (
    <section>
      <h3>Examples</h3>
      <div className="fb-lines">
        {examples.map((x, i) => (
          <button key={x.id} type="button" aria-pressed={x.id === example} title={x.about || undefined} onClick={() => tryWith(x.id)}>
            {x.label}
            {keys && i < 9 && <Kbd>{i + 1}</Kbd>}
          </button>
        ))}
      </div>
    </section>
  );
}

type AboutProps = { title: string; card?: Card; run?: Run; question?: Decision; best: { variant: string; why: string } | null; children: ReactNode };

export function About({ title, card, run, question, best, children }: AboutProps) {
  const now = card?.id === NOW;
  const compared = now && Boolean(run);
  return (
    <>
      <h2 data-said={(!question && !run) || undefined}>{question ? question.question || question.name : card && !now ? card.name : title}</h2>
      {question && card && !now && <h3 className="fb-side-name">{`${card.tag}, ${card.name}`}</h3>}
      {(compared || card?.idea) && <More key={card?.id} lines={3}>{compared ? 'The approved design, to compare against.' : card!.idea}</More>}
      {best && card?.id === best.variant && <AgentsPick key={`why-${best.variant}`} why={best.why} />}
      {children}
    </>
  );
}
