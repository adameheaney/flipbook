import { Tiles } from '../item/Tiles';
import { useLive } from '../shell/context';
import { PageHead } from '../shell/Page';
import { Note } from '../ui';
import { recentDesigns, secondLooks } from './rounds';

export function CaughtUp({ onList }: { onList?: () => void }) {
  const { project, runs } = useLive();
  const { artifacts } = project!;
  const looks = secondLooks(artifacts, runs).length;
  const recent = recentDesigns(artifacts, runs);
  return (
    <div className="fb-calm">
      {onList && <PageHead title="Activity" onList={onList} />}
      <div>
        <section>
          <Note size={92} />
          <h1>{looks ? 'No new designs' : 'All caught up'}</h1>
          <p>{looks ? `${looks === 1 ? 'One approved design is' : `${looks} approved designs are`} worth another look, in the list.` : 'New work from your agent lands here.'}</p>
        </section>
        {recent.length > 0 && (
          <section>
            <h2>Recently approved</h2>
            <Tiles items={recent} current="" />
          </section>
        )}
      </div>
    </div>
  );
}
