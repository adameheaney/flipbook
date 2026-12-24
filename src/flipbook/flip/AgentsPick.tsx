import { ThumbsUp } from '../icons';

export const PickMark = () => <ThumbsUp className="fb-pick-mark" aria-hidden />;

export function AgentsPick({ why }: { why: string }) {
  return (
    <p className="fb-best">
      <PickMark />
      <span>
        <b>Your agent would pick this one.</b> {why}
      </span>
    </p>
  );
}
