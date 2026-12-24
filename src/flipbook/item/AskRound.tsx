import { Copy } from '../icons';
import { useCopy } from '../shell/context';
import { Button } from '../ui';

export function AskRound({ line, ask }: { line: string; ask: string }) {
  const copy = useCopy();
  return (
    <>
      <p className="fb-side-none">{line}</p>
      <div className="fb-side-do">
        <Button icon={Copy} onClick={() => void copy(ask)}>Copy for your agent</Button>
      </div>
    </>
  );
}
