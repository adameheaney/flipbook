import type { Story } from '../item/useStory';
import { useDoing } from '../item/useDoing';
import { versionTitle } from '../item/history';
import { Copy, RotateCcw } from '../icons';
import { useCopy, useLive, useTools } from '../shell/context';
import { Trouble, TryAgain } from '../shell/States';
import { Button } from '../ui';
import { lineIn } from './sheets';

export function TokensLost({ story }: { story: Story }) {
  const { api, live, toasts } = useTools();
  const { project } = useLive();
  const copy = useCopy();
  const { busy, doing, back, undoStep } = useDoing(story.again);
  const { error = '' } = project!.tokens;
  const where = lineIn(error);
  const kept = story.versions?.versions ?? [];
  const last = kept.find((v) => v.live) ?? [...kept].sort((a, b) => b.n - a.n)[0];
  const again = async () => {
    const read = await live.retry();
    const back = read && !live.get().project?.tokens.broken;
    toasts.show(back ? { text: 'Your tokens are back' } : { text: 'It still can’t be read', bad: true });
  };
  const use = () =>
    doing('last', async () => {
      const { step } = await api.post<{ step?: string }>('versions/restore', { kind: 'tokens', name: 'tokens', id: last.id, part: 'all' });
      await live.retry();
      await story.again();
      back(`Your tokens are back to version ${last.n}`, undoStep(step));
    });
  return (
    <Trouble title="Your tokens can’t be read" line={`Flipbook won’t change anything in the file until that’s fixed.${last ? ` The last version it kept is ${versionTitle(last)}.` : ''}`} where={where} said={error}>
      <Button look="main" icon={Copy} onClick={() => copy(`Use Flipbook: my tokens can’t be read. Fix the mistake in ${where} without changing any value.${error ? ` The error says: ${error}` : ''}`)}>Copy for your agent</Button>
      <TryAgain main={false} then={again} />
      {last && <Button icon={RotateCcw} busy={busy === 'last'} onClick={use}>Use the last version</Button>}
    </Trouble>
  );
}
