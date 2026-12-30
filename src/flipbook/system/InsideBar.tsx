import { ArrowLeft, SwatchBook } from '../icons';
import { useLive } from '../shell/context';
import { Button } from '../ui';
import { useEntered } from './useEntered';

export function InsideBar() {
  const { workspace } = useLive();
  const { inside, out, busy, leave } = useEntered();
  if (!inside || !out) return null;
  return (
    <aside className="fb-inside-bar" aria-label="Saved design system" data-ground="panel">
      <SwatchBook aria-hidden />
      <p>
        <b>You’re inside {workspace!.current.name}, a saved design system.</b> What you change here changes the saved one.
      </p>
      <Button icon={ArrowLeft} busy={busy === 'leave'} onClick={leave}>Back to {out.name}</Button>
    </aside>
  );
}
