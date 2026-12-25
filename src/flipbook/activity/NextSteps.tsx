import { useSyncExternalStore } from 'react';
import type { Project } from '../../types';
import { useKept } from '../direction/useKept';
import { useLive, useTools } from '../shell/context';
import { TextLink } from '../ui';
import { StepList } from './FirstSteps';
import { SampleNote } from './SampleNote';
import { createHidden, nextSteps } from './missing.ts';

export const hidden = createHidden({
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: (key) => localStorage.removeItem(key),
});

export function NextSteps({ project }: { project: Project }) {
  const root = useLive().workspace?.current.root ?? '';
  const isHidden = useSyncExternalStore(hidden.subscribe, () => hidden.has(root));
  return isHidden ? null : <Steps project={project} root={root} />;
}

function Steps({ project, root }: { project: Project; root: string }) {
  const { board, toasts } = useTools();
  const steps = nextSteps(project, useKept(board).data);
  if (!steps) return null;
  const hide = (from: HTMLElement) => {
    const list = from.closest<HTMLElement>('.fb-list');
    hidden.set(root, true);
    toasts.show({ text: 'List hidden from Activity', action: { label: 'Undo', run: () => hidden.set(root, false) } });
    requestAnimationFrame(() => document.activeElement === document.body && list?.querySelector<HTMLElement>('a')?.focus());
  };
  return (
    <>
      <SampleNote />
      <section>
        <h3 data-lead>
          Your design system
          {steps.count && <span>{steps.count}</span>}
        </h3>
        <div>
          <StepList rows={steps.rows} />
          <div className="fb-list-end">
            <TextLink onClick={(e) => hide(e.currentTarget)}>Hide this</TextLink>
          </div>
        </div>
      </section>
    </>
  );
}
