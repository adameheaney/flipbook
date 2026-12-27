import { RefreshCw } from '../icons';
import { useTools } from '../shell/context';
import { SyncNow } from '../sync/Sync';
import { Button } from '../ui';
import { newsOf, waitsForPick, type Linked } from './linked';
import { useDoing } from './useDoing';

export function LinkedNews({ linked, again }: { linked: Linked | null; again: () => Promise<void> }) {
  const { api, live } = useTools();
  const { busy, doing, back, undoStep } = useDoing(again);
  const news = newsOf(linked?.library, linked?.ready ?? false, waitsForPick(linked));
  if (!news) return null;
  const update = () =>
    doing('update', async () => {
      const { step, updated } = await api.post<{ step?: string; updated: number }>('library/update', {});
      await live.retry();
      await again();
      back(updated ? `${updated} updated` : 'Nothing left to update', undoStep(step));
    });
  return (
    <aside className="fb-news" aria-label="From your app">
      <b>{news.title}</b>
      <p>{news.line}</p>
      {news.update ? <Button look="main" icon={RefreshCw} busy={busy === 'update'} onClick={update}>Bring up to date</Button> : <SyncNow />}
    </aside>
  );
}
