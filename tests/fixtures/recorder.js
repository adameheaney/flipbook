import { wait } from '../setup.js';

export const settled = () => wait(500);

export function recorder() {
  const events = [];
  let waiter = null;
  return {
    events,
    notify: (topics) => {
      events.push(topics);
      waiter?.();
    },
    async next(ms = 3000) {
      const start = events.length;
      const deadline = Date.now() + ms;
      while (events.length === start) {
        if (Date.now() > deadline) throw new Error('no event arrived');
        await new Promise((r) => {
          waiter = r;
          setTimeout(r, 50);
        });
      }
      await wait(250);
      return [...new Set(events.slice(start).flat())].sort();
    },
  };
}
