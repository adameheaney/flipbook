export const SAVED = '/saved';

export function createSaved(show) {
  let last = '';
  let waiting = [];
  return {
    follow(item) {
      item.once('done', (_event, state) => {
        const saved = state === 'completed';
        if (saved) last = item.getSavePath();
        for (const tell of waiting.splice(0)) tell(saved);
      });
    },
    async answer(method) {
      if (method === 'GET') return Response.json({ saved: await new Promise((tell) => waiting.push(tell)) });
      if (method !== 'POST') return new Response('Not found.', { status: 404 });
      if (last) show(last);
      return Response.json({ shown: Boolean(last) });
    },
  };
}
