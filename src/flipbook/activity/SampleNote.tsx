import { Plus } from '../icons';
import { useSpaces } from '../setup/useSetup';
import { placeOf } from '../shell/address';
import { useLive } from '../shell/context';
import { go } from '../shell/useAddress';
import { Button } from '../ui';

export function SampleNote() {
  const { workspace } = useLive();
  const spaces = useSpaces();
  if (!workspace || workspace.current.path !== null) return null;
  return (
    <section>
      <h3>This is a sample store</h3>
      <div className="fb-list-end">
        <p>Try anything here. Your own product gets a workspace of its own.</p>
        <Button icon={Plus} onClick={() => void spaces.startNew().then(() => go(placeOf('activity')))}>Start something new</Button>
      </div>
    </section>
  );
}
