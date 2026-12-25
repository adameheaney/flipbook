import { useEffect, useState, useSyncExternalStore } from 'react';
import { useKept } from '../direction/useKept';
import { Copy } from '../icons';
import { useNewAsk, type NewNoun } from '../item/New';
import { go } from '../shell/useAddress';
import { parsePlace } from '../shell/address';
import { useCopy, useLive, useTools } from '../shell/context';
import { Button, Dialog, TextLink } from '../ui';
import { hidden } from './NextSteps';
import { ideaAfter, ideaAt, nextIdeas } from './nextIdeas';

let visits = 0;

export function NextIdea() {
  const { project, runs, workspace } = useLive();
  const { board } = useTools();
  const copy = useCopy();
  const root = workspace?.current.root ?? '';
  const isHidden = useSyncExternalStore(hidden.subscribe, () => hidden.has(root));
  const pins = useKept(board);
  const [visit] = useState(() => visits);
  const [at, setAt] = useState('');
  const [making, setMaking] = useState(false);
  useEffect(
    () => () => {
      visits += 1;
    },
    [],
  );
  if (!pins.data && !pins.error) return null;
  const ideas = nextIdeas({ project: project!, runs, board: pins.data, hidden: isHidden });
  const idea = ideaAt(ideas, at, visit);
  const act = () => {
    if (idea.make) return setMaking(true);
    if (idea.ask) return void copy(idea.ask);
    go(parsePlace(idea.href!).place);
  };
  return (
    <>
      <div className="fb-next-idea" aria-live="polite">
        <h1>{idea.title}</h1>
        <p>{idea.line}</p>
      </div>
      <Button look="main" icon={idea.ask ? Copy : undefined} onClick={act}>{idea.does}</Button>
      {ideas.length > 1 && <TextLink onClick={() => setAt(ideaAfter(ideas, idea.id).id)}>Show another idea</TextLink>}
      {making && idea.make && <NewDialog noun={idea.make} onClose={() => setMaking(false)} />}
    </>
  );
}

function NewDialog({ noun, onClose }: { noun: NewNoun; onClose: () => void }) {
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
