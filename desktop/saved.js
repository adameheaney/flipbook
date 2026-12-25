export const SAVED = '/saved';
const START_MS = 20_000;
const MOST = 50;

export function createSaved(show, wait = START_MS) {
  const saves = new Map();
  const saveOf = (of) => {
    if (!saves.has(of)) {
      const save = { file: '', started: false };
      save.ended = new Promise((end) => (save.end = end));
      saves.set(of, save);
      if (saves.size > MOST) saves.delete(saves.keys().next().value);
    }
    return saves.get(of);
  };
  return {
    follow(item) {
      const save = saveOf(item.getURL());
      save.started = true;
      item.once('done', (_event, state) => {
        if (state === 'completed') save.file = item.getSavePath();
        save.end(state);
      });
    },
    async answer(method, of) {
      if (!of?.startsWith('blob:')) return new Response('Not found.', { status: 404 });
      if (method === 'GET') {
        const save = saveOf(of);
        const late = setTimeout(() => save.started || save.end('interrupted'), wait);
        const saved = await save.ended;
        clearTimeout(late);
        return Response.json({ saved });
      }
      if (method !== 'POST') return new Response('Not found.', { status: 404 });
      const file = saves.get(of)?.file;
      if (file) show(file);
      return Response.json({ shown: Boolean(file) });
    },
  };
}
