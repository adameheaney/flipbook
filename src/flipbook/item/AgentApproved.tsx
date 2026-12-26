import type { Run } from '../../types';

export const AgentApproved = ({ run, variant }: { run: Run | undefined; variant: string | undefined }) =>
  run?.approvedSaid && run.approved === variant ? (
    <section>
      <h3>Your agent approved this</h3>
      <p>It says you said: “{run.approvedSaid}”</p>
    </section>
  ) : null;
