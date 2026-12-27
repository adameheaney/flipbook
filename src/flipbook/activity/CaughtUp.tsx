import { useState } from 'react';
import type { NewNoun } from '../item/New';
import { Tiles } from '../item/Tiles';
import { useLive } from '../shell/context';
import { PageHead } from '../shell/Page';
import { Note } from '../ui';
import { NewDialog, NextIdea } from './NextIdea';
import { recentDesigns } from './rounds';

export function CaughtUp({ onList }: { onList?: () => void }) {
  const { project, runs } = useLive();
  const { artifacts } = project!;
  const [making, setMaking] = useState<NewNoun | null>(null);
  const recent = recentDesigns(artifacts, runs);
  return (
    <>
      <div className="fb-calm">
        {onList && <PageHead title="Activity" onList={onList} />}
        <div>
          <section>
            <Note size={92} />
            <small>Nothing is waiting for you. A good next step:</small>
            <NextIdea make={setMaking} />
          </section>
          {recent.length > 0 && (
            <section>
              <h2>Recently approved</h2>
              <Tiles items={recent} current="" />
            </section>
          )}
        </div>
      </div>
      {making && <NewDialog noun={making} onClose={() => setMaking(null)} />}
    </>
  );
}
