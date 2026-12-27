import { ForAgent, useToAgent } from '../shell/ForAgent';

export function AskRound({ line, ask }: { line: string; ask: string }) {
  const toAgent = useToAgent();
  return (
    <>
      <p className="fb-side-none">{line}</p>
      <div className="fb-side-do">
        <ForAgent onClick={() => void toAgent(ask)} />
      </div>
    </>
  );
}
