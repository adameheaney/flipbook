import { ThumbsUp } from '../icons';
import { More } from '../ui';

export const PickMark = () => <ThumbsUp className="fb-pick-mark" aria-hidden />;

export function AgentsPick({ why }: { why: string }) {
  return (
    <div className="fb-best">
      <PickMark />
      <More lines={2}>
        <b>Your agent would pick this one.</b> {why}
      </More>
    </div>
  );
}
