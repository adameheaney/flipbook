import { useEffect, useState, useSyncExternalStore } from 'react';
import { useKept } from '../direction/useKept';
import { useSystems } from '../system/useSystems';
import { useNewAsk, type NewNoun } from '../item/New';
import { go } from '../shell/useAddress';
import { parsePlace, placeOf } from '../shell/address';
import { useLive, useTools } from '../shell/context';
import { Button, Dialog, TextLink } from '../ui';
import { hidden } from './NextSteps';
import { ideaAfter, ideaAt, nextIdeas } from './nextIdeas';
import { ForAgent, useToAgent } from '../shell/ForAgent';

let last = '';

export function NextIdea({ make }: { make: (noun: NewNoun) => void }) {
  const { project, runs, workspace } = useLive();
  const { board, doors } = useTools();
  const { data: systems } = useSystems();
  const toAgent = useToAgent();
  const root = workspace?.current.root ?? '';
  const isHidden = useSyncExternalStore(hidden.subscribe, () => hidden.has(root));
  const pins = useKept(board);
  const saved = !systems || systems.systems.some((s) => s.open || s.from?.path === workspace?.current.path);
  const [before] = useState(() => last);
  const [at, setAt] = useState('');
  const ideas = pins.data || pins.error ? nextIdeas({ project: project!, runs, board: pins.data, hidden: isHidden, sample: workspace?.current.path === null, saved }) : [];
  const idea = ideas.length ? ideaAt(ideas, at, before) : null;
  useEffect(() => {
    if (idea) last = idea.id;
  }, [idea?.id]);
  if (!idea) return null;
  const act = () => {
    if (idea.make) return make(idea.make);
    if (idea.save) {
      go(placeOf('saved'));
      return doors.ask('save-system');
    }
    go(parsePlace(idea.href!).place);
  };
  return (
    <>
      <div className="fb-next-idea" aria-live="polite">
        <h1>{idea.title}</h1>
        <p>{idea.line}</p>
      </div>
      {idea.ask ? <ForAgent look="main" onClick={() => void toAgent(idea.ask!)} /> : <Button look="main" onClick={act}>{idea.does}</Button>}
      {ideas.length > 1 && <TextLink onClick={() => setAt(ideaAfter(ideas, idea.id).id)}>Show another idea</TextLink>}
    </>
  );
}

export function NewDialog({ noun, onClose }: { noun: NewNoun; onClose: () => void }) {
  const { field, button } = useNewAsk(noun);
  return (
    <Dialog open title={`New ${noun}`} onClose={onClose} actions={
      <>
        <Button onClick={onClose}>Cancel</Button>
        {button(onClose)}
      </>
    }>
      {field}
    </Dialog>
  );
}
